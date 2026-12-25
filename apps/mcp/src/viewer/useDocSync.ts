// Keeping the file and the drawn doc the same, in both directions.
//
// The file in the workspace is the source of truth: its text arrives from the host
// and is drawn, and a person's edits go back after a short pause, or within a few
// seconds where none comes (./saveDelay). Two things keep one side from throwing
// away the other's work:
//
// - every write quotes the revision of the text it replaces, and the host refuses
//   it when the file has moved on since (a conflict is not retried as it is — the
//   newer text is already on its way as a docChanged frame, and the edits are
//   merged onto that)
// - a newer file for the document drawn does not replace edits it does not hold
//   yet: they are merged onto it, object by object (./mergeCanvasDocs), and the
//   result is drawn and written. Where both changed the same object the file wins,
//   and a notice names what of the person's was dropped
// - while the person has something in hand — a drag, a resize, text being typed —
//   a newer file is held back rather than drawn, since drawing it would cut that
//   off; it is taken in, merged with what the person committed, once they let go.
//   Typing on a page document holds nothing back: each letter is committed, and the
//   page itself waits for a word being composed
// - while the text that arrived cannot be parsed, saving is blocked. The doc on
//   screen is then older than the file, so writing it out would undo whatever is
//   being edited outside
// - the file coming back to the text last synced after the page was told it could
//   not be used (broken, unreadable, gone) is a recovery and not an echo: the error
//   goes, and the edits made meanwhile — on that very text — are written out
// - edits the file does not hold yet are remembered as such until a write carrying
//   them lands. A write that failed on the way (no answer, a 5xx) is sent again on
//   a backoff and at once when the connection comes back
// - a write that got no answer may be in the file all the same, so it is kept until
//   the file is seen to hold it or something else, and an edit taken back meanwhile
//   is still owed
// - nothing is written while there is no such edit. The doc drawn is what the parser
//   made of the file, without what it could not take, so writing it out would lose
//   that from a file nobody touched
//
// And an edit is written to the document it was made on and to no other. The doc
// waiting to be written is kept together with the document it belongs to, and an
// edit the canvas hands over after another document has come in is refused rather
// than written into that one. What cannot reach its document any more — an edit
// refused that way or by the host, or a drag or typed text the canvas drops as it
// takes the next document — is named in a notice, never lost without a word
//
// What is shown goes one of three ways. A state that holds until something changes —
// a file that cannot be parsed or read, a write that failed and is owed — stays up
// until it is resolved (reportFileState). Edits that did not make it into the file
// are something that happened, with nothing left to resolve, so they are said once
// and go on their own (reportLostEdits). What the parser could not take of the file
// goes with the first edit written, so the person is told of it as the file is drawn,
// and again once it is gone (reportLossyContent)

import { MAX_NOTICE_DETAIL_LINES, type CanvasDoc } from "@jiscribe/canvas";
import {
	collectLossyContent,
	isSameJsonValue,
	type LossyContent,
} from "@jiscribe/doc";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type Dispatch,
	type SetStateAction,
} from "react";
import { flushSync } from "react-dom";

import { canvasParser } from "./canvasPlugins";
import {
	createWrittenFile,
	isSameDrawing,
	serializeDoc,
	type DocFile,
} from "./docFile";
import {
	calcEditsDroppedByMerge,
	type UnsavedEditsMerge,
} from "./editsDroppedByMerge";
import { saveFile, type SaveFileResult } from "./files";
import { dropSaveFailed, type FileState } from "./fileState";
import { noLossyContent, type GoneLossyContent } from "./lossyContent";
import { mergeCanvasDocs } from "./mergeCanvasDocs";
import { formatMergeConflictMessage } from "./mergeConflictMessage";
import {
	classifyIncomingDoc,
	isSameDoc,
	type DocIdentity,
	type IncomingDocKind,
} from "./ownEcho";
import { calcSaveDelay } from "./saveDelay";
import {
	addUnansweredWrite,
	createUnsavedEdits,
	findLandedWrite,
	findUnansweredWrite,
	type UnsavedEdits,
} from "./unsavedEdits";
import { useCanvasCommitWait } from "./useCanvasCommitWait";
import type { DroppedCanvasEdits } from "../shared/canvasMergeConflict";

/**
 * How many revisions of the document drawn are remembered as adopted. A query
 * names the newest one the host sent, so only the last few are ever asked about
 */
const MAX_ADOPTED_REVISIONS = 64;

/** What the person is told while the text from the host cannot be parsed */
const BROKEN_FILE_NOTE =
	"ファイルが壊れています。読めるようになるまで、この画面の編集は保存されません";

/**
 * How often a file held back behind the person's gesture checks whether the
 * gesture has ended. The canvas says what the person is doing when asked but has
 * nothing to call when it changes, so it is asked
 */
const HELD_DOC_POLL_MS = 100;

/**
 * The first wait before a write that failed on the way is sent again, doubled on
 * every failure after it up to the most
 */
const SAVE_RETRY_BASE_DELAY_MS = 1_000;
const SAVE_RETRY_MAX_DELAY_MS = 10_000;

/**
 * What the person is told of a write that did not land.
 *
 * @param reason What the network or the host said
 * @param isRetrying Whether the write is to be sent again; said so, since the
 *   edit is still on screen and a person has to know whether to redo it
 */
const createSaveFailedState = (
	reason: string,
	isRetrying: boolean,
): FileState => ({
	kind: "save-failed",
	message: isRetrying
		? `保存に失敗しました。つながりしだい保存し直します: ${reason}`
		: `保存に失敗しました: ${reason}`,
});

/**
 * Shown when a newer file for the same document is drawn over edits the host
 * never took, because they could not be merged onto it at all (the merged doc did
 * not parse — a connector attached to an object the other side deleted)
 */
const UNSAVED_EDITS_OVERWRITTEN_MESSAGE =
	"保存できていなかった変更は、ファイルが他で更新されたため取り消されました";

