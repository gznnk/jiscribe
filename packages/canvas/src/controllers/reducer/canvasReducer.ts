import type { CanvasDoc } from "@jiscribe/doc";
import { normalizeRichText } from "@jiscribe/doc";

import type { CanvasAction } from "./CanvasActions";
import type { CanvasControllerState, DocSnapshot } from "../CanvasTypes";
import {
	canApplyMetaProperty,
	handleMetaPropertyUpdate,
} from "./handlers/handleMetaPropertyUpdate";
import { handlePaste } from "./handlers/handlePaste";
import {
	canApplyTransformProperty,
	handleTransformPropertyUpdate,
} from "./handlers/handleTransformPropertyUpdate";
import { applyPendingScopeChange } from "./utils/applyPendingScopeChange";
import { calcViewportToRevealActivePart } from "./utils/calcViewportToRevealActivePart";
import { extendPastLastTextSlot } from "./utils/extendPastLastTextSlot";
import { pruneMovePreview } from "./utils/pruneMovePreview";
import { stayInsideAcrossSync } from "./utils/stayInsideAcrossSync";
import type { CanvasState } from "../../states/canvas/CanvasState";
import { isNestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import {
	executeCommand,
	handleCommand,
} from "../commands/handlers/handleCommand";
import { isLastDuplicateStillSelected } from "../commands/selection/utils/computeDuplicateOffset";
import { StartTextEditCommand } from "../commands/text/StartTextEditCommand";
import {
	enterPreview,
	leavePreview,
} from "../commands/view/utils/previewTransitions";
import { requestLeaveCanvas } from "../commands/view/utils/requestLeaveCanvas";
import { handleGesture } from "../gestures/handlers/handleGesture";
import {
	createDocSnapshotFromState,
	dropDocCache,
} from "../history/resolveDocSnapshot";
import {
	canNavigateHistory,
	restoreHistorySnapshot,
} from "../history/restoreHistorySnapshot";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import { createMultiSelectGroup } from "../selection/readers/createMultiSelectGroup";
import { reconcileSelection } from "../selection/writers/reconcileSelection";
import {
	getTextSlotCycle,
	selectAdjacentTextSlot,
} from "../selection/writers/selectAdjacentTextSlot";
import { selectRequestedIds } from "../selection/writers/selectRequestedIds";
import { settleTransition } from "../settle/settleTransition";
import { applyStyleIntent } from "../style/walk/applyStyleIntent";
import { commitTextEditIfNeeded } from "../textEdit/commitTextEditIfNeeded";
import {
	applyDocumentProperty,
	canApplyDocumentProperty,
} from "../utils/applyDocumentProperty";
import { calcViewportToRevealObjects } from "../utils/camera/calcViewportToRevealObjects";
import { isSameCamera } from "../utils/camera/isSameCamera";
import { readScrollWall } from "../utils/camera/readScrollWall";
import { replaceDocumentFields } from "../utils/documentFields";
import { canEnterCanvas } from "../utils/enteredCanvas/canEnterCanvas";
import { mapViewportOutOfFrame } from "../utils/enteredCanvas/mapViewportThroughFit";
import { closeStencilPopups } from "../utils/uiState/closeStencilPopups";
import { createInertDrag } from "../utils/uiState/createInertDrag";
import { NORMAL_MODE } from "../utils/uiState/normalMode";
import { isPreviewing } from "../utils/uiState/previewState";
import { readTextEditDraft } from "../utils/uiState/readTextEditDraft";
import { resetUiState } from "../utils/uiState/resetUiState";

/**
 * Builds the root reducer for the canvas controller, closing over the canvas's
 * registry bundle. React's `useReducer` requires a `(state, action) => state`
 * signature, so the bundle is captured here (rather than passed per dispatch)
 * and handed to each handler that needs it — the registries are dependencies,
 * not state (#165).
 *
 * A case that changes the objects or the selection settles its result
 * (settleTransition) once, before anything that reads the settled objects: the
 * move preview, the camera and the history. A case that adopts a document, or
 * changes neither, returns its result unsettled.
 *
 * Entering and leaving a canvas object, and going from one into another, swap the
 * document being edited, which no case does itself: whoever wants it sets
 * `pendingScopeChange`, and the last step of every pass carries it out
 * (applyPendingScopeChange), after the settling and the recording and settled by
 * neither.
 *
 * @param registries - The canvas's registry bundle
 */
export const createCanvasReducer = (
	registries: CanvasRegistries,
): ((
	state: CanvasControllerState,
	action: CanvasAction,
) => CanvasControllerState) => {
	const reduceDocumentAction = createDocumentActionReducer(registries);
	return (state, action) =>
		applyPendingScopeChange(reduceDocumentAction(state, action), registries);
};

/**
 * The transition an action makes on the document being edited, before the
 * scope change it may ask for (`pendingScopeChange`) is carried out.
 */
const createDocumentActionReducer =
	(registries: CanvasRegistries) =>
	(
		state: CanvasControllerState,
		action: CanvasAction,
	): CanvasControllerState => {
		switch (action.type) {
			case "GESTURE": {
				const gestureResult = handleGesture(
					state,
					action.gesture,
					registries,
					action.gestureHandling,
				);
				const settledState = settleTransitionInScope(
					gestureResult,
					state,
					registries,
				);
				const prunedState = pruneMovePreview(
					settledState,
					gestureResult.objects,
				);
				return recordHistoryIfNeeded(prunedState, state);
			}

			case "COMMAND": {
				const commandResult = handleCommand(
					state,
					action.commandId,
					registries,
				);
				const settledState = settleTransitionInScope(
					commandResult,
					state,
					registries,
				);
				const revealedState = revealActivePart(settledState, state, registries);
				return recordHistoryIfNeeded(revealedState, state);
			}

			case "RUN_PENDING_COMMAND": {
				// An undo or a document swap got there first, and cancelled it.
				if (state.pendingBusyCommandId === null) {
					return state;
				}
				// Cleared before the command, so every way out of it carries the
				// cleared id, the ones returning the state they were given included.
				const clearedState = { ...state, pendingBusyCommandId: null };
				const commandResult = executeCommand(
					clearedState,
					state.pendingBusyCommandId,
					registries,
				);
				const settledState = settleTransitionInScope(
					commandResult,
					clearedState,
					registries,
				);
				const revealedState = revealActivePart(
					settledState,
					clearedState,
					registries,
				);
				return recordHistoryIfNeeded(revealedState, clearedState);
			}

			case "REVERT_HISTORY": {
				// Preview edits nothing, the host's handle included.
				if (isPreviewing(state)) {
					return state;
				}
				const { past, present, future } = state.history;
				// By source: an entry leaving present is replaced by a copy without its
				// Doc cache, so the source is what stays the same (see DocSnapshot).
				const markIndex = past.findIndex(
					(entry) => entry.source === action.entry,
				);
				// Off the stack, or already the present one: either way there is
				// nothing to undo back to (see RevertHistoryAction).
				if (markIndex < 0 || !canNavigateHistory(state)) {
					return state;
				}
				// The stacks the same number of undos would have left: everything
				// after the target moves to the redo stack, oldest first, with the
				// state being left behind on top of it.
				const revertedResult = restoreHistorySnapshot(
					state,
					{
						past: past.slice(0, markIndex),
						present: past[markIndex],
						future: [
							...past.slice(markIndex + 1),
							dropDocCache(present),
							...future,
						],
					},
					registries,
				);
				// Not recorded: restoring is not a commit, and recordHistoryIfNeeded
				// would no-op on the unchanged commitVersion anyway.
				return settleTransitionInScope(revertedResult, state, registries);
			}

			case "REMEASURE_TEXT": {
				// Web fonts arrive after the first paint, so every box derived before
				// then was measured against a fallback face. Not a commit: the doc
				// stores no size, so nothing about it changed.
				const remeasuredState = settleTransition(state, state, registries, {
					forceRemeasure: true,
				});
				// Mid-drag, a re-measured box is no longer the move's translation of
				// its start state, so it has to be drawn from the state from now on.
				return pruneMovePreview(remeasuredState, state.objects);
			}

			case "CONTAINER_RESIZE": {
				// A left or top edge that moved would carry the drawing with it, since
				// the screen position of a world point is measured from that corner.
				// Undoing the move on minX / minY in the same commit keeps the drawing
				// pinned: the sidebar covers and uncovers the left strip, and the
				// toolbar the top one, rather than pushing it.
				const { leftEdgeShift = 0, topEdgeShift = 0 } = action;
				return {
					...state,
					viewport: {
						...state.viewport,
						minX:
							leftEdgeShift !== 0
								? state.viewport.minX + leftEdgeShift / state.viewport.zoom
								: state.viewport.minX,
						minY:
							topEdgeShift !== 0
								? state.viewport.minY + topEdgeShift / state.viewport.zoom
								: state.viewport.minY,
						width: action.dimensions.width,
						height: action.dimensions.height,
					},
				};
			}

			case "SET_VIEWPORT": {
				// Camera and measured size land together; see SetViewportAction.
				return { ...state, viewport: action.viewport };
			}

			case "SET_CAMERA": {
				// No-op when the camera is unchanged so a repeated imperative
				// setViewport with the same camera does not churn state.
				if (isSameCamera(state.viewport, action.camera)) {
					return state;
				}
				// Keep width/height (container-measured); only the camera is host-controlled.
				const { minX, minY, zoom } = action.camera;
				return {
					...state,
					viewport: { ...state.viewport, minX, minY, zoom },
				};
			}

			case "SET_SELECTION": {
				// Preview selects nothing, the host's handle included.
				if (isPreviewing(state)) {
					return state;
				}
				// Resolved against the state as it stands: a commit rewrites one
				// object's text, never which ids the canvas holds, so what the request
				// resolves to is the same before and after one.
				const { selectedIds } = selectRequestedIds(action.ids, state.objects);
				// A request naming the selection already held moves nothing, so an open
				// session stays open — `selection.part` and all, since a session over a
				// type with slots dies the moment the slot is no longer named
				// (reconcileSelection). Otherwise a host restating the selection it just
				// read would end typing it never asked about.
				if (
					state.mode.kind === "textEdit" &&
					selectedIds.length === state.selection.objectIds.length &&
					selectedIds.every(
						(id, index) => id === state.selection.objectIds[index],
					)
				) {
					return state;
				}
				// An open editing session belongs to the selection it sits on (see
				// CanvasMode), so moving the selection ends the session rather than
				// leaving it pointing at whatever was just selected. Committed, not
				// discarded: the host asked for another selection, not for the typing
				// to be thrown away.
				const committedResult = commitTextEditIfNeeded(state, registries);
				const selectedResult: CanvasControllerState = {
					...committedResult,
					// The part hanging off the previous selection means nothing for the
					// new one, nor does the open submenu (same clears as SelectAllCommand).
					selection: { objectIds: selectedIds, part: null },
					multiSelectGroup: createMultiSelectGroup(
						selectedIds,
						committedResult.objects,
						registries,
						committedResult.multiSelectGroup,
					),
					objectMenuOpenId: null,
					...closeStencilPopups(),
				};
				// Recorded as the commit is when Escape or a press ends it
				// (END_TEXT_EDIT), so a committed body is undoable here too.
				const settledState = settleTransition(
					selectedResult,
					state,
					registries,
				);
				return recordHistoryIfNeeded(settledState, state);
			}

			case "SET_HOST_VIEW_ONLY": {
				if (action.isViewOnly === (state.previewOwner === "host")) {
					return state;
				}
				if (!action.isViewOnly) {
					// Only the host's own preview gets here: a toggled one is not the
					// prop's to end and returns above.
					return leavePreview(state);
				}
				// Entering commits an open text edit and drops the selection, so it
				// settles and records as SET_SELECTION does.
				const previewedResult = enterPreview(state, registries, "host");
				const settledState = settleTransition(
					previewedResult,
					state,
					registries,
				);
				return recordHistoryIfNeeded(settledState, state);
			}

			case "SET_PAN_KEY_HELD": {
				if (action.isHeld === state.isPanKeyHeld) {
					return state;
				}
				// Raised mid-drag it would turn the rest of that drag into a pan
				// (isPanKeyPan); under a modal nothing on the canvas is pressed.
				if (
					action.isHeld &&
					(state.drag !== null || state.activeModal !== null)
				) {
					return state;
				}
				// The rubber band of an open path promises a vertex on the next click,
				// which a Space pan takes; a hover brings it back once Space is let go.
				return action.isHeld
					? { ...state, isPanKeyHeld: true, pathPreview: null }
					: { ...state, isPanKeyHeld: false };
			}

			case "STYLE_INTENT": {
				// Style writes take two paths.
				// (1) This case: dispatched from usePropertyUpdaters' handleStyleIntent via React
				//     onChange events — the ObjectMenu's number input and keyboard-driven slider and
				//     the properties sidebar's callback-writing controls — none of which fires a
				//     gesture.
				// (2) applyStyleAction: via the gesture system (set: / slider:), from the
				//     ObjectMenu's and the sidebar's buttons and sliders (ObjectMenuHandler /
				//     PropertyPanelHandler). That path does not go through here.
				// Both end at the same apply; what differs is only the commit tail below. The
				// intent arrives stated, a surface that holds a name and a string having read it
				// through the shared toStyleIntent.
				const updated = applyStyleIntent(state, action.intent, registries);
				// A preview is settled like the commit: it draws at the new
				// typography, so its box is measured at the new typography too.
				if (!action.commit) {
					return settleTransition(updated, state, registries);
				}
				const coalesceKey = action.coalesceHistory
					? buildPropertyCoalesceKey(
							state,
							STYLE_INTENT_COALESCE_PREFIX,
							action.intent.kind,
						)
					: null;
				return commitPropertyUpdate(updated, state, coalesceKey, registries);
			}

			case "TRANSFORM_PROPERTY_UPDATE": {
				// The sibling route to STYLE_INTENT for the geometry no StyleIntent
				// names; dispatched from the properties sidebar's
				// number inputs, which fire no gesture (see TransformPropertyUpdateAction).
				const updated = handleTransformPropertyUpdate(
					state,
					action.property,
					action.value,
					registries,
				);
				// Nothing moved. For a preview that is the end of it; for a commit it is
				// the normal case, since the field previews while typing and the frame
				// holds the value by the time Enter commits it — the commit is what
				// records that preview. Only a value nothing could take stays a no-op.
				if (
					updated === state &&
					(!action.commit ||
						!canApplyTransformProperty(state, action.property, action.value))
				) {
					return state;
				}
				if (!action.commit) {
					return settleTransition(updated, state, registries);
				}
				const coalesceKey = action.coalesceHistory
					? buildPropertyCoalesceKey(
							state,
							TRANSFORM_PROPERTY_COALESCE_PREFIX,
							action.property,
						)
					: null;
				return commitPropertyUpdate(updated, state, coalesceKey, registries);
			}

			case "DOCUMENT_PROPERTY_UPDATE": {
				// The third property route: what the sidebar states about the document
				// itself rather than about a selection.
				//
				// null drops the setting, which hands it back to the host (the
				// headless setBackground / setView ops' rule).
				const updated = applyDocumentProperty(state, action);
				// A commit of the value already set is recorded, not skipped: the
				// fields preview while typing, so the value is already in place when
				// Enter commits it (the same rule as the transform route). Only a
				// value the document cannot hold stays a no-op.
				if (
					updated === state &&
					(!action.commit || !canApplyDocumentProperty(action))
				) {
					return state;
				}
				if (!action.commit) {
					return settleTransition(updated, state, registries);
				}
				const coalesceKey = action.coalesceHistory
					? buildPropertyCoalesceKey(
							state,
							DOCUMENT_PROPERTY_COALESCE_PREFIX,
							action.property,
						)
					: null;
				return commitPropertyUpdate(updated, state, coalesceKey, registries);
			}

			case "META_PROPERTY_UPDATE": {
				// The fourth property route: the note the selected object carries in
				// the document. Nothing is drawn from it, so the object's box is the one
				// it already had.
				const updated = handleMetaPropertyUpdate(
					state,
					action.property,
					action.value,
				);
				// Nothing changed. For a preview that is the end of it; for a commit it
				// is the normal case, since the field previews while typing and the
				// object holds the text by the time the blur commits it — the commit is
				// what records that preview. Only an edit with no target stays a no-op.
				if (
					updated === state &&
					(!action.commit || !canApplyMetaProperty(state))
				) {
					return state;
				}
				if (!action.commit) {
					return settleTransition(updated, state, registries);
				}
				const coalesceKey = action.coalesceHistory
					? buildPropertyCoalesceKey(
							state,
							META_PROPERTY_COALESCE_PREFIX,
							action.property,
						)
					: null;
				return commitPropertyUpdate(updated, state, coalesceKey, registries);
			}

			case "SYNC_EXTERNAL": {
				// Only genuine external changes reach here: fold-backs of our own saves
				// are recognized by the self-save nonce tracker and dropped before dispatch
				// (see useSyncExternalDoc), so they never touch history or UI state.
				//
				// The same document edited elsewhere, so the entries recorded for it stay
				// usable: the current present moves onto past and the edit becomes
				// undoable like any local commit.
				//
				// Not settled: the mapper derived the payload's values, and the
				// history entry is built from the host's doc as it came.
				const keptPast = [
					...state.history.past,
					dropDocCache(state.history.present),
				];
				const adoptedState = adoptDocumentState(
					state,
					action.payload,
					action.doc,
					keptPast,
				);
				const scopedState = stayInsideAcrossSync(
					adoptedState,
					state,
					registries,
				);
				return reconcileSelection(scopedState, registries.objectPartKind);
			}

			case "LOAD_DOCUMENT": {
				// Another document, so its predecessor's entries go with it: undoing into
				// them would restore the old contents under the new document's name
				// (see LoadDocumentAction).
				// Not settled, as SYNC_EXTERNAL is not.
				const adoptedState = adoptDocumentState(
					state,
					action.payload,
					action.doc,
					[],
				);
				return reconcileSelection(adoptedState, registries.objectPartKind);
			}

			case "ENTER_CANVAS": {
				if (!canEnterCanvas(state, action.frameId)) {
					return state;
				}
				return {
					...state,
					pendingScopeChange: { kind: "enter", frameId: action.frameId },
				};
			}

			case "LEAVE_CANVAS": {
				const leavingResult = requestLeaveCanvas(state, registries);
				if (leavingResult === state) {
					return state;
				}
				// The commit of an open text edit is settled and recorded inside.
				const settledState = settleTransition(leavingResult, state, registries);
				return recordHistoryIfNeeded(settledState, state);
			}

			case "UPDATE_TEXT_EDIT": {
				const draft = readTextEditDraft(state);
				if (draft === null) {
					return state;
				}
				// The editor reports the body as it reads back off its surface, styling
				// included, so the draft holds exactly what is on screen.
				return {
					...state,
					mode: {
						kind: "textEdit",
						draft: { ...draft, text: normalizeRichText(action.text) },
					},
				};
			}

			case "UPDATE_TEXT_EDIT_SELECTION": {
				const draft = readTextEditDraft(state);
				if (draft === null) {
					return state;
				}
				return {
					...state,
					mode: {
						kind: "textEdit",
						draft: { ...draft, selection: action.selection },
					},
				};
			}

			case "END_TEXT_EDIT": {
				if (state.mode.kind !== "textEdit") {
					return state;
				}

				if (action.commit) {
					// Defensive: no current path reaches this mid-drag (the editor
					// cancels through here, and commits through CommitTextEditCommand,
					// which the drag gate refuses). Only a drag not on canvas content
					// runs beside a session (see CanvasDrag), and a menu slider holds its
					// uncommitted preview in the objects meanwhile, which a commit
					// recorded then would put into the history as if it had been chosen.
					if (state.drag !== null) {
						return state;
					}
					const committedResult = commitTextEditIfNeeded(state, registries);
					const settledState = settleTransition(
						committedResult,
						state,
						registries,
					);
					return recordHistoryIfNeeded(settledState, state);
				}

				// On cancel, close only the session: nothing reaches the document.
				// A pick the session held alive past its kind's `has` goes with it (a
				// connector label still empty, reconcileSelection).
				return settleTransition(
					{ ...state, mode: NORMAL_MODE },
					state,
					registries,
				);
			}

			case "STEP_TEXT_EDIT": {
				// Refused mid-drag for the reason END_TEXT_EDIT's commit is. Defensive
				// too: the steps it takes already find no slot order mid-drag
				// (readSelectedTextSlotOrder).
				if (readTextEditDraft(state) === null || state.drag !== null) {
					return state;
				}
				// Committed before the selection moves: the draft is bound to the slot
				// the selection names (see CanvasMode).
				const committedResult = commitTextEditIfNeeded(state, registries);
				// Only the editor's Tab grows the object: Shift+Tab and the canvas Tab
				// wrap at the last slot.
				const extendedResult =
					action.step === 1
						? extendPastLastTextSlot(committedResult, registries.objectPartKind)
						: null;
				// With nowhere to step to (a sole slot that does not grow), the edit
				// stays open as it was, uncommitted.
				if (
					extendedResult === null &&
					getTextSlotCycle(committedResult, registries.objectPartKind) === null
				) {
					return state;
				}
				const steppedResult =
					extendedResult ??
					selectAdjacentTextSlot(
						committedResult,
						action.step,
						registries.objectPartKind,
					);
				// Opened before the settling, so the selection step finds the pick
				// of the slot the edit is on rather than a pick no edit holds.
				const openedResult = StartTextEditCommand.execute(
					steppedResult,
					registries,
				);
				// Settled and recorded once against the state before both the commit
				// and the growth: the history snapshot holds the document alone, so
				// this stores the same entry END_TEXT_EDIT would, one entry for the two.
				const settledState = settleTransition(openedResult, state, registries);
				const revealedState = revealActivePart(settledState, state, registries);
				return recordHistoryIfNeeded(revealedState, state);
			}

			case "PASTE": {
				// Paste is a command executed by callback, so it misses the mid-drag
				// refusal in handleCommand and takes the same one here.
				if (state.drag !== null) {
					return state;
				}
				// A canvas holds no canvas. Refused here and not by the paste callback:
				// that one waits for the OS clipboard, and the person may have gone
				// inside in the meantime.
				if (
					state.enteredCanvas !== null &&
					Object.values(action.data.objects).some(isNestedCanvasState)
				) {
					return state.contextMenuPosition === null
						? state
						: { ...state, contextMenuPosition: null };
				}
				const isChainedPaste = isLastDuplicateStillSelected(state);
				const pastedResult = handlePaste(state, action.data, registries);
				const settledState = settleTransition(pastedResult, state, registries);
				if (!isChainedPaste) {
					return recordHistoryIfNeeded(settledState, state);
				}
				// A repeated paste lands a step on from the last copy even off screen
				// (handlePaste). Revealed after the settling, which re-measures the
				// untrusted copies' content and may resize them.
				const revealedViewport = calcViewportToRevealObjects(
					settledState.viewport,
					settledState.selection.objectIds,
					settledState.objects,
					registries,
					() => readScrollWall(settledState, registries),
				);
				return recordHistoryIfNeeded(
					revealedViewport === settledState.viewport
						? settledState
						: { ...settledState, viewport: revealedViewport },
					state,
				);
			}

			case "CANCEL_DRAG": {
				const { drag } = state;
				if (drag === null) {
					return state;
				}
				switch (drag.kind) {
					case "marquee": {
						// Back to the selection the marquee's dragStart claimed, not to
						// startSnapshot.selectedIds: an additive marquee started over a
						// selected connector drops the connector there, and Escape must not
						// bring it back. A plain marquee lands on nothing because the
						// `pressed` before its dragStart already cleared the selection
						// (CanvasEventHandler); that press is a gesture of its own, so the
						// selection from before it is not restored.
						//
						// The settling finds nothing to do: these are the selection and
						// group the state held at dragStart, which were consistent with the
						// objects then, and a marquee moves no object.
						//
						// Dropped to "inert" rather than to null: the pointer is still down,
						// and the recognizer keeps sending drag frames and a dragEnd. The
						// marquee branch and MarqueeRect both look for kind "marquee", so the
						// remaining frames select nothing and draw no rectangle, and
						// handleGesture drops the drag on dragEnd whatever its kind. Until
						// then the drag stays non-null, so commands stay refused
						// (handleCommand). Not a commit, so nothing is recorded.
						const restoredState: CanvasControllerState = {
							...state,
							selection: { objectIds: drag.baseIds, part: null },
							multiSelectGroup:
								drag.baseIds.length > 0
									? drag.startSnapshot.multiSelectGroup
									: null,
							drag: createInertDrag(drag.startSnapshot, drag.objectsBeforeDrag),
						};
						return settleTransition(restoredState, state, registries);
					}
					default:
						// The other kinds have their frames written straight into the
						// objects by handlers that do not look at the kind, so a restore
						// here would be re-applied by the next frame. One that becomes
						// cancellable gets a case of its own above.
						return state;
				}
			}

			case "CLOSE_CONTEXT_MENU": {
				if (state.contextMenuPosition === null) {
					return state;
				}
				return { ...state, contextMenuPosition: null };
			}

			case "CLOSE_MODAL": {
				if (state.activeModal === null) {
					return state;
				}
				return { ...state, activeModal: null };
			}

			case "CLOSE_OTHER_SHAPES_POPOVER": {
				if (!state.isOtherShapesPopoverOpen) {
					return state;
				}
				return { ...state, isOtherShapesPopoverOpen: false };
			}

			default:
				return state;
		}
	};

/**
 * Installs a document handed in from outside over the current state, shared by
 * the two actions that do so (SYNC_EXTERNAL / LOAD_DOCUMENT). Everything the doc
 * carries is replaced wholesale and every transient field that pointed into the
 * old objects is reset with them; the viewport alone survives, since it belongs
 * to the person looking rather than to the document. From inside a canvas object
 * the person is put outside, the viewport mapped back out, and whatever was
 * uncommitted in there is dropped (SYNC_EXTERNAL then keeps them inside where it
 * can, stayInsideAcrossSync).
 *
 * @param payload - The state of `doc`
 * @param doc - The document as the host passed it, held as the new entry's
 *   `openedDoc`: saving or comparing the entry answers the host's own doc, not
 *   a rebuild of it
 * @param past - The undo stack to keep, capped here at the newest 50 entries.
 *   The one thing the two actions disagree on: an external edit to the same
 *   document keeps the stack, another document drops it (pass `[]`)
 */
const adoptDocumentState = (
	state: CanvasControllerState,
	payload: CanvasState,
	doc: CanvasDoc,
	past: readonly DocSnapshot[],
): CanvasControllerState => ({
	...replaceDocumentFields(state, payload),
	...resetUiState(),
	viewport:
		state.enteredCanvas === null
			? state.viewport
			: mapViewportOutOfFrame(state.viewport, state.enteredCanvas.fit),
	enteredCanvas: null,
	// Adopting a document is a history boundary. Since past is set directly without
	// going through recordHistoryIfNeeded, explicitly reset the coalesce state here
	// (do not carry over the recorded value from a preceding nudge).
	historyCoalesce: { recorded: null, pending: null },
	history: {
		past: past.slice(-50),
		present: createDocSnapshotFromState(payload, doc),
		// Cleared either way: a redo would reapply an edit that the incoming
		// document knows nothing about.
		future: [],
	},
});

/**
 * settleTransition for the cases that can restore a history entry, which puts
 * the person outside when the entry's file lacks the canvas they are inside of
 * (restoreHistorySnapshot). Such a result holds another document than
 * `previousState`, so there is nothing to compare it against and it is returned
 * as it is.
 */
const settleTransitionInScope = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
	registries: CanvasRegistries,
): CanvasControllerState =>
	state.enteredCanvas?.frameId === previousState.enteredCanvas?.frameId
		? settleTransition(state, previousState, registries)
		: state;

