// The canvas viewer. It connects over WebSocket to the host the MCP process brought
// up, mirrors the file the AI rewrote, and writes back what a person fixed.
//
// The file is the source of truth, so nothing here owns the doc. Keeping the two in
// step is ./useDocSync, and holding the connection is ./useCanvasHostSocket; what is
// left here is the page itself — the canvas and the notices over it — and the wiring
// between the two.
//
// What the person is told is drawn by the canvas (CanvasHandle.notices), in one of
// three ways. A state of the file (a broken or missing one, a failed write) stays up
// until it is resolved (./fileState). What an edit would lose from the file stays up
// until the person closes it (./lossyContent). Something that happened — a save that
// needed no keystroke, edits that did not make it into the file — goes on its own,
// since there is nothing about it left to resolve. Once the canvas has thrown there is
// nothing to draw any of them on, and a bar in its place says the first and the last
// (./canvasFailure); with no canvas there are no more edits to lose anything by.
//
// Its other job is answering the queries only the drawn result can answer (capture,
// camera, selection, measurement, export_image's file). Reading the file does not
// tell the AI those, so it comes here to ask, and is answered once the file it
// wrote has been drawn.
//
// The same page is used for the window a person looks at and for the headless one
// the AI looks through (?headless=1). The headless one has nobody to close it, so
// it is the one page that closes itself when the host stays unreachable, or when
// the canvas it exists to draw has thrown.
//
// It is also the drawer (?headless=1&drawer=1): a headless window the host sends
// no file and asks only to draw a document into an image, which it does off the
// screen (./drawDocOffScreen).

import {
	applyHandleOp,
	captureCanvasImage,
	createCanvasHandleControl,
	type AiHandleControl,
	type CapturePng,
} from "@jiscribe/ai-tools/client";
import type {
	CanvasHandle,
	CanvasNotice,
	CanvasPngExportOptions,
	OpenReferencePayload,
} from "@jiscribe/canvas";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, DragEvent } from "react";

import { CanvasErrorBoundary } from "./CanvasErrorBoundary";
import {
	addFailureWarning,
	createCanvasFailure,
	formatCanvasFailure,
	keepShownWarning,
	type CanvasFailure,
	type ShownWarning,
} from "./canvasFailure";
import { CanvasSurface } from "./CanvasSurface";
import { DRAG_RELEASE_WAIT_MS } from "./dragReleaseWait";
import { drawDocOffScreen } from "./drawDocOffScreen";
import { exportCanvasImage } from "./exportCanvasImage";
import { requestHostAction } from "./files";
import { showFileState, type FileState } from "./fileState";
import { createDroppedImageSrcFinder } from "./findDroppedImageSrc";
import { isDocEditingDrag } from "./isDocEditingDrag";
import {
	formatLostContentMessage,
	isSameDocLossyContent,
	LOSSY_CONTENT_GONE_MESSAGE,
	noLossyContent,
	showLossyContent,
	type DocLossyContent,
} from "./lossyContent";
import { calcDocLoadId } from "./ownEcho";
import { createDocImageResolver } from "./resolveDocImage";
import { useCanvasCommitWait } from "./useCanvasCommitWait";
import {
	useCanvasHostSocket,
	type SendEditsDropped,
	type ViewerOpOutcome,
} from "./useCanvasHostSocket";
import { useDocSync, type DocSyncOptions, type WorkInHand } from "./useDocSync";
import { viewerTheme } from "./viewerTheme";
import { createViewOnlySwitch } from "./viewOnlySwitch";
import {
	DRAWN_REVISION_WAIT_MS,
	isDrawerViewerSearch,
	isHeadlessViewerSearch,
	type ViewerOp,
} from "../shared/canvasHostProtocol";
import type { HostActionName } from "../shared/hostActionsRoute";

