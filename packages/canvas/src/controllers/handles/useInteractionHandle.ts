import type { ObjectType } from "@jiscribe/doc";
import { useMemo } from "react";

import type {
	CanvasControllerState,
	CanvasModalKind,
	DragKind,
} from "../CanvasTypes";
import { useCanvasStateMirror } from "./useCanvasStateMirror";
import { readOpenTextEdit } from "../textEdit/readOpenTextEdit";
import { isDrawingPath } from "../utils/uiState/isDrawingPath";
import { isPreviewing } from "../utils/uiState/previewState";

/** What the user is doing to the canvas at this instant. */
export type CanvasInteractionStatus = {
	/**
	 * What the drag in progress is doing, or null when no pointer is down
	 * (see {@link DragKind}). Every drag raises it, whichever handler runs — a
	 * marquee, a connector being pulled out of an anchor, a shape being drawn,
	 * a stencil dragged off the palette each have a kind of their own here, so
	 * there is no separate flag for any of them.
	 */
	drag: DragKind | null;
	/**
	 * Id of the `canvas` object opened on a screen of its own, or null while the
	 * file's own document is on screen. Every other field is about the document on
	 * screen: with a canvas object opened, `editingTextId` names an object in it.
	 */
	openCanvasId: string | null;
	/** Whether the view is still coasting from a released pan (inertial scrolling). */
	isInertialScrolling: boolean;
	/**
	 * Id of the object whose text is open in the in-place editor, or null when none is. On a
	 * page document, whose text is always open, the paragraph a word is being composed in
	 * with an IME, and null while none is.
	 */
	editingTextId: string | null;
	/**
	 * Object type the drawing tool is set to create, or null when the pointer
	 * tool is active. Set from the moment the tool is picked in the palette,
	 * through the drag that draws with it — `drag` is what tells the two apart
	 * (null: armed and waiting; non-null: drawing right now). Palette items are
	 * not one per type, so two of them can report the same type here.
	 *
	 * Left out of {@link isBusy} on purpose: an armed tool waits for the user
	 * indefinitely, so a host that blocked on it would never write. An external
	 * write does disarm it (resetUiState), and so does undo/redo — which costs
	 * the user a click and nothing else. Once the tool has placed a vertex of a
	 * polyline or polygon, {@link CanvasInteractionStatus.isDrawingPath} says so, and that is busy.
	 */
	drawingShapeType: ObjectType | null;
	/**
	 * Whether a polyline or polygon is being placed one vertex at a time: true
	 * from the first vertex placed until the path is finished, or until its last
	 * vertex is taken back, which leaves the tool armed ({@link drawingShapeType})
	 * and this false. The vertices live only in the canvas until the path is
	 * finished, and an external write discards them (resetUiState), so it counts
	 * toward {@link isBusy}.
	 */
	isDrawingPath: boolean;
	/**
	 * The modal the canvas has open, or null when none is (see {@link CanvasModalKind}).
	 *
	 * Also left out of {@link isBusy}: adopting a new document deliberately keeps
	 * an open modal (SYNC_EXTERNAL preserves `activeModal`), so there is nothing
	 * for a write to destroy here.
	 */
	modal: CanvasModalKind | null;
	/**
	 * Whether the canvas is in preview, whether the host's `viewOnly` or the
	 * user's toolbar toggle entered it. Entering drops the selection, and a
	 * selection set while previewing is refused, the handle's included, so the
	 * selection stays empty until preview ends. On a page document it is `viewOnly` as
	 * the host passes it.
	 *
	 * Also left out of {@link isBusy}: preview ends on nobody's schedule, and
	 * adopting a new document keeps it (the swapped-in document is previewed
	 * too), so there is nothing for a write to destroy here either.
	 */
	isPreviewing: boolean;
	/**
	 * Whether an interaction is under way that an external document write would
	 * destroy: a drag of any kind, a coasting pan, or an open text editor holding
	 * uncommitted text, or a polyline or polygon whose vertices are being placed.
	 * Adopting a new document discards all of it (SYNC_EXTERNAL resets the
	 * gesture and UI state), so a host applying edits of its own — a
	 * collaborator's, an agent's — should wait this out rather than pull the
	 * canvas out from under the user's hands.
	 *
	 * Every input is a field of its own above, so a `true` here can always be
	 * explained: it is exactly `drag !== null || isInertialScrolling ||
	 * editingTextId !== null || isDrawingPath`. What is excluded is excluded because it resolves
	 * on nobody's schedule (see {@link drawingShapeType}) or because a write
	 * cannot harm it (see {@link modal} and `isPreviewing`) — so waiting
	 * on this always terminates.
	 *
	 * Always false on a page document, even while a word is being composed there
	 * ({@link editingTextId} is set then, and undo refused): a document that comes in
	 * meanwhile waits for the word's end.
	 */
	isBusy: boolean;
};