/**
 * What the person may have in hand that the canvas drops when it takes another
 * document: text being typed in the editor, or a drag not yet let go whose edit
 * lands on release (isDocEditingDrag). Nothing of either has reached onCommit, and
 * the canvas has no way to be told to finish it
 */
export type WorkInHand = "text" | "drag";

const workInHandNames: Record<WorkInHand, string> = {
	text: "入力中のテキスト",
	drag: "ドラッグ中の操作",
};

/**
 * Shown for what was made on a document that is no longer the one on display. The
 * host takes writes for that one only, so it has nowhere left to go.
 *
 * @param relPath The document it was made on
 * @param lost Whether committed edits were lost, and what the person had in hand
 *   that went with the document; neither given reads as the committed edits
 */
const formatLostEditMessage = (
	relPath: string,
	lost: { hasCommittedEdits: boolean; workInHand: WorkInHand | null } = {
		hasCommittedEdits: true,
		workInHand: null,
	},
): string => {
	const lostNames = [
		...(lost.hasCommittedEdits || lost.workInHand === null
			? ["直前の変更"]
			: []),
		...(lost.workInHand === null ? [] : [workInHandNames[lost.workInHand]]),
	];
	return `${relPath}: 別のファイルに切り替わったため、${lostNames.join("と")}は保存されませんでした`;
};

const emptyDoc: CanvasDoc = { version: 1, root: [] };

/**
 * Merges the edits on screen onto a newer file for the same document. They are taken
 * from the write that got no answer when the file is made on top of one: from the text
 * before it, an edit taken back since would count for nothing, and a further one of the
 * same object would be up against the page's own write.
 *
 * @param unsavedEdits What is known of the edits
 * @param mineDoc The doc on screen, the edits in it
 * @param theirsDoc The newer file, parsed
 * @returns The merged doc, parsed again so that the canvas is handed nothing the
 *   parser has not passed; failed when the base or the merge does not parse
 */
const mergeUnsavedEdits = (
	{ baseText, unansweredWrites }: UnsavedEdits,
	mineDoc: CanvasDoc,
	theirsDoc: CanvasDoc,
): UnsavedEditsMerge => {
	const baseResult = canvasParser.parse(baseText);
	if (baseResult.kind !== "ok") {
		return { kind: "failed" };
	}
	const landedWrite = findLandedWrite(
		unansweredWrites,
		baseResult.doc,
		theirsDoc,
	);
	const { doc, conflicts } = mergeCanvasDocs({
		base: landedWrite?.doc ?? baseResult.doc,
		mine: mineDoc,
		theirs: theirsDoc,
	});
	if (doc === theirsDoc) {
		return { kind: "merged", doc, conflicts };
	}
	const mergedResult = canvasParser.parse(serializeDoc(doc));
	return mergedResult.kind === "ok"
		? { kind: "merged", doc: mergedResult.doc, conflicts }
		: { kind: "failed" };
};

/**
 * What the person is told while the file cannot be parsed.
 *
 * @param parseErrors What the parser said of the text (listParseErrors)
 */
const createBrokenFileState = (parseErrors: readonly string[]): FileState => ({
	kind: "file-broken",
	message: BROKEN_FILE_NOTE,
	details: parseErrors,
});

/** What the parser said of a text it could not take, one entry per finding */
const listParseErrors = (
	result: Exclude<ReturnType<typeof canvasParser.parse>, { kind: "ok" }>,
): readonly string[] => {
	switch (result.kind) {
		case "syntax-error":
		case "internal-error":
			return [result.message];
		case "structure-error":
		case "semantic-error":
			return result.diagnostics.map(
				(diagnostic) => `${diagnostic.path}: ${diagnostic.message}`,
			);
	}
};

export type DocSyncOptions = {
	/**
	 * Tells the person what is wrong with the file now, in place of what was said
	 * before; null once nothing is. Called again with the same state too, on every
	 * write that finds it still so. A function is given what is said now
	 */
	reportFileState: Dispatch<SetStateAction<FileState | null>>;
	/**
	 * Tells the person that edits of theirs did not make it into the file. Said once
	 * and left to go on its own: nothing about it is left to resolve, as there is
	 * about a FileState
	 */
	reportLostEdits: (message: string) => void;
	/**
	 * Tells what of the document drawn the next write of an edit would drop or
	 * rewrite. Called for every file drawn, and once a write of this page's is known
	 * to have lost it
	 *
	 * @param identity The document drawn
	 * @param lossyContent What its file has now; a count of 0 for nothing, or for
	 *   nothing any more
	 * @param goneContent What the file of this same document had until now, null
	 *   unless that went from some to none
	 */
	reportLossyContent: (
		identity: DocIdentity,
		lossyContent: LossyContent,
		goneContent: GoneLossyContent | null,
	) => void;
	/**
	 * Whether the person has something in hand that drawing a new doc would cut off
	 * (the canvas handle's `interaction.getStatus().isBusy`). Read on every frame
	 * and while one is held back, so a fresh function each render is fine
	 */
	isPersonInteracting: () => boolean;
	/**
	 * What the person has in hand right now that drawing another document would drop
	 * (see WorkInHand), null for nothing. Read as another document is drawn, while
	 * the canvas still holds the one before
	 */
	readWorkInHand: () => WorkInHand | null;
	/**
	 * Passes on to the host what of the person's edits a merge dropped, the file
	 * winning where both changed the same things, so the AI can read it with
	 * get_changes. Called once per such merge, beside the notice
	 *
	 * @param identity The document merged onto, the one whose relPath and host
	 *   token name where it happened
	 * @param dropped The conflicts the merge named, or `"all"` when the edits
	 *   could not be merged at all or the conflicts are more than
	 *   MAX_DROPPED_EDITS
	 */
	reportEditsDropped: (
		identity: DocIdentity,
		dropped: DroppedCanvasEdits,
	) => void;
};