/**
 * The chrome sits outside the Canvas root, where the theme's `--jiscribe-*` do
 * not reach, so its colors are read from the same theme the canvas is drawn with.
 * The root's own ground is what shows under the error bar once the canvas has
 * thrown
 */
const rootStyle: CSSProperties = {
	colorScheme: viewerTheme.colorScheme,
	background: viewerTheme.tokens.canvasBg,
	color: viewerTheme.tokens.foreground,
};

const errorStyle: CSSProperties = {
	background: viewerTheme.tokens.surface,
	color: viewerTheme.tokens.errorFg,
	borderBottomColor: viewerTheme.tokens.borderSubtle,
};

/**
 * What a notice that goes on its own says: that all is well (`info`), or that
 * something of the person's went somewhere other than they meant (`warning`: edits
 * not saved, a reference the viewer cannot open)
 */
type NoticeSeverity = Extract<CanvasNotice, { lifetime: "timed" }>["severity"];

/** How often that wait looks, the canvas having nothing to call when a drag ends */
const DRAG_RELEASE_POLL_MS = 50;

/** How often that wait looks, the gesture having nothing to call when it ends */
const DRAWN_REVISION_POLL_MS = 50;

/** What Ctrl+S is answered with, in place of the browser's save dialog */
const AUTO_SAVE_NOTICE = "変更は自動で保存されます";

/** What the notice says when view-only was put on over a drag held past the wait */
const VIEW_ONLY_DRAG_DROPPED_NOTICE =
	"閲覧専用に切り替わったため、ドラッグ中の操作は取り消されました";

/** What the notice says when the host did not carry an action out, per action */
const HOST_ACTION_FAILED_NOTICES: Record<HostActionName, string> = {
	openFile: "ファイルを開くダイアログを出せませんでした",
	quit: "終了できませんでした",
};

/**
 * Whether this window is one nobody looks at: the AI's eye, or the drawer, whose
 * URL carries the headless query too
 */
const isHeadlessWindow = isHeadlessViewerSearch(window.location.search);

/** Whether this window is the drawer rather than a viewer */
const isDrawerWindow = isDrawerViewerSearch(window.location.search);

const EXTERNAL_URL_PATTERN = /^https?:\/\//i;

/**
 * Refuses a file dragged over the page that the canvas did not take. Left to the
 * browser, dropping it would open the file in this tab in the canvas's place
 */
const refuseUntakenFileDrag = (event: DragEvent): void => {
	if (event.defaultPrevented || !event.dataTransfer.types.includes("Files")) {
		return;
	}
	event.preventDefault();
	event.dataTransfer.dropEffect = "none";
};

