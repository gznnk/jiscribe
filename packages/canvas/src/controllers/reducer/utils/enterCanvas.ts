import {
	calcNestedCanvasFit,
	readTextMeasurementGeneration,
} from "@jiscribe/doc";
import { convertFrameToRect } from "@jiscribe/geometry";

import { isNestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { readNestedDocState } from "../../history/nestedDocStateMemo";
import { projectSnapshotOutside } from "../../history/projectSnapshotToScope";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import { replaceDocumentFields } from "../../utils/documentFields";
import { calcPaddedContentBox } from "../../utils/enteredCanvas/calcPaddedContentBox";
import { canEnterCanvas } from "../../utils/enteredCanvas/canEnterCanvas";
import { mapViewportIntoFrame } from "../../utils/enteredCanvas/mapViewportThroughFit";
import { remeasureDocSourceIfStale } from "../../utils/remeasureDocSourceIfStale";
import { resetUiState } from "../../utils/uiState/resetUiState";

/**
 * Makes a canvas object's nested document the one being edited, with the view
 * mapped so that nothing moves on screen. No edit: no history entry, no
 * `commitVersion`, no save request; it ends a run of coalesced edits, so one
 * outside never merges with one inside.
 *
 * The outer document kept aside is the committed one (the present history
 * entry), so an uncommitted preview is dropped rather than carried into the
 * first entry recorded inside.
 *
 * @param state - A settled state whose edits are recorded; the result is not to
 *   be settled against it, since its objects are another document's
 * @param frameId - The canvas object to enter
 * @param registries - The canvas's registries
 * @returns `state` itself when entering is refused: canEnterCanvas says no, or
 *   the frame has a side of 0, whatever its document holds
 */
export const enterCanvas = (
	state: CanvasControllerState,
	frameId: string,
	registries: CanvasRegistries,
): CanvasControllerState => {
	if (!canEnterCanvas(state, frameId)) {
		return state;
	}
	const outer = remeasureDocSourceIfStale(
		projectSnapshotOutside(state.history.present, registries.objectMapper),
		registries,
	);
	const frame = outer.objects[frameId];
	if (!isNestedCanvasState(frame) || frame.width === 0 || frame.height === 0) {
		return state;
	}
	const nestedSource = remeasureDocSourceIfStale(
		readNestedDocState(frame.doc, registries),
		registries,
	);
	const contentBox = calcPaddedContentBox(
		nestedSource.view,
		nestedSource.objects,
		registries,
	);
	const fit = calcNestedCanvasFit(convertFrameToRect(frame), contentBox);
	return {
		...replaceDocumentFields(state, nestedSource),
		...resetUiState(),
		viewport: mapViewportIntoFrame(state.viewport, fit),
		historyCoalesce: { recorded: null, pending: null },
		enteredCanvas: {
			frameId,
			outer,
			outerTextMeasurementGeneration: readTextMeasurementGeneration(),
			fit,
			contentBox,
		},
	};
};