/**
 * How far one revision of the file has got on this page (see
 * DocSync.readRevisionStatus)
 */
export type RevisionStatus =
	/**
	 * Taken in — drawn, or recognised as what is drawn already — and what is drawn
	 * is no older now
	 */
	| { kind: "drawn" }
	/** Arrived, and held back behind the person's gesture until they let go */
	| { kind: "held" }
	/** Arrived and could not be parsed, so the version before it stays drawn */
	| { kind: "unparsable"; parseErrorMessage: string }
	/** Not arrived, or arrived for a document no longer drawn */
	| { kind: "unknown" };

/** A doc frame as it arrived, kept until it can be taken in */
type DocFrame = { identity: DocIdentity; docText: string; revision: string };

export type DocSync = {
	/** The doc to draw. A new object on every incoming frame and every edit */
	doc: CanvasDoc;
	/**
	 * The document drawn — its file and the host it came from — null before one has
	 * arrived. Writes go back to that host alone, under its token
	 */
	openDoc: DocIdentity | null;
	/**
	 * Takes in an openCanvas or docChanged frame. Text equal to what the host is
	 * known to hold for the same document is this page's own write coming back:
	 * only the revision is taken from it, so that the canvas is not redrawn under
	 * the person's hands. After the file was broken or could not be read, the same
	 * text is the file recovering instead: the error is cleared, and edits made
	 * meanwhile are written out. So are those made since a write that got no answer,
	 * when the text is that write's. Newer text for the same document is held back
	 * while the person is in the middle of something, and merged with the edits the
	 * file does not hold yet when it is drawn
	 */
	applyIncomingDoc: (
		identity: DocIdentity,
		docText: string,
		revision: string,
	) => void;
	/**
	 * Takes in a docError frame: the host has no text of the file to give. Reported as
	 * the file's state, and for the document drawn, remembered until the file is back
	 */
	applyDocError: (identity: DocIdentity, message: string) => void;
	/**
	 * Takes a committed edit and puts the write on the debounce. An edit made on a
	 * document that has since been replaced is dropped, and said so (reportLostEdits)
	 */
	handleCommit: (committedDoc: CanvasDoc) => void;
	/**
	 * Writes the current doc out, the edits still sitting on the debounce taken
	 * along and behind whatever write is already on its way. With no edit the file
	 * does not hold, nothing is written and it is true. False means the file
	 * does not hold these edits: a failed write or a file too broken to parse
	 * (reportFileState), edits lost with a document no longer on display
	 * (reportLostEdits), no document open, or a file that has moved on — held back
	 * behind the person's gesture, or on its way after refusing the write — which
	 * the edits go out merged onto once it is taken in.
	 *
	 * @param options.isLeavingDocument Whether the page is about to leave this
	 *   document (another file opening, the window closing). A newer file held back
	 *   is then taken in and merged at once, the gesture going with it (named in
	 *   a notice once the next document arrives), since after this the host
	 *   takes no writes for it
	 */
	flushPendingSave: (options?: {
		isLeavingDocument?: boolean;
	}) => Promise<boolean>;
	/**
	 * Says how far the file under one revision has got on this page. Drawn means
	 * the doc handed to the canvas is that file or newer — merged with edits of the
	 * person's the file did not hold yet, if there were any — not that the canvas
	 * has rendered it yet.
	 *
	 * @param revision A revision the host sent on a doc frame
	 */
	readRevisionStatus: (revision: string) => RevisionStatus;
	/**
	 * How many times a doc has been handed to the canvas, counted when it is handed
	 * over rather than when the canvas has rendered it. A query compares it with the
	 * count it last waited out a render for, and waits again only when it moved.
	 */
	readDocHandOverCount: () => number;
};

/**
 * Holds the doc the canvas draws and keeps it and the file in step.
 *
 * @param options Where a failure goes on screen
 * @returns The doc and the document it belongs to, to draw with, the way an incoming frame goes
 *   in, and the two ways a person's edits reach the file (on commit, flushed)
 */