export function App() {
	const [fileState, setFileState] = useState<FileState | null>(null);
	// Never cleared: the canvas is not mounted again
	const [canvasFailure, setCanvasFailure] = useState<CanvasFailure | null>(
		null,
	);
	// What the host last asked for once it is on the canvas; see ./viewOnlySwitch
	// for when that is
	const [isViewOnly, setIsViewOnly] = useState(false);
	const [viewOnlySwitch] = useState(createViewOnlySwitch);
	// The same, as soon as the host asks. Goes for the notice of what an edit would
	// lose, there being no edits while view-only: the host asks along with the
	// document, and isViewOnly would leave the notice up until it is put on
	const [isViewOnlyAsked, setIsViewOnlyAsked] = useState(false);
	// Replaced only by something different, so that a notice the person closed is not
	// put up again by a frame that changes nothing about it
	const [docLossyContent, setDocLossyContent] =
		useState<DocLossyContent | null>(null);

	const shownWarningsRef = useRef<readonly ShownWarning[]>([]);
	const canvasHandleRef = useRef<CanvasHandle | null>(null);

	const isPersonInteracting = useCallback(
		(): boolean =>
			canvasHandleRef.current?.interaction.getStatus().isBusy ?? false,
		[],
	);

	const readWorkInHand = useCallback((): WorkInHand | null => {
		const status = canvasHandleRef.current?.interaction.getStatus();
		if (status === undefined) {
			return null;
		}
		if (status.editingTextId !== null) {
			return "text";
		}
		return isDocEditingDrag(status.drag) ? "drag" : null;
	}, []);

	/**
	 * Waits for a drag that edits the document to be let go, up to
	 * DRAG_RELEASE_WAIT_MS, so that it ends as the person ends it rather than being
	 * dropped with the document
	 */
	const waitForDragRelease = useCallback(async (): Promise<void> => {
		const deadline = performance.now() + DRAG_RELEASE_WAIT_MS;
		while (
			isDocEditingDrag(
				canvasHandleRef.current?.interaction.getStatus().drag ?? null,
			) &&
			performance.now() < deadline
		) {
			await new Promise((resolve) => {
				window.setTimeout(resolve, DRAG_RELEASE_POLL_MS);
			});
		}
	}, []);

	/**
	 * Shows a notice that goes on its own. The text is its id, so the same one said
	 * again while it is up starts over rather than stacking a copy. A warning is kept
	 * at hand as well, for the bar that takes the canvas's place once it has thrown
	 * (./canvasFailure); an info is dropped then
	 */
	const showNotice = useCallback(
		(message: string, severity: NoticeSeverity): void => {
			if (severity === "warning") {
				shownWarningsRef.current = keepShownWarning(
					shownWarningsRef.current,
					message,
					performance.now(),
				);
				setCanvasFailure((failure) =>
					failure === null ? null : addFailureWarning(failure, message),
				);
			}
			canvasHandleRef.current?.notices.show({
				id: message,
				lifetime: "timed",
				severity,
				message,
			});
		},
		[],
	);

	const reportLostEdits = useCallback(
		(message: string): void => {
			showNotice(message, "warning");
		},
		[showNotice],
	);

	const reportLossyContent = useCallback<DocSyncOptions["reportLossyContent"]>(
		(identity, lossyContent, goneContent) => {
			const reported: DocLossyContent = { identity, lossyContent };
			setDocLossyContent((previous) =>
				previous !== null && isSameDocLossyContent(previous, reported)
					? previous
					: reported,
			);
			if (goneContent === null) {
				return;
			}
			if (goneContent.isLostByOwnWrite) {
				showNotice(
					formatLostContentMessage(identity.relPath, goneContent.count),
					"warning",
				);
			} else if (!isViewOnlyAsked) {
				// Said for the notice that goes with it; hidden, there was none
				showNotice(LOSSY_CONTENT_GONE_MESSAGE, "info");
			}
		},
		[isViewOnlyAsked, showNotice],
	);

	// The socket's sender, which useCanvasHostSocket gives back only after
	// useDocSync has been handed what reports through it
	const sendEditsDroppedRef = useRef<SendEditsDropped | null>(null);
	const reportEditsDropped = useCallback<SendEditsDropped>(
		(identity, dropped) => {
			sendEditsDroppedRef.current?.(identity, dropped);
		},
		[],
	);

	const {
		doc,
		openDoc,
		applyIncomingDoc,
		applyDocError,
		handleCommit,
		flushPendingSave,
		readRevisionStatus,
		readDocHandOverCount,
	} = useDocSync({
		reportFileState: setFileState,
		reportLostEdits,
		reportLossyContent,
		isPersonInteracting,
		readWorkInHand,
		reportEditsDropped,
	});
	// Read by an op once the revision it names is drawn, so it is the doc the canvas
	// on screen has taken in
	const drawnDocRef = useRef(doc);
	useEffect(() => {
		drawnDocRef.current = doc;
	});
	const waitForCanvasCommit = useCanvasCommitWait();
	// The hand-over count a query last waited out a render for; null before the first
	const renderedHandOverCountRef = useRef<number | null>(null);
	const openPath = openDoc?.relPath ?? null;

	// One resolver per open file: a src is relative to that file's directory
	const resolveImage = useMemo(
		() => (openPath === null ? undefined : createDocImageResolver(openPath)),
		[openPath],
	);
	const openSessionToken = openDoc?.sessionToken ?? null;
	const findImageSrc = useMemo(
		() =>
			openPath === null || openSessionToken === null
				? undefined
				: createDroppedImageSrcFinder(openPath, openSessionToken),
		[openPath, openSessionToken],
	);

	// Runs after CanvasSurface's own effect has registered the handle, a child's
	// effects running first
	useEffect(() => {
		const notices = canvasHandleRef.current?.notices;
		if (notices !== undefined) {
			showFileState(notices, fileState);
		}
	}, [fileState]);
	useEffect(() => {
		const notices = canvasHandleRef.current?.notices;
		if (notices !== undefined) {
			showLossyContent(
				notices,
				isViewOnlyAsked || docLossyContent === null
					? noLossyContent
					: docLossyContent.lossyContent,
			);
		}
	}, [docLossyContent, isViewOnlyAsked]);

	const registerCanvas = useCallback((handle: CanvasHandle | null) => {
		canvasHandleRef.current = handle;
	}, []);

	const capturePng = useCallback<CapturePng>(
		async (options?: CanvasPngExportOptions) =>
			(await canvasHandleRef.current?.export.capturePng(options)) ?? null,
		[],
	);

	const handleControl = useMemo<AiHandleControl>(
		() => createCanvasHandleControl(() => canvasHandleRef.current),
		[],
	);

	/**
	 * Waits until the file under a revision is on the canvas, rendered, so that a
	 * query is answered against it rather than the drawing before it. The render is
	 * waited out only when a doc was handed to the canvas since the last query that
	 * waited, so queries in a row on an unchanged drawing answer at once.
	 *
	 * @param revision The revision the host named on the query
	 * @returns null once it is drawn, or why it is not, as it goes to the AI
	 */
	const waitForDrawnRevision = useCallback(
		async (revision: string): Promise<string | null> => {
			const deadline = performance.now() + DRAWN_REVISION_WAIT_MS;
			for (;;) {
				const status = readRevisionStatus(revision);
				if (status.kind === "drawn") {
					// Read before the wait: a doc handed over during it moves the count
					// past this, so the next query waits for that one in turn
					const handOverCount = readDocHandOverCount();
					if (renderedHandOverCountRef.current !== handOverCount) {
						await waitForCanvasCommit();
						renderedHandOverCountRef.current = handOverCount;
					}
					return null;
				}
				if (status.kind === "unparsable") {
					return `the file on display does not parse, so the canvas viewer is still drawing the version before it: ${status.parseErrorMessage}`;
				}
				if (performance.now() >= deadline) {
					return status.kind === "held"
						? "the canvas viewer has not drawn the file's latest version yet: a person is in the middle of an edit there, and the file is drawn once they let go; try again in a moment"
						: "the canvas viewer did not receive the file's latest version in time";
				}
				await new Promise((resolve) => {
					window.setTimeout(resolve, DRAWN_REVISION_POLL_MS);
				});
			}
		},
		[readDocHandOverCount, readRevisionStatus, waitForCanvasCommit],
	);

	/**
	 * Answers the queries about the drawn result. Capture and export carry an
	 * image rather than text, so each has a path of its own. A drawDoc has nothing
	 * to do with the canvas on screen, so it is answered before any wait for it
	 */
	const runHandleOp = useCallback(
		async (
			op: ViewerOp,
			expectedRevision: string | undefined,
		): Promise<ViewerOpOutcome> => {
			try {
				if (op.kind === "drawDoc") {
					return await drawDocOffScreen(op);
				}
				if (expectedRevision !== undefined) {
					const notDrawnReason = await waitForDrawnRevision(expectedRevision);
					if (notDrawnReason !== null) {
						return { ok: false, text: notDrawnReason };
					}
				}
				if (op.kind === "exportImage") {
					return await exportCanvasImage(
						op,
						canvasHandleRef.current?.export ?? null,
						handleControl,
						drawnDocRef.current,
					);
				}
				return op.kind === "captureCanvas"
					? await captureCanvasImage(
							op,
							capturePng,
							handleControl,
							drawnDocRef.current,
						)
					: await applyHandleOp(op, handleControl, drawnDocRef.current);
			} catch (error) {
				// Throwing without answering would leave the host with nothing to do but
				// wait 15 seconds and time out, and the AI with no reason at all
				return {
					ok: false,
					text: `the canvas viewer failed to run ${op.kind}: ${error instanceof Error ? error.message : String(error)}`,
				};
			}
		},
		[capturePng, handleControl, waitForDrawnRevision],
	);

	/**
	 * Writes out the edits, the ones the canvas has yet to hand over included, before
	 * the host moves on to another file or closes this window. A drag still under
	 * way is given a moment to be let go, and a drag released is committed a render
	 * later (useCanvasCommitWait). Text still being typed cannot be committed from
	 * here (the canvas offers no way to), so it goes with the document, as does a
	 * drag held past the wait or a commit missed: each is dropped and named in a
	 * notice rather than written anywhere (see useDocSync)
	 */
	const flushEditsForHost = useCallback(async (): Promise<boolean> => {
		await waitForDragRelease();
		await waitForCanvasCommit();
		return await flushPendingSave({ isLeavingDocument: true });
	}, [flushPendingSave, waitForCanvasCommit, waitForDragRelease]);

	/**
	 * Writes out the buffered edits, then closes the window. close_canvas reads
	 * whether it closed here from the connection being cut, so nothing is returned
	 * even when it could not close
	 */
	const closeWindow = useCallback((): void => {
		void flushEditsForHost().finally(() => {
			window.close();
		});
	}, [flushEditsForHost]);

	/**
	 * What is left when the canvas has thrown. The socket stays up, so the AI is
	 * still answered (with "there is no canvas"), but a headless window has nothing
	 * to draw and nobody to notice, so it goes rather than sitting there orphaned
	 */
	const handleCanvasError = useCallback((message: string): void => {
		setCanvasFailure(
			createCanvasFailure(message, shownWarningsRef.current, performance.now()),
		);
		if (isHeadlessWindow) {
			window.close();
		}
	}, []);

	const handleOpenReference = useCallback(
		(payload: OpenReferencePayload) => {
			if (EXTERNAL_URL_PATTERN.test(payload.reference)) {
				window.open(payload.reference, "_blank", "noopener,noreferrer");
				return;
			}
			showNotice(
				`このビューアが開けない参照です: ${payload.reference}`,
				"warning",
			);
		},
		[showNotice],
	);

	/**
	 * Takes the view-only state a doc frame carried. Turning it on cancels a drag
	 * under way, so it waits as a flush does for the drag to be let go and
	 * committed; one held past the wait is cancelled, and said so in a notice
	 */
	const handleViewOnly = useCallback(
		(isViewOnlyReceived: boolean): void => {
			setIsViewOnlyAsked(isViewOnlyReceived);
			const step = viewOnlySwitch.receive(isViewOnlyReceived);
			if (step.kind === "turn-off") {
				setIsViewOnly(false);
				return;
			}
			if (step.kind === "none") {
				return;
			}
			void (async () => {
				await waitForDragRelease();
				await waitForCanvasCommit();
				if (!viewOnlySwitch.isTurnOnStillWanted(step.waitId)) {
					return;
				}
				if (readWorkInHand() === "drag") {
					showNotice(VIEW_ONLY_DRAG_DROPPED_NOTICE, "warning");
				}
				setIsViewOnly(true);
			})();
		},
		[
			readWorkInHand,
			showNotice,
			viewOnlySwitch,
			waitForCanvasCommit,
			waitForDragRelease,
		],
	);

	const { isConnected, hostSession, sendEditsDropped } = useCanvasHostSocket({
		isHeadlessWindow,
		isDrawerWindow,
		onDocFrame: applyIncomingDoc,
		onDocError: applyDocError,
		onViewOnly: handleViewOnly,
		onCloseViewer: closeWindow,
		onFlushEdits: flushEditsForHost,
		onHandleOp: runHandleOp,
	});
	useEffect(() => {
		sendEditsDroppedRef.current = sendEditsDropped;
	}, [sendEditsDropped]);

	/**
	 * Asks the host's owner for an action chosen from the host menu, with the token
	 * of the session the menu was drawn from. Nothing is flushed from here first,
	 * not even before quit: that is the owner's callback's to do (HostActions in
	 * ../host/canvasHostTypes). A refusal is said in a notice, since the menu
	 * closing is all a person would otherwise see of it
	 */
	const handleHostAction = useCallback(
		(action: HostActionName, sessionToken: string): void => {
			requestHostAction(action, sessionToken).catch((error: unknown) => {
				showNotice(
					`${HOST_ACTION_FAILED_NOTICES[action]}: ${error instanceof Error ? error.message : String(error)}`,
					"warning",
				);
			});
		},
		[showNotice],
	);

	// The AI's eye has to keep selecting for select_objects / capture_canvas, so a
	// headless window never shows view-only
	const isCanvasViewOnly = isViewOnly && !isHeadlessWindow;

	// Ctrl+S is a person asking to save what is already saving itself. Left to the
	// browser it opens the save dialog, which would write a copy of the page rather
	// than the canvas, so it is taken over: the buffered edits go out now, and the
	// notice says the edits did not need the keystroke (not said while view-only,
	// where there is nothing to edit)
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent): void => {
			if (
				event.key.toLowerCase() !== "s" ||
				!(event.ctrlKey || event.metaKey) ||
				event.altKey
			) {
				return;
			}
			event.preventDefault();
			void flushPendingSave().then((isSaved) => {
				// A write that did not land has a notice of its own, with no file open
				// there is nothing to say, and edits waiting for a gesture to end are
				// saved once it has; saying it is saved on top of any of them would be
				// the opposite of the truth
				if (isSaved && !isCanvasViewOnly) {
					showNotice(AUTO_SAVE_NOTICE, "info");
				}
			});
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
		};
	}, [flushPendingSave, isCanvasViewOnly, showNotice]);

	// Write out the buffered edits before the tab closes. It is a write from a page
	// on its way out, so there is no guarantee it arrives; catching what was waiting
	// on the debounce is treated as the best that can be hoped for
	useEffect(() => {
		const handleBeforeUnload = (): void => {
			void flushPendingSave({ isLeavingDocument: true });
		};
		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => {
			window.removeEventListener("beforeunload", handleBeforeUnload);
		};
	}, [flushPendingSave]);

	return (
		<div
			className="viewer-root"
			style={rootStyle}
			onDragEnter={refuseUntakenFileDrag}
			onDragOver={refuseUntakenFileDrag}
			onDrop={refuseUntakenFileDrag}
		>
			{canvasFailure !== null && (
				<div className="viewer-error" style={errorStyle}>
					{formatCanvasFailure(canvasFailure, fileState)}
				</div>
			)}
			<CanvasErrorBoundary onError={handleCanvasError}>
				<CanvasSurface
					doc={doc}
					relPath={openPath}
					docLoadId={calcDocLoadId(openDoc)}
					isConnected={isConnected}
					isViewOnly={isCanvasViewOnly}
					hostSession={hostSession}
					onHostAction={handleHostAction}
					onCommit={handleCommit}
					onOpenReference={handleOpenReference}
					resolveImage={resolveImage}
					findImageSrc={findImageSrc}
					onRegisterCanvas={registerCanvas}
				/>
			</CanvasErrorBoundary>
		</div>
	);
}