/** Prefix of the coalesce key for consecutive style-intent commits (ObjectMenu or sidebar) */
const STYLE_INTENT_COALESCE_PREFIX = "style-intent";

/** Prefix of the coalesce key for consecutive properties-sidebar transform commits */
const TRANSFORM_PROPERTY_COALESCE_PREFIX = "transform-property";

/** Prefix of the coalesce key for consecutive properties-sidebar document commits */
const DOCUMENT_PROPERTY_COALESCE_PREFIX = "document-property";

/** Prefix of the coalesce key for consecutive properties-sidebar meta commits */
const META_PROPERTY_COALESCE_PREFIX = "meta-property";

/**
 * Builds the coalesce key for a property commit. The target identity is part of the
 * key, so a changed selection (or a different property) automatically becomes a
 * separate undo entry; the prefix keeps the four routes apart, since the same name
 * can mean a different edit on each.
 */
const buildPropertyCoalesceKey = (
	state: CanvasControllerState,
	prefix: string,
	property: string,
): string => {
	return `${prefix}:${property}:${state.selection.objectIds.join(",")}`;
};

/**
 * Commits a property update that has already been applied: raises commitVersion
 * and arms the coalesce key, settles, then records the entry. Shared by the
 * four property routes (style / transform / document / meta), which differ only
 * in what they apply. The bump comes before the settling, so the steps gated on
 * a commit (connector vertices) see it as one.
 */