/**
 * Imperative interaction API exposed on the `interaction` namespace of the
 * Canvas handle (`ref.current.interaction`). The canvas owns the live gesture
 * state, and a host that writes to the document from elsewhere needs to know
 * whether the user is in the middle of something first.
 */
export type CanvasInteractionHandle = {
	/**
	 * Reads what the user is doing right now
	 * (see {@link CanvasInteractionStatus}).
	 *
	 * @returns A snapshot; it is not live, so read it again rather than holding on to it
	 */
	getStatus(): CanvasInteractionStatus;
};

/**
 * The object whose text the in-place editor is open on, or null when none is.
 */
const resolveEditedObjectId = (
	state: Pick<CanvasControllerState, "mode" | "selection" | "objects">,
): string | null => {
	const openEdit = readOpenTextEdit(state);
	if (openEdit === null) {
		return null;
	}
	return openEdit.object.id;
};

/**
 * Reads the interaction status off a controller state
 * (see {@link CanvasInteractionStatus}).
 *
 * @param state - The controller state to read; the transient interaction fields,
 *   plus the selection and the objects an open text edit is resolved against
 *   (readOpenTextEdit), which are read and never written
 * @param openCanvasId - The canvas object whose document the state is; null for the
 *   file's own
 * @returns The status, derived fresh on every call
 */
export const resolveInteractionStatus = (
	state: Pick<
		CanvasControllerState,
		| "drag"
		| "inertialScrolling"
		| "mode"
		| "selection"
		| "objects"
		| "activeModal"
		| "previewOwner"
	>,
	openCanvasId: string | null,
): CanvasInteractionStatus => ({
	drag: state.drag?.kind ?? null,
	openCanvasId,
	isInertialScrolling: state.inertialScrolling,
	editingTextId: resolveEditedObjectId(state),
	drawingShapeType:
		state.mode.kind === "draw" ? state.mode.preset.objectType : null,
	isDrawingPath: isDrawingPath(state),
	modal: state.activeModal,
	isPreviewing: isPreviewing(state),
	// handleGesture opens `drag` on every dragStart and drops it on every
	// dragEnd, so a drag of any kind is already this.
	isBusy:
		state.drag !== null ||
		state.inertialScrolling ||
		state.mode.kind === "textEdit" ||
		isDrawingPath(state),
});

/**
 * Builds the stable interaction sub-handle assembled into the Canvas handle.
 *
 * @param canvasState - Current controller state, read at call time (not at
 *   render time) so the handle stays referentially stable
 * @param openCanvasId - The canvas object whose document that is, fixed for the
 *   screen's lifetime; null for the file's own
 */
export const useInteractionHandle = (
	canvasState: CanvasControllerState,
	openCanvasId: string | null,
): CanvasInteractionHandle => {
	const canvasStateRef = useCanvasStateMirror(canvasState);

	return useMemo(
		() => ({
			getStatus: () =>
				resolveInteractionStatus(canvasStateRef.current, openCanvasId),
		}),
		[canvasStateRef, openCanvasId],
	);
};
