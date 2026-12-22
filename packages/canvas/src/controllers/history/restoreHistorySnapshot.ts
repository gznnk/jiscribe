import { calcViewportToRevealHistoryChange } from "./calcViewportToRevealHistoryChange";
import { projectSnapshotToScope } from "./projectSnapshotToScope";
import type { CanvasControllerState, HistoryState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../selection/readers/createMultiSelectGroup";
import { selectRequestedIds } from "../selection/writers/selectRequestedIds";
import { readScrollWall } from "../utils/camera/readScrollWall";
import { pickDocumentFields } from "../utils/documentFields";
import { mapViewportOutOfFrame } from "../utils/enteredCanvas/mapViewportThroughFit";
import { replaceEnteredCanvasOuter } from "../utils/enteredCanvas/replaceEnteredCanvasOuter";
import { remeasureDocSourceIfStale } from "../utils/remeasureDocSourceIfStale";
import { isDrawingPath } from "../utils/uiState/isDrawingPath";
import { resetUiState } from "../utils/uiState/resetUiState";

/**
 * Whether undo, redo and revert should be offered right now — the enabled look
 * of a toolbar button or menu item. An open text editor holds work the swap
 * would throw away, and its own Ctrl+Z belongs to the textarea, so the offer is
 * withdrawn until the edit is finished or abandoned. A path being placed one
 * vertex at a time (`mode.path`) withdraws it on the same terms: the swap would
 * drop its vertices, and Ctrl+Z takes back its last vertex instead
 * (RemoveLastPathPointCommand). A drag in progress is not
 * part of this: no button can be pressed while the pointer is captured, so
 * dimming one only makes the bar flicker for the length of the drag. The drag is
 * guarded where it matters instead, on execution ({@link canNavigateHistory}).
 *
 * @param state - The controller state to judge
 * @returns True when neither a text edit nor a path is open; says nothing
 *   about whether there is an entry to move to, which each caller checks for
 *   its own direction
 */
export const canOfferHistoryNavigation = (
	state: CanvasControllerState,
): boolean => state.mode.kind !== "textEdit" && !isDrawingPath(state);

/**
 * Whether the history may actually be navigated right now — the guard on the
 * execution itself. Beyond {@link canOfferHistoryNavigation}, a drag half-done
 * holds work the swap would throw away, so a keyboard shortcut arriving
 * mid-drag must leave the state as it is.
 *
 * @param state - The controller state to judge
 * @returns True when nothing is in progress; says nothing about whether there
 *   is an entry to move to, which each caller checks for its own direction
 */
export const canNavigateHistory = (state: CanvasControllerState): boolean =>
	canOfferHistoryNavigation(state) && state.drag === null;

/**
 * Moves the canvas onto another history entry — the one state transition undo,
 * redo and revert all make. Only the stacks differ between them, so the caller
 * hands in the history it wants to end up with and this restores its `present`.
 *
 * What survives the swap is the point of sharing it: the objects come from the
 * snapshot, everything transient is dropped (resetUiState), and a short list of
 * fields is deliberately carried over — the zoom, what is on the clipboard, an
 * open modal, the two sidebars, and the selection as far as the restored objects
 * still hold it. The selection is not part of any entry:
 * the ids selected before the swap are simply re-selected if they exist after
 * it, so undoing a property change leaves the shape selected for the next try,
 * while undoing a creation (or redoing a deletion) loses the shape and its
 * selection with it. Neither is the camera: it pans only as far as it takes to
 * show what the swap changed (calcViewportToRevealHistoryChange), stopping at
 * the scroll wall, so a change off screen is not undone out of sight.
 * `commitVersion` is *not* bumped (restoring is not a new edit) while
 * `saveRequest` is raised (the file on disk no longer matches), a pairing that
 * is easy to get wrong in three places and impossible to get wrong in one.
 *
 * A restore never moves the person into or out of a canvas object: the entry
 * is read as the documents seen from where they are (projectSnapshotToScope),
 * wherever it was committed. The exception is an entry whose file lacks the
 * canvas they are inside of: they are put outside, the view mapped back out and
 * nothing selected, and the caller does not settle that swap.
 *
 * The objects are the entry's own, not a rebuild of them: every object the
 * swap leaves alone is the very reference the canvas already holds, so the
 * passes after it and the renders below it redo only what changed. A document
 * measured under an older text measurement generation (a web font face arrived
 * since) is measured again (remeasureDocSourceIfStale), so only the boxes the
 * fonts changed are new objects.
 *
 * @param state - The state being navigated away from
 * @param history - The stacks to end up with; its `present` is the entry
 *   restored, and the caller is what decides where the other entries went
 *   (each entry leaving `present` without its Doc cache, see dropDocCache)
 * @param registries - The canvas's registries; the mapper converts a nested
 *   document, the content resizer re-measures an entry recorded under an older
 *   generation, and the visual bounds measure what the camera reveals and the
 *   wall it stops at
 * @returns The restored state
 */
export const restoreHistorySnapshot = (
	state: CanvasControllerState,
	history: HistoryState,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const { enteredCanvas } = state;
	const restoredEntry = projectSnapshotToScope(
		history.present,
		enteredCanvas?.frameId ?? null,
		registries,
	);
	const isPutOutside = enteredCanvas !== null && restoredEntry.outer === null;
	const leftEntry = projectSnapshotToScope(
		state.history.present,
		isPutOutside ? null : (enteredCanvas?.frameId ?? null),
		registries,
	);
	const restoredSource = remeasureDocSourceIfStale(
		restoredEntry.working,
		registries,
	);
	// Ids picked inside a canvas name nothing in the document around it.
	const { selectedIds } = selectRequestedIds(
		isPutOutside ? [] : state.selection.objectIds,
		restoredSource.objects,
	);
	const leftViewport = isPutOutside
		? mapViewportOutOfFrame(state.viewport, enteredCanvas.fit)
		: state.viewport;
	const restoredEnteredCanvas =
		enteredCanvas === null || restoredEntry.outer === null
			? null
			: replaceEnteredCanvasOuter(
					enteredCanvas,
					remeasureDocSourceIfStale(restoredEntry.outer, registries),
				);

	return {
		...pickDocumentFields(restoredSource),
		...resetUiState(),
		selection: { objectIds: selectedIds, part: null },
		// Rebuilt rather than carried: the objects it wraps may have moved or gone.
		multiSelectGroup: createMultiSelectGroup(
			selectedIds,
			restoredSource.objects,
			registries,
			state.multiSelectGroup,
		),
		enteredCanvas: restoredEnteredCanvas,
		viewport: calcViewportToRevealHistoryChange(
			leftViewport,
			leftEntry.working.source.objects,
			isPutOutside ? enteredCanvas.outer.objects : state.objects,
			restoredEntry.working.source.objects,
			restoredSource.objects,
			registries,
			() =>
				readScrollWall(
					{
						scrollLimit: state.scrollLimit,
						objects: restoredSource.objects,
						view: restoredSource.view,
						enteredCanvas: restoredEnteredCanvas,
					},
					registries,
				),
		),
		// Only the host's half of the wall is carried over; the rest of the entry is
		// the measurement cache, and limitViewScroll notices the swapped documents
		// and re-measures on the next view scroll.
		scrollLimit: state.scrollLimit,
		// Not a new commit: this is a restoration, and nothing else on the way
		// advances the version either (the gesture close-out never does), so a
		// restore reached by a toolbar click is not recorded as an edit of its own.
		commitVersion: state.commitVersion,
		saveRequest: {
			version: state.saveRequest.version + 1,
			nonce: crypto.randomUUID(),
		},
		historyCoalesce: { recorded: null, pending: null }, // History navigation is a coalescing boundary
		internalClipboard: state.internalClipboard,
		activeModal: state.activeModal, // History navigation must not close an open modal
		// The chrome is not part of the document being swapped: its form, both
		// sidebars and preview stay as the user left them.
		isChromeExpanded: state.isChromeExpanded,
		previewOwner: state.previewOwner,
		// Nor is the key the user is holding.
		isPanKeyHeld: state.isPanKeyHeld,
		stencilLibraryPanel: state.stencilLibraryPanel,
		propertyPanel: state.propertyPanel,
		history,
	};
};
