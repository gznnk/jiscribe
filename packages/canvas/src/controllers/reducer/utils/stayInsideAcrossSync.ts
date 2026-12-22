import { readTextMeasurementGeneration } from "@jiscribe/doc";

import { canvasToStateReusing } from "../../../states/canvas/CanvasMapper";
import { isNestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { NestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { holdNestedDocState } from "../../history/nestedDocStateMemo";
import {
	projectSnapshotOutside,
	projectSnapshotToScope,
} from "../../history/projectSnapshotToScope";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import {
	pickDocumentFields,
	replaceDocumentFields,
} from "../../utils/documentFields";
import { replaceEnteredCanvasOuter } from "../../utils/enteredCanvas/replaceEnteredCanvasOuter";

/**
 * Keeps the person inside the canvas they are in when a new version of the
 * file is adopted: its outer document goes behind them and its nested document
 * onto the canvas, every nested object the version leaves alone keeping its
 * state. The view stays as it is in the nested document's space, a frame moved
 * under the person included.
 *
 * @param adoptedState - The new version adopted from outside, history included;
 *   returned as it is when nobody was inside a canvas, or the canvas they were
 *   in is not in the new version
 * @param previousState - The state the version arrived on
 * @param registries - The canvas's registries
 */
export const stayInsideAcrossSync = (
	adoptedState: CanvasControllerState,
	previousState: CanvasControllerState,
	registries: CanvasRegistries,
): CanvasControllerState => {
	const { enteredCanvas } = previousState;
	if (enteredCanvas === null) {
		return adoptedState;
	}
	const { frameId } = enteredCanvas;
	const frame = adoptedState.objects[frameId];
	if (!isNestedCanvasState(frame)) {
		return adoptedState;
	}
	const { present } = previousState.history;
	const { objectMapper, objectContentResizer } = registries;
	const committed = projectSnapshotToScope(present, frameId, registries);
	const committedFrame = projectSnapshotOutside(present, objectMapper).source
		.objects[frameId] as NestedCanvasState;
	const textMeasurementGeneration = readTextMeasurementGeneration();
	const { state: nestedState } = canvasToStateReusing(
		frame.doc,
		objectMapper,
		objectContentResizer,
		{
			referenceDoc: committedFrame.doc,
			committedObjects: committed.working.source.objects,
			liveObjects: previousState.objects,
			remeasure:
				committed.working.textMeasurementGeneration !==
				textMeasurementGeneration,
		},
	);
	const nestedSource = pickDocumentFields(nestedState);
	holdNestedDocState(
		frame.doc,
		{ source: nestedSource, textMeasurementGeneration },
		objectMapper,
	);
	return {
		...replaceDocumentFields(adoptedState, nestedSource),
		viewport: previousState.viewport,
		enteredCanvas: replaceEnteredCanvasOuter(
			enteredCanvas,
			pickDocumentFields(adoptedState),
		),
	};
};
