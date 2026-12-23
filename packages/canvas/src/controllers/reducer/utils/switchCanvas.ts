import { installNestedDocument } from "./installNestedDocument";
import type { NestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type {
	CanvasControllerState,
	CanvasScopeChange,
} from "../../CanvasTypes";
import { readNestedDocState } from "../../history/nestedDocStateMemo";
import { projectSnapshotOutside } from "../../history/projectSnapshotToScope";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { clampViewportZoom } from "../../utils/camera/clampViewportZoom";
import { readZoomRange } from "../../utils/camera/readZoomRange";
import {
	mapViewportIntoFrame,
	mapViewportOutOfFrameUnclamped,
} from "../../utils/enteredCanvas/mapViewportThroughFit";
import { remeasureDocSourceIfStale } from "../../utils/remeasureDocSourceIfStale";

/**
 * Takes the person from inside one canvas object into another, whose document
 * becomes the one being edited (installNestedDocument). Both it and the outer
 * document stay where they were on screen, except that a zoom outside the range
 * inside it (readZoomRange) is brought to its nearer end about the centre of
 * the view.
 *
 * The outer document is read from the present history entry, as entering and
 * leaving read it, so the canvas object left behind holds what was committed in
 * it.
 *
 * @param state - A settled state whose edits are recorded; the result is not to
 *   be settled against it, since its objects are another document's
 * @param change - Which canvas object, at which fit (`scale` above 0), and what
 *   is selected there
 * @param registries - The canvas's registries
 * @returns `state` itself when nobody is inside a canvas
 */
export const switchCanvas = (
	state: CanvasControllerState,
	change: Extract<CanvasScopeChange, { kind: "switch" }>,
	registries: CanvasRegistries,
): CanvasControllerState => {
	const { enteredCanvas } = state;
	if (enteredCanvas === null) {
		return state;
	}
	const { frameId, fit, contentBox, selectedIds } = change;
	const outer = remeasureDocSourceIfStale(
		projectSnapshotOutside(state.history.present, registries.objectMapper),
		registries,
	);
	const frame = outer.objects[frameId] as NestedCanvasState;
	const source = remeasureDocSourceIfStale(
		readNestedDocState(frame.doc, registries),
		registries,
	);
	// Unclamped in between: only the range inside the canvas gone into counts.
	const outerViewport = mapViewportOutOfFrameUnclamped(
		state.viewport,
		enteredCanvas.fit,
	);
	const switchedState = installNestedDocument(
		state,
		source,
		{ frameId, outer, fit, contentBox },
		mapViewportIntoFrame(outerViewport, fit),
	);
	return {
		...switchedState,
		selection: { objectIds: selectedIds, part: null },
		multiSelectGroup: createMultiSelectGroup(
			selectedIds,
			source.objects,
			registries,
		),
		viewport: clampViewportZoom(
			switchedState.viewport,
			readZoomRange(switchedState),
		),
	};
};