export function useDocSync({
	reportFileState,
	reportLostEdits,
	reportLossyContent,
	isPersonInteracting,
	readWorkInHand,
	reportEditsDropped,
}: DocSyncOptions): DocSync {
	const [doc, setDoc] = useState<CanvasDoc>(emptyDoc);
	const [openDoc, setOpenDoc] = useState<DocIdentity | null>(null);

	// The doc to write out, together with the document it belongs to. Read as one,
	// so that a write can only ever send a document's own doc to it
	const latestDocRef = useRef<{ identity: DocIdentity; doc: CanvasDoc } | null>(
		null,
	);
	// The last file known to be the same here as on the host. Kept so a save's echo
	// does not cause a redraw. Replaced by a new one for every file drawn and every
	// write, whatever the text, so an answer to a write can tell whether it is still
	// what is believed by comparing the object
	const syncedFileRef = useRef<DocFile | null>(null);
	// The host's revision of that text, quoted by the next write. Set through
	// adoptRevision alone
	const revisionRef = useRef<string | null>(null);
	// Every revision adopted for the document drawn, oldest first. What is drawn is
	// no older than any of them: a newer file is only ever drawn over what the page
	// had, never the other way round. A query names the one the host sent last,
	// and a save of the person's landing meanwhile moves revisionRef past it
	const adoptedRevisionsRef = useRef(new Set<string>());
	// Bumped beside every setDoc (readDocHandOverCount)
	const docHandOverCountRef = useRef(0);
	// The text that could not be parsed — why, and its revision — null while the
	// file can be. It doubles as the block on saving: what is drawn is older than
	// the file, and writing it out would take the outside editor's work with it
	const brokenFileRef = useRef<{
		parseErrors: readonly string[];
		revision: string;
	} | null>(null);
	// Set while the host has no text of the file drawn to give (gone, no permission,
	// an image that came to carry a page document). Saving is not blocked — writing
	// recreates a file that is gone, and the host refuses to write over one that is
	// there — but the synced text coming back is then a recovery, not an echo
	const isFileMissingRef = useRef(false);
	const saveTimerRef = useRef<number | null>(null);
	// When the first commit since that timer last ran out or was taken came
	const firstCommitAtRef = useRef(0);
	// The write that is on its way, so that a second save queues behind it rather
	// than racing it, and so that closing or flushing can wait for it
	const inFlightSaveRef = useRef<Promise<boolean> | null>(null);
	// A newer file for the document drawn, held back while the person has something
	// in hand, and the timer watching for them to let go
	const heldFrameRef = useRef<DocFrame | null>(null);
	const heldFrameTimerRef = useRef<number | null>(null);
	// What the file of the document drawn has that the doc drawn does not, as far as
	// this page knows. A write of this page's empties it only once the file is known to
	// hold it; a newer file drawn replaces it with its own
	const lossyContentRef = useRef<LossyContent>(noLossyContent);
	const reportLossyContentRef = useRef(reportLossyContent);
	const isPersonInteractingRef = useRef(isPersonInteracting);
	const readWorkInHandRef = useRef(readWorkInHand);
	const reportEditsDroppedRef = useRef(reportEditsDropped);
	useEffect(() => {
		reportLossyContentRef.current = reportLossyContent;
		isPersonInteractingRef.current = isPersonInteracting;
		readWorkInHandRef.current = readWorkInHand;
		reportEditsDroppedRef.current = reportEditsDropped;
	});
	// What the person had in hand when a newer file for the same document was drawn
	// over it on the way out of that document (flushPendingSave's isLeavingDocument).
	// It is gone by the time the next document arrives, which is what says so
	const droppedWorkInHandRef = useRef<{
		identity: DocIdentity;
		workInHand: WorkInHand;
	} | null>(null);
	// The document whose work in hand was said lost as the next one was drawn. The
	// canvas hands that work over as a commit on it a moment later, which is the
	// same loss and is not said a second time
	const lostWorkInHandDocRef = useRef<DocIdentity | null>(null);
	// Set from the first edit the host does not hold yet until a write carrying all
	// of them lands, whether or not a save is scheduled
	const unsavedEditsRef = useRef<UnsavedEdits | null>(null);
	// Set while the last write failed on the way and is owed again. Like edits refused
	// or sent without an answer (UnsavedEdits), it makes the frame a reconnect brings
	// for the same text a recovery rather than an echo
	const hasUndeliveredEditsRef = useRef(false);
	const saveRetryTimerRef = useRef<number | null>(null);
	const saveRetryDelayMsRef = useRef(SAVE_RETRY_BASE_DELAY_MS);
	// The retry goes through this rather than saveNow itself, which is what
	// schedules it
	const saveNowRef = useRef<(() => Promise<boolean>) | null>(null);
	// The watch goes through this, for the same reason
	const takeInHeldFrameRef = useRef<(() => void) | null>(null);
	const waitForCanvasCommit = useCanvasCommitWait();

	/**
	 * Takes a revision as the one the host holds for the doc drawn, the one the next
	 * write quotes.
	 *
	 * @param revision Of a frame taken in, or of a write of this page's that landed
	 */
	const adoptRevision = useCallback((revision: string): void => {
		revisionRef.current = revision;
		const adoptedRevisions = adoptedRevisionsRef.current;
		// Re-adding moves it to the newest end, so the cap drops the oldest
		adoptedRevisions.delete(revision);
		adoptedRevisions.add(revision);
		if (adoptedRevisions.size > MAX_ADOPTED_REVISIONS) {
			const oldestRevision = adoptedRevisions.values().next().value;
			if (oldestRevision !== undefined) {
				adoptedRevisions.delete(oldestRevision);
			}
		}
	}, []);

	// The document the canvas's commits are made on. It trails openDoc: the canvas
	// takes a new document up in an effect of the render that hands it over, so a
	// commit it delivers until then is still on the one before. This follows in the
	// render after — the canvas's own update was queued ahead of it by that effect
	// (a child's effects run before its parent's), so the render that brings this
	// state brings the canvas's new document too — and the ref moves in a layout
	// effect, as the canvas's mirror of its own state does, so the two agree for a
	// commit handed over at any moment
	const [committedOnDoc, setCommittedOnDoc] = useState<DocIdentity | null>(
		null,
	);
	const committedOnDocRef = useRef<DocIdentity | null>(null);
	useEffect(() => {
		setCommittedOnDoc((previous) =>
			isSameDoc(previous, openDoc) ? previous : openDoc,
		);
	}, [openDoc]);
	useLayoutEffect(() => {
		committedOnDocRef.current = committedOnDoc;
	}, [committedOnDoc]);

	/** What a frame is to this page as it stands (classifyIncomingDoc) */
	const classifyFrame = useCallback(
		({ identity, docText }: DocFrame): IncomingDocKind => {
			const unsavedEdits = unsavedEditsRef.current;
			const landedWrite = findUnansweredWrite(unsavedEdits, docText);
			return classifyIncomingDoc(
				{ identity, docText },
				{
					identity: latestDocRef.current?.identity ?? null,
					syncedText: (landedWrite ?? syncedFileRef.current)?.text ?? null,
					isFileUnusable:
						brokenFileRef.current !== null || isFileMissingRef.current,
					hasUndeliveredEdits:
						hasUndeliveredEditsRef.current ||
						(unsavedEdits !== null &&
							(unsavedEdits.isLossSaid ||
								unsavedEdits.unansweredWrites.length > 0)),
				},
			);
		},
		[],
	);

	/**
	 * Settles that the file holds a text this page wrote, which has nothing in it the
	 * parser would not take.
	 *
	 * @param identity The document written, the one drawn
	 */
	const settleLossyContentLost = useCallback((identity: DocIdentity): void => {
		const { count } = lossyContentRef.current;
		if (count === 0) {
			return;
		}
		lossyContentRef.current = noLossyContent;
		reportLossyContentRef.current(identity, noLossyContent, {
			count,
			isLostByOwnWrite: true,
		});
	}, []);

	/**
	 * Writes the current doc out, unless no edit is owed or it is already what the
	 * host has. Only saveNow calls it, which is what keeps two writes from being in
	 * the air at once
	 */
	const writeCurrentDoc = useCallback(async (): Promise<boolean> => {
		// Written back to the host the doc came from, under that host's token: a
		// page that has reconnected to another host holds a token for that one before
		// that host's document has arrived, and quoting it would land this doc in a
		// file of the same name there
		const latestDoc = latestDocRef.current;
		if (latestDoc === null) {
			return false;
		}
		// Whatever brought this write about, a retry waiting on the clock is it
		if (saveRetryTimerRef.current !== null) {
			window.clearTimeout(saveRetryTimerRef.current);
			saveRetryTimerRef.current = null;
		}
		const targetDoc = latestDoc.identity;
		const revision = revisionRef.current;
		if (revision === null) {
			// Both are set from the same frame, so this cannot be reached through the
			// host's protocol
			throw new Error(`no revision is known for ${targetDoc.relPath}`);
		}
		if (brokenFileRef.current !== null) {
			reportFileState(createBrokenFileState(brokenFileRef.current.parseErrors));
			return false;
		}
		// The file has moved on to the one held back, so this write would only be
		// refused; the edits go out merged onto it once it is taken in
		if (
			heldFrameRef.current !== null &&
			isSameDoc(heldFrameRef.current.identity, targetDoc)
		) {
			return false;
		}
		const settleNothingOwed = (): void => {
			hasUndeliveredEditsRef.current = false;
			saveRetryDelayMsRef.current = SAVE_RETRY_BASE_DELAY_MS;
			reportFileState(dropSaveFailed);
		};
		// Asked before the texts are compared: they differ for a file that merely is
		// not written the way this page writes it, or has something the parser dropped
		if (unsavedEditsRef.current === null) {
			settleNothingOwed();
			return true;
		}
		const drawnFile = createWrittenFile(latestDoc.doc);
		const previousSyncedFile = syncedFileRef.current;
		const isTakenBack =
			previousSyncedFile !== null &&
			isSameDrawing(drawnFile, previousSyncedFile);
		if (isTakenBack && unsavedEditsRef.current.unansweredWrites.length === 0) {
			unsavedEditsRef.current = null;
			settleNothingOwed();
			return true;
		}
		// Edits taken back while the file may hold a write that got no answer are still
		// owed to it if it does. Sending the text from before that write asks: the host
		// writes nothing for the very text the revision names, and refuses it once the
		// file has moved on, whose text then comes as a frame to write the undo onto
		const writtenFile: DocFile = isTakenBack
			? { ...previousSyncedFile }
			: drawnFile;
		// Record it before saving, so that if the host's watch picks this write up and
		// sends it back, it can be rejected on the match
		syncedFileRef.current = writtenFile;
		// Puts back what the host is known to hold after a write that is not known to
		// have landed, so that saving the same edits again is not mistaken for a no-op.
		// Left alone when a frame came while the write was out: a newer file has been
		// recorded already, and the echo of this one, which moves the revision alone,
		// means that it did land. Answers whether it was put back
		const restoreSyncedFile = (): boolean => {
			if (
				syncedFileRef.current !== writtenFile ||
				revisionRef.current !== revision
			) {
				return false;
			}
			syncedFileRef.current = previousSyncedFile;
			return true;
		};
		// Asked after the answer, by when another document may have been drawn
		const isTargetDrawn = (): boolean =>
			isSameDoc(latestDocRef.current?.identity ?? null, targetDoc);
		let result: SaveFileResult;
		try {
			result = await saveFile(
				targetDoc.relPath,
				writtenFile.text,
				targetDoc.sessionToken,
				revision,
			);
		} catch (error) {
			// The host took it, and what it answered cannot be read
			result = {
				kind: "failed",
				message: String(error),
				isTransient: false,
				mayHaveLanded: true,
			};
		}
		if (result.kind === "document-gone") {
			// The same loss the next document's arrival reports, said as such now
			// rather than as a refusal the person can do nothing about, and marked as
			// said, so that arrival does not say it again. The state reported for this
			// write (a retry) no longer holds, unless it is about the document drawn
			// since
			restoreSyncedFile();
			hasUndeliveredEditsRef.current = false;
			if (isTargetDrawn()) {
				if (unsavedEditsRef.current !== null) {
					unsavedEditsRef.current = {
						...unsavedEditsRef.current,
						isLossSaid: true,
					};
				}
				reportFileState(null);
			}
			reportLostEdits(formatLostEditMessage(targetDoc.relPath));
			return false;
		}
		if (result.kind === "failed") {
			if (!isTargetDrawn()) {
				// The document drawn meanwhile has already said what became of the edits
				return false;
			}
			if (unsavedEditsRef.current === null) {
				// Only the answer was lost: a frame that came in the meantime, the echo of
				// this very write or a newer file, has settled the edits
				settleNothingOwed();
				return true;
			}
			if (restoreSyncedFile() && result.mayHaveLanded && !isTakenBack) {
				unsavedEditsRef.current = addUnansweredWrite(
					unsavedEditsRef.current,
					writtenFile,
				);
			}
			hasUndeliveredEditsRef.current = result.isTransient;
			reportFileState(
				createSaveFailedState(result.message, result.isTransient),
			);
			return false;
		}
		hasUndeliveredEditsRef.current = false;
		saveRetryDelayMsRef.current = SAVE_RETRY_BASE_DELAY_MS;
		if (result.kind === "conflict") {
			// The newer document arrives as a docChanged frame, and these edits, still
			// owed, are merged onto it then; writing them again as they are is how the
			// other edit would be lost. The revision is left as it was, since it
			// belongs with the text put back
			restoreSyncedFile();
			return false;
		}
		if (!isTargetDrawn()) {
			// What is known and said by now is of another document
			return true;
		}
		// Only while this write is still what the host is believed to hold: a frame
		// that landed in the meantime brought the revision belonging to its own text,
		// and has settled what is owed on top of it
		if (syncedFileRef.current === writtenFile) {
			adoptRevision(result.revision);
			if (writtenFile.isTextMadeHere) {
				settleLossyContentLost(targetDoc);
			}
			// Edits committed while the write was out are the ones still owed, and
			// they were made on top of what it wrote
			const currentDoc = latestDocRef.current;
			unsavedEditsRef.current =
				currentDoc !== null &&
				!isSameDrawing(createWrittenFile(currentDoc.doc), writtenFile)
					? createUnsavedEdits(writtenFile.text)
					: null;
		}
		if (isTakenBack) {
			// Nothing was written: a file that was gone still is
			reportFileState(dropSaveFailed);
			return true;
		}
		// The host has the file again, written from this page
		isFileMissingRef.current = false;
		reportFileState(null);
		return true;
	}, [adoptRevision, reportFileState, reportLostEdits, settleLossyContentLost]);

	const saveNow = useCallback(async (): Promise<boolean> => {
		const precedingSave = inFlightSaveRef.current;
		const running = (async (): Promise<boolean> => {
			// A write started while another is in flight would race it, and the file
			// would end up holding whichever answer the host happened to take last.
			// How that one ended is its own caller's business: failing along with it
			// would spread one failure over every save that follows
			await precedingSave?.catch(() => false);
			return await writeCurrentDoc();
		})();
		inFlightSaveRef.current = running;
		try {
			return await running;
		} finally {
			// Only while this is still the newest write: a save that queued behind it
			// is what the next one has to wait for, and it decides on a retry itself
			if (inFlightSaveRef.current === running) {
				inFlightSaveRef.current = null;
				if (
					hasUndeliveredEditsRef.current &&
					saveRetryTimerRef.current === null
				) {
					const retryDelayMs = saveRetryDelayMsRef.current;
					saveRetryDelayMsRef.current = Math.min(
						retryDelayMs * 2,
						SAVE_RETRY_MAX_DELAY_MS,
					);
					saveRetryTimerRef.current = window.setTimeout(() => {
						saveRetryTimerRef.current = null;
						void saveNowRef.current?.();
					}, retryDelayMs);
				}
			}
		}
	}, [writeCurrentDoc]);
	useEffect(() => {
		saveNowRef.current = saveNow;
	}, [saveNow]);

	/** Writes out now what is on the debounce, behind any write already out */
	const saveWithoutDebounce = useCallback(async (): Promise<boolean> => {
		if (saveTimerRef.current !== null) {
			window.clearTimeout(saveTimerRef.current);
			saveTimerRef.current = null;
		}
		return await saveNow();
	}, [saveNow]);

	/** Draws a doc frame, or settles what it says without drawing (an echo, a recovery) */
	const takeInDoc = useCallback(
		(frame: DocFrame): void => {
			const { identity, docText, revision } = frame;
			const incomingKind = classifyFrame(frame);
			if (incomingKind !== "new") {
				const unsavedEdits = unsavedEditsRef.current;
				if (syncedFileRef.current?.text !== docText) {
					// A write that got no answer did land
					syncedFileRef.current = findUnansweredWrite(unsavedEdits, docText);
				}
				if (syncedFileRef.current?.isTextMadeHere === true) {
					settleLossyContentLost(identity);
				}
				if (unsavedEdits !== null) {
					// The file holds this text, so what is not in it yet was made on top of
					// it. While it is the text from before the unanswered writes, the host
					// may still be at one of them
					unsavedEditsRef.current =
						docText === unsavedEdits.baseText
							? { ...unsavedEdits, isLossSaid: false }
							: createUnsavedEdits(docText);
				}
			}
			if (incomingKind === "echo") {
				// The drawing is already this text; all that is new is the revision the
				// next write has to quote. The host holding the whole drawing also settles
				// what the write's own answer, still on its way, would have
				adoptRevision(revision);
				if (
					latestDocRef.current !== null &&
					serializeDoc(latestDocRef.current.doc) === docText
				) {
					unsavedEditsRef.current = null;
				}
				return;
			}
			if (incomingKind === "back-to-synced") {
				// The drawing is still this text plus whatever was edited while the file
				// could not be used or could not be reached. Those edits were made on this
				// very text, so writing them now overwrites nothing from outside
				adoptRevision(revision);
				brokenFileRef.current = null;
				isFileMissingRef.current = false;
				saveRetryDelayMsRef.current = SAVE_RETRY_BASE_DELAY_MS;
				reportFileState(null);
				void saveWithoutDebounce();
				return;
			}
			const result = canvasParser.parse(docText);
			if (result.kind !== "ok") {
				const parseErrors = listParseErrors(result);
				brokenFileRef.current = { parseErrors, revision };
				isFileMissingRef.current = false;
				reportFileState(createBrokenFileState(parseErrors));
				return;
			}
			brokenFileRef.current = null;
			isFileMissingRef.current = false;
			const previousDoc = latestDocRef.current?.identity ?? null;
			const isSameDocument = isSameDoc(previousDoc, identity);
			// Edits still on the debounce, or not yet taken by the host, belong to the
			// document being replaced, and the host no longer takes writes for it
			const hasLostEdit =
				!isSameDocument &&
				(saveTimerRef.current !== null ||
					(unsavedEditsRef.current !== null &&
						!unsavedEditsRef.current.isLossSaid));
			// So does whatever the person has in hand, which the canvas drops as it
			// takes this doc — or dropped already, drawing a newer file on the way out.
			// Text in hand on a page document outlives a newer file for it: the page
			// holds that back until the word is finished, and is never interacting
			const workInHand = readWorkInHandRef.current();
			const droppedWorkInHand = droppedWorkInHandRef.current;
			if (!isSameDocument) {
				droppedWorkInHandRef.current = null;
			} else if (
				previousDoc !== null &&
				workInHand !== null &&
				isPersonInteractingRef.current()
			) {
				droppedWorkInHandRef.current = { identity: previousDoc, workInHand };
			}
			const lostWorkInHand = isSameDocument
				? null
				: (workInHand ??
					(isSameDoc(droppedWorkInHand?.identity ?? null, previousDoc)
						? (droppedWorkInHand?.workInHand ?? null)
						: null));
			// On the same document they go onto the newer file instead, and whatever
			// comes of that is written below rather than on the debounce
			if (saveTimerRef.current !== null) {
				window.clearTimeout(saveTimerRef.current);
				saveTimerRef.current = null;
			}
			const unsavedEdits = unsavedEditsRef.current;
			const docOnScreen = latestDocRef.current?.doc ?? null;
			const merge =
				isSameDocument && unsavedEdits !== null && docOnScreen !== null
					? mergeUnsavedEdits(unsavedEdits, docOnScreen, result.doc)
					: null;
			// Key order and the like aside, a merge that came to the file's own doc has
			// nothing to write, and the file's is drawn as it is
			const mergedDoc =
				merge?.kind === "merged" && !isSameJsonValue(merge.doc, result.doc)
					? merge.doc
					: null;
			const docToDraw = mergedDoc ?? result.doc;
			// Whatever was owed is now drawn, merged or over, so the old write is not
			// sent again; what the merge added is owed on top of this text
			unsavedEditsRef.current =
				mergedDoc === null ? null : createUnsavedEdits(docText);
			hasUndeliveredEditsRef.current = false;
			saveRetryDelayMsRef.current = SAVE_RETRY_BASE_DELAY_MS;
			if (saveRetryTimerRef.current !== null) {
				window.clearTimeout(saveRetryTimerRef.current);
				saveRetryTimerRef.current = null;
			}
			syncedFileRef.current = {
				text: docText,
				doc: result.doc,
				isTextMadeHere: false,
			};
			if (!isSameDocument) {
				adoptedRevisionsRef.current.clear();
			}
			adoptRevision(revision);
			latestDocRef.current = { identity, doc: docToDraw };
			// Before the draw, in which the canvas may hand that work over
			if (!isSameDocument) {
				lostWorkInHandDocRef.current =
					lostWorkInHand === null ? null : previousDoc;
			}
			docHandOverCountRef.current += 1;
			// Drawn at once, so that no letter typed on the page document before this
			// one can come between
			flushSync(() => {
				setOpenDoc(identity);
				setDoc(docToDraw);
			});
			// The file is drawn, so nothing said of the one before holds
			reportFileState(null);
			const lossyContent = collectLossyContent(
				result.warnings,
				MAX_NOTICE_DETAIL_LINES,
			);
			const previousLossyCount = isSameDocument
				? lossyContentRef.current.count
				: 0;
			lossyContentRef.current = lossyContent;
			reportLossyContentRef.current(
				identity,
				lossyContent,
				previousLossyCount > 0 && lossyContent.count === 0
					? {
							count: previousLossyCount,
							isLostByOwnWrite:
								unsavedEdits !== null &&
								unsavedEdits.unansweredWrites.length > 0,
						}
					: null,
			);
			if (mergedDoc !== null) {
				void saveNow();
			}
			if ((hasLostEdit || lostWorkInHand !== null) && previousDoc !== null) {
				reportLostEdits(
					formatLostEditMessage(previousDoc.relPath, {
						hasCommittedEdits: hasLostEdit,
						workInHand: lostWorkInHand,
					}),
				);
			} else if (merge?.kind === "failed") {
				reportLostEdits(UNSAVED_EDITS_OVERWRITTEN_MESSAGE);
			} else if (merge?.kind === "merged" && merge.conflicts.length > 0) {
				// An object the file deleted is in the doc on screen alone
				reportLostEdits(
					formatMergeConflictMessage(
						merge.conflicts,
						docOnScreen === null ? [result.doc] : [result.doc, docOnScreen],
					),
				);
			}
			// identity is the document merged onto: a merge is made only on the same
			// document as the one drawn before (isSameDocument)
			const droppedEdits = calcEditsDroppedByMerge(merge);
			if (droppedEdits !== null) {
				reportEditsDroppedRef.current(identity, droppedEdits);
			}
		},
		[
			adoptRevision,
			classifyFrame,
			reportFileState,
			reportLostEdits,
			saveNow,
			saveWithoutDebounce,
			settleLossyContentLost,
		],
	);

	/** Forgets the file held back, and stops watching for the gesture to end */
	const dropHeldFrame = useCallback((): void => {
		heldFrameRef.current = null;
		if (heldFrameTimerRef.current !== null) {
			window.clearTimeout(heldFrameTimerRef.current);
			heldFrameTimerRef.current = null;
		}
	}, []);

	/** Takes in the file held back behind the person's gesture, if there is one */
	const takeInHeldFrame = useCallback((): void => {
		const heldFrame = heldFrameRef.current;
		dropHeldFrame();
		if (heldFrame !== null) {
			takeInDoc(heldFrame);
		}
	}, [dropHeldFrame, takeInDoc]);
	useEffect(() => {
		takeInHeldFrameRef.current = takeInHeldFrame;
	}, [takeInHeldFrame]);

	/**
	 * Waits for the person to let go, then takes in the file held back. Past a drag's
	 * end or the editor closing, the canvas hands the commit over a render later
	 * (useCanvasCommitWait), and that is waited for too: taken in before it, the
	 * file would be merged without the person's last edit, which would then arrive
	 * on top of the merged doc as an edit of the doc before it, and write the other
	 * side's changes away.
	 *
	 * @param delayMs How long to wait before looking: 0 for a file that has just
	 *   arrived, the poll interval while the person is still at it
	 */
	const watchHeldFrame = useCallback(
		(delayMs: number): void => {
			if (heldFrameTimerRef.current !== null) {
				return;
			}
			const timer = window.setTimeout(() => {
				void (async () => {
					if (!isPersonInteractingRef.current()) {
						await waitForCanvasCommit();
					}
					// Still this watch's turn: taking the frame in early clears the timer
					if (heldFrameTimerRef.current !== timer) {
						return;
					}
					heldFrameTimerRef.current = null;
					if (isPersonInteractingRef.current()) {
						watchHeldFrame(HELD_DOC_POLL_MS);
						return;
					}
					takeInHeldFrameRef.current?.();
				})();
			}, delayMs);
			heldFrameTimerRef.current = timer;
		},
		[waitForCanvasCommit],
	);
	useEffect(
		() => () => {
			if (heldFrameTimerRef.current !== null) {
				window.clearTimeout(heldFrameTimerRef.current);
			}
		},
		[],
	);

	const flushPendingSave = useCallback(
		async (options?: { isLeavingDocument?: boolean }): Promise<boolean> => {
			if (
				options?.isLeavingDocument === true ||
				!isPersonInteractingRef.current()
			) {
				takeInHeldFrame();
			}
			return await saveWithoutDebounce();
		},
		[saveWithoutDebounce, takeInHeldFrame],
	);

	const applyIncomingDoc = useCallback(
		(identity: DocIdentity, docText: string, revision: string): void => {
			const frame: DocFrame = { identity, docText, revision };
			const heldFrame = heldFrameRef.current;
			if (heldFrame !== null) {
				if (isSameDoc(heldFrame.identity, identity)) {
					// The file has moved on again: this is what gets taken in
					heldFrameRef.current = frame;
					return;
				}
				// Another document takes the page over, the gesture along with it. The
				// held file is left behind: the host asks for the edits to be written out
				// before it moves on, and that takes it in (flushPendingSave)
				dropHeldFrame();
			}
			// A newer file for the document drawn waits for the person's gesture, and
			// for the commit that ends it, whether or not one looks under way: the
			// commit of a drag released a moment ago is still on its way
			const isNewerFile =
				classifyFrame(frame) === "new" &&
				isSameDoc(identity, latestDocRef.current?.identity ?? null);
			if (isNewerFile) {
				heldFrameRef.current = frame;
				watchHeldFrame(isPersonInteractingRef.current() ? HELD_DOC_POLL_MS : 0);
				return;
			}
			takeInDoc(frame);
		},
		[classifyFrame, dropHeldFrame, takeInDoc, watchHeldFrame],
	);

	const applyDocError = useCallback(
		(identity: DocIdentity, message: string): void => {
			// An error about another file (one the host was switched to and could not
			// read) says nothing about the text this page synced
			if (isSameDoc(identity, latestDocRef.current?.identity ?? null)) {
				isFileMissingRef.current = true;
				// Older than what the host now says of the file
				dropHeldFrame();
			}
			reportFileState({
				kind: "file-unreadable",
				message: `${identity.relPath}: ${message}`,
			});
		},
		[dropHeldFrame, reportFileState],
	);

	const handleCommit = useCallback(
		(committedDoc: CanvasDoc): void => {
			const committedOn = committedOnDocRef.current;
			const latestDoc = latestDocRef.current;
			if (latestDoc === null || !isSameDoc(committedOn, latestDoc.identity)) {
				// Made on the document drawn before. Written out, it would land in the
				// one now open, and drawn, it would put the old objects on its canvas.
				// An edit made before any document arrived has no file to be lost from
				if (
					committedOn !== null &&
					!isSameDoc(committedOn, lostWorkInHandDocRef.current)
				) {
					reportLostEdits(formatLostEditMessage(committedOn.relPath));
				}
				return;
			}
			latestDocRef.current = {
				identity: latestDoc.identity,
				doc: committedDoc,
			};
			if (unsavedEditsRef.current !== null) {
				// Another edit is another loss to tell of
				unsavedEditsRef.current = {
					...unsavedEditsRef.current,
					isLossSaid: false,
				};
			} else if (syncedFileRef.current !== null) {
				unsavedEditsRef.current = createUnsavedEdits(
					syncedFileRef.current.text,
				);
			}
			docHandOverCountRef.current += 1;
			setDoc(committedDoc);
			const committedAt = performance.now();
			if (saveTimerRef.current === null) {
				firstCommitAtRef.current = committedAt;
			} else {
				window.clearTimeout(saveTimerRef.current);
			}
			saveTimerRef.current = window.setTimeout(
				() => {
					saveTimerRef.current = null;
					void saveNow();
				},
				calcSaveDelay(firstCommitAtRef.current, committedAt),
			);
		},
		[reportLostEdits, saveNow],
	);

	const readRevisionStatus = useCallback((revision: string): RevisionStatus => {
		// Looked at ahead of the adopted ones: a file that came back to a text it
		// held before arrives under a revision adopted already
		if (heldFrameRef.current?.revision === revision) {
			return { kind: "held" };
		}
		const brokenFile = brokenFileRef.current;
		if (brokenFile?.revision === revision) {
			return {
				kind: "unparsable",
				parseErrorMessage: brokenFile.parseErrors.join("\n"),
			};
		}
		return adoptedRevisionsRef.current.has(revision)
			? { kind: "drawn" }
			: { kind: "unknown" };
	}, []);

	const readDocHandOverCount = useCallback(
		(): number => docHandOverCountRef.current,
		[],
	);

	return {
		doc,
		openDoc,
		applyIncomingDoc,
		applyDocError,
		handleCommit,
		flushPendingSave,
		readRevisionStatus,
		readDocHandOverCount,
	};
}
