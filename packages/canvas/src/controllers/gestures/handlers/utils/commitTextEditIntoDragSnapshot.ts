import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { commitTextEditIfNeeded } from "../../../utils/commitTextEditIfNeeded";
import { readOpenTextEdit } from "../../../utils/readOpenTextEdit";

/**
 * commitTextEditIfNeeded for the handlers whose gestures can change canvas
 * content, which is what keeps a drag on content from running beside an open
 * text edit (see CanvasDrag). Which handlers commit an open edit, and at which event — the one
 * list of them:
 * - ObjectEventHandler, ConnectorEventHandler and ControlEventHandler: here, on
 *   every event before they handle or route it, a touch press excepted
 *   (commitTextEditUnlessTouchPress)
 * - CanvasEventHandler: here, on every mouse or pen event but zoom and scroll,
 *   before it handles it; on touch only at a click or longPress, through
 *   commitTextEditIfNeeded, so a one-finger pan of the background leaves the
 *   edit open
 * - StencilLibraryItemHandler: here, in its own dragStart, and through
 *   commitTextEditIfNeeded in its click; its press leaves the edit open whatever
 *   the pointer. MenuEventHandler, the router above it, commits nothing, since a
 *   menu drag leaves the edit open
 *
 * At a dragStart the commit lands ahead of the drag's first frame: handleGesture
 * froze the drag's start snapshot before routing, and a frame that moves is
 * rebuilt from it, so every object the commit changed is written into
 * `startSnapshot.objects` as well; left out, the next frame would put the old
 * text back. That is the owner, and whatever a commit taking its slot away
 * changed beside it through the kind's `delete` (connector ends moved by its
 * `connectPointRemap`); an owner the commit took out (an empty paragraph a flow's
 * "+" put in) leaves the snapshot too.
 *
 * Only `objects` is patched; the keyPoints, bboxes and snap candidates frozen
 * beside it are not rebuilt. A commit that writes text changes none of the
 * geometry they were frozen from (an auto-height resize lands later, in the
 * reducer). One that takes the slot away runs the kind's `delete`, which may;
 * the only kind doing so is the connector label, and those three hold no
 * connector. A kind whose `delete` moves or resizes a framed object needs them
 * rebuilt here.
 *
 * @param state - The state the event arrived on; returned as is when no edit
 *   is open. With no drag open (a press, click or doubleClick, or a handler run
 *   outside handleGesture) this is a plain commit
 * @param registries - The canvas's registries, handed on to the commit (commitTextEditIfNeeded)
 */
export const commitTextEditIntoDragSnapshot = (
	state: CanvasControllerState,
	registries: Pick<ICanvasRegistries, "objectPartKind">,
): CanvasControllerState => {
	const openEdit = readOpenTextEdit(state);
	if (openEdit === null) {
		return state;
	}
	const committed = commitTextEditIfNeeded(state, registries);
	const { drag } = committed;
	// Unchanged objects: the edit closed with nothing to write.
	if (drag === null || committed.objects === state.objects) {
		return committed;
	}
	const snapshotObjects = { ...drag.startSnapshot.objects };
	for (const [objectId, committedObject] of Object.entries(committed.objects)) {
		if (committedObject !== state.objects[objectId]) {
			snapshotObjects[objectId] = committedObject;
		}
	}
	// A paragraph a flow's "+" put in, taken out again by an empty commit
	// (removeUncommittedInsertion).
	if (
		openEdit.draft.uncommittedInsertion &&
		!(openEdit.object.id in committed.objects)
	) {
		delete snapshotObjects[openEdit.object.id];
	}
	return {
		...committed,
		drag: {
			...drag,
			startSnapshot: { ...drag.startSnapshot, objects: snapshotObjects },
		},
	};
};