const commitPropertyUpdate = (
	updatedState: CanvasControllerState,
	previousState: CanvasControllerState,
	coalesceKey: string | null,
	registries: CanvasRegistries,
): CanvasControllerState => {
	const committedResult: CanvasControllerState = {
		...updatedState,
		commitVersion: previousState.commitVersion + 1,
		historyCoalesce:
			coalesceKey === null
				? updatedState.historyCoalesce
				: { ...updatedState.historyCoalesce, pending: coalesceKey },
	};
	const settledState = settleTransition(
		committedResult,
		previousState,
		registries,
	);
	return recordHistoryIfNeeded(settledState, previousState);
};

/**
 * Brings the moved pick into view, against the state the command ran on: what
 * follows the settling of COMMAND, RUN_PENDING_COMMAND and STEP_TEXT_EDIT.
 */
const revealActivePart = (
	settledState: CanvasControllerState,
	previousState: CanvasControllerState,
	registries: CanvasRegistries,
): CanvasControllerState => {
	// Pointer gestures pick what is already under the pointer; a command
	// moving the pick (an arrow key, Tab) may land it off screen.
	const revealedViewport = calcViewportToRevealActivePart(
		settledState.viewport,
		previousState.selection,
		settledState.selection,
		settledState.objects,
		registries.objectPartKind,
	);
	if (revealedViewport === settledState.viewport) {
		return settledState;
	}
	return { ...settledState, viewport: revealedViewport };
};

