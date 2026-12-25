/**
 * Keeps one `.jis` text document and the Webview showing it in step, extracted
 * from JiscribeEditorProvider so the order of things can be unit-tested without
 * VSCode. The provider adapts VSCode into the {@link TextDocumentSyncSeams}
 * injected here.
 *
 * A commit goes through the gate (commitGate), the hold (commitHold) and the queue
 * (latestWriteSerializer) into the document. A change of the document goes to the
 * Webview unless it is an own write coming back (selfWriteTracker) or leaves what
 * the file says as it was (knownContent).
 */

import { createCommitGate } from "./commitGate";
import { createCommitHold, type UndoStepped } from "./commitHold";
import { createKnownContent } from "./knownContent";
import { createLatestWriteSerializer } from "./latestWriteSerializer";
import {
	createSelfWriteTracker,
	toDocumentEndOfLine,
	type DocumentEndOfLine,
} from "./selfWriteTracker";

/** One commit as the Webview sent it. */
export interface CanvasCommit extends UndoStepped {
	/** The whole document as JSON text, with "\n" separators. */
	readonly text: string;
	/** The `version` of the newest update the Webview had received when it built the commit. */
	readonly baseVersion: number | undefined;
}

/** What of a `vscode.TextDocument` is read here, each time anew. */
export interface SyncedTextDocument {
	getText(): string;
	/** Moves on with every change of the text, undo and redo included. */
	readonly version: number;
	readonly isDirty: boolean;
}

/** Effects the sync delegates to VSCode, injectable for tests. */
export interface TextDocumentSyncSeams {
	readonly document: SyncedTextDocument;
	/** The document's line ending, which VSCode brings every text written to it to. */
	readEndOfLine(): DocumentEndOfLine;
	/**
	 * Replace the document's whole text as one undo step. The edit is to be built
	 * anew on every call: the second try of a write is made against a document that
	 * has changed since the first.
	 *
	 * @returns false when VSCode refused the edit
	 */
	replaceText(text: string): Promise<boolean>;
	/**
	 * Send the document to the Webview.
	 *
	 * @param text - its text as it stands
	 * @param version - the version that text was read at, for the Webview to quote
	 */
	postDocument(text: string, version: number): void;
	/**
	 * Tell the user that an edit made on an older document is lost.
	 *
	 * @param baseVersion - the version the edit was made on
	 * @param forwardedVersion - the version the Webview has been sent since
	 */
	reportDroppedCommit(
		baseVersion: number | undefined,
		forwardedVersion: number | undefined,
	): void;
	/**
	 * Tell the user that an edit could not be written.
	 *
	 * @param error - what the write threw, undefined when it was refused
	 */
	reportWriteFailure(error: unknown): void;
}

/** The sync of one editor; see the module comment. */
export interface TextDocumentSync {
	/** Take a commit from the Webview, dropping one built on an older document. */
	takeCommit(commit: CanvasCommit): void;
	/**
	 * Write what is held, ahead of something that goes by the document's text.
	 *
	 * @returns settles once every write is over; false when one did not reach the
	 *   document
	 */
	flush(): Promise<boolean>;
	/** Send the Webview the document, what it committed before included. */
	sendDocument(): Promise<void>;
	/** React to a change of the document's text, whoever made it. */
	handleContentChange(): void;
	/**
	 * End with the editor. What is held is written while the document is unsaved,
	 * another editor having it open, and dropped where VSCode has put the text back
	 * ("Don't Save").
	 *
	 * @param unsubscribe - stops the calls of `handleContentChange`; made only once
	 *   the last write is over. An outside change that got ahead of that write has to
	 *   be heard of, or the write's second try would go over it
	 */
	dispose(unsubscribe: () => void): void;
}

/**
 * Create the sync of one editor.
 *
 * @param seams - VSCode's side; see {@link TextDocumentSyncSeams}
 * @returns the sync, per editor and never shared between documents
 */
export function createTextDocumentSync(
	seams: TextDocumentSyncSeams,
): TextDocumentSync {
	const { document } = seams;
	const selfWriteTracker = createSelfWriteTracker();
	const commitGate = createCommitGate();
	const knownContent = createKnownContent();
	const writeSerializer = createLatestWriteSerializer(writeCommit);
	const commitHold = createCommitHold<CanvasCommit>({
		write: (commit) => writeSerializer.enqueue(commit),
		isAtRest: () => !document.isDirty && writeSerializer.isIdle(),
		whenIdle: () => writeSerializer.whenIdle(),
	});
	let isDisposed = false;

	function isCommitCurrent({ baseVersion }: CanvasCommit): boolean {
		if (commitGate.accepts(baseVersion)) {
			return true;
		}
		seams.reportDroppedCommit(baseVersion, commitGate.lastForwardedVersion);
		return false;
	}

	/** Write one commit into the document as it is now. */
	async function tryWrite(
		commit: CanvasCommit,
	): Promise<"written" | "refused" | "dropped"> {
		// Asked again here for a commit that waited while an outside change came in.
		if (!isCommitCurrent(commit)) {
			return "dropped";
		}
		const endOfLine = seams.readEndOfLine();
		if (toDocumentEndOfLine(commit.text, endOfLine) === document.getText()) {
			return "written";
		}
		// Before the write: its change event can come before applyEdit answers.
		const trackedText = selfWriteTracker.track(commit.text, endOfLine);
		let isApplied = false;
		try {
			isApplied = await seams.replaceText(commit.text);
		} finally {
			if (!isApplied) {
				// Left in, it would swallow an outside change that happens to match it.
				selfWriteTracker.untrack(trackedText);
			}
		}
		return isApplied ? "written" : "refused";
	}

	/** Write one commit and tell the user where it did not land. */
	async function writeCommit(commit: CanvasCommit): Promise<boolean> {
		try {
			const versionAtFirstTry = document.version;
			let outcome = await tryWrite(commit);
			// Another edit got in between, a formatter's at a save say. Not left for a
			// change event to set off: that edit's has come by now, and no other follows.
			if (outcome === "refused" && document.version !== versionAtFirstTry) {
				outcome = await tryWrite(commit);
			}
			if (outcome === "refused") {
				seams.reportWriteFailure(undefined);
			}
			return outcome === "written";
		} catch (error) {
			seams.reportWriteFailure(error);
			return false;
		}
	}

	function postDocument(): void {
		const text = document.getText();
		const { version } = document;
		commitGate.stamp(version);
		knownContent.note(text);
		// The panel is gone while the last writes are waited for (dispose).
		if (!isDisposed) {
			seams.postDocument(text, version);
		}
	}

	return {
		takeCommit(commit) {
			// Before the hold, so that the person is told at once and not as it ends.
			if (isCommitCurrent(commit)) {
				commitHold.take(commit);
			}
		},

		flush: () => commitHold.flush(),

		async sendDocument() {
			await commitHold.flush();
			if (!isDisposed) {
				postDocument();
			}
		},

		handleContentChange() {
			const text = document.getText();
			if (selfWriteTracker.isSelfWrite(text)) {
				knownContent.note(text);
				return;
			}
			if (knownContent.isSame(text)) {
				return;
			}
			// Written, what is held would replace the whole file and take the outside
			// change with it.
			const baseVersion = commitGate.lastForwardedVersion;
			const isCommitLost = commitHold.drop();
			postDocument();
			if (isCommitLost) {
				seams.reportDroppedCommit(baseVersion, commitGate.lastForwardedVersion);
			}
		},

		dispose(unsubscribe) {
			isDisposed = true;
			if (!document.isDirty) {
				commitHold.drop();
			}
			void commitHold.flush().then(unsubscribe);
		},
	};
}
