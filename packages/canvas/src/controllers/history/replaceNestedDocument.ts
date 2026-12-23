import { readTextMeasurementGeneration } from "@jiscribe/doc";

import { holdNestedDocState } from "./nestedDocStateMemo";
import { canvasToDoc } from "../../states/canvas/CanvasMapper";
import type { NestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import type { DocSnapshotSource } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/**
 * The outer document with another nested document in one of its canvas objects.
 * Also names that document's state (holdNestedDocState), so entering the canvas
 * object, or undoing into it, hands back the very objects of `source`.
 *
 * @param outer - The outer document; not written to
 * @param frameId - Id of the canvas object, an object of `outer`
 * @param source - The document to put in it, measured under the current text
 *   measurement generation and never written to afterwards
 * @param registries - The canvas's registries; the mapper converts `source`
 */
export const replaceNestedDocument = (
	outer: DocSnapshotSource,
	frameId: string,
	source: DocSnapshotSource,
	{ objectMapper }: Pick<ICanvasRegistries, "objectMapper">,
): DocSnapshotSource => {
	const doc = canvasToDoc(source, objectMapper, "nested");
	holdNestedDocState(
		doc,
		{ source, textMeasurementGeneration: readTextMeasurementGeneration() },
		objectMapper,
	);
	const frame: NestedCanvasState = {
		...(outer.objects[frameId] as NestedCanvasState),
		doc,
	};
	return { ...outer, objects: { ...outer.objects, [frameId]: frame } };
};