/**
 * Time window (milliseconds) for coalescing consecutive operations into a single undo entry.
 * As long as operations with the same coalesceKey continue within this interval, only present is
 * updated without growing past.
 */
const HISTORY_COALESCE_WINDOW_MS = 1000;

/**
 * Records history if commitVersion has changed, and also raises a save request.
 * An entry committed inside a canvas object records which one, with the outer
 * document around it, so that every entry stands for the whole file.
 * Only canvasReducer may call this.
 *
 * On commit, if an event handler has set a coalesce key in state.historyCoalesce.pending, then as
 * long as the previous commit (recorded) has the same key and is within the time window, present is
 * swapped without growing past, coalescing consecutive operations into a single entry (e.g. repeated
 * arrow-key nudges). pending is consumed by the history layer here and always reset to null.
 */
const recordHistoryIfNeeded = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
): CanvasControllerState => {
	if (!(
		state.commitVersion > 0 &&
		state.commitVersion !== previousState.commitVersion
	)) {
		return state;
	}

	const { enteredCanvas } = state;
	const now = Date.now();

	// Match the coalesce key set by the handler (intent) against the previous commit's coalesce id (recorded)
	const pending = state.historyCoalesce.pending;
	const previousRecorded = previousState.historyCoalesce.recorded;
	const canMerge =
		pending !== null &&
		previousRecorded !== null &&
		previousRecorded.key === pending &&
		now - previousRecorded.time <= HISTORY_COALESCE_WINDOW_MS;

	const past = canMerge
		? state.history.past
		: [...state.history.past, dropDocCache(state.history.present)].slice(-50);

	return {
		...state,
		saveRequest: {
			version: state.saveRequest.version + 1,
			nonce: crypto.randomUUID(),
		},
		// Consume pending and update recorded (a non-coalescing commit becomes null = coalesce boundary). pending is always reset to null.
		historyCoalesce: {
			recorded: pending === null ? null : { key: pending, time: now },
			pending: null,
		},
		history: {
			past,
			// Lazy snapshot: the Doc tree is not rebuilt here. During a coalesce
			// merge past is untouched too, so a key-repeat commit does zero
			// O(N) conversion work.
			present: createDocSnapshotFromState(
				state,
				null,
				enteredCanvas === null
					? null
					: {
							frameId: enteredCanvas.frameId,
							outerSource: enteredCanvas.outer,
							outerTextMeasurementGeneration:
								enteredCanvas.outerTextMeasurementGeneration,
						},
			),
			future: [],
		},
	};
};
