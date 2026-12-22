import type { CanvasDoc } from "@jiscribe/doc";
import { readTextMeasurementGeneration } from "@jiscribe/doc";

import { canvasToState } from "../../states/canvas/CanvasMapper";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type { MeasuredDocSource } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { pickDocumentFields } from "../utils/documentFields";

/**
 * The state each nested document stands for, by the document's reference (a
 * canvas object carries its `doc` through state and history by reference). A
 * pure memo: it decides which object references come back, never what they
 * hold, and lets a document go with its last holder. Kept per object mapper,
 * which belongs to one canvas's registry bundle, so two canvases with different
 * plugin sets never answer for each other.
 */
const nestedDocStatesByMapper = new WeakMap<
	ObjectMapperRegistry,
	WeakMap<CanvasDoc, MeasuredDocSource>
>();

const readNestedDocStates = (
	mapper: ObjectMapperRegistry,
): WeakMap<CanvasDoc, MeasuredDocSource> => {
	const existingStates = nestedDocStatesByMapper.get(mapper);
	if (existingStates !== undefined) {
		return existingStates;
	}
	const nestedDocStates = new WeakMap<CanvasDoc, MeasuredDocSource>();
	nestedDocStatesByMapper.set(mapper, nestedDocStates);
	return nestedDocStates;
};

/**
 * Names the state a nested document stands for, replacing what was held: the
 * objects a history entry or a sync holds under that document, so entering the
 * canvas or undoing into it hands back those very references.
 *
 * @param doc - The nested document, as the frame object carries it
 * @param measuredState - Its committed state, never written to afterwards, with
 *   the text measurement generation it was measured under
 * @param mapper - The canvas's object mapper registry
 */
export const holdNestedDocState = (
	doc: CanvasDoc,
	measuredState: MeasuredDocSource,
	mapper: ObjectMapperRegistry,
): void => {
	readNestedDocStates(mapper).set(doc, measuredState);
};

/**
 * The state of a nested document: the one held for it, or one mapped from it
 * now and held from then on.
 *
 * @param doc - The nested document, as the frame object carries it
 * @param registries - The canvas's registries the document is mapped with
 * @returns The committed state with the generation it was measured under, which
 *   may be behind the current one: what is installed on the canvas goes through
 *   remeasureDocSourceIfStale, while a comparison by reference wants this one
 */
export const readNestedDocState = (
	doc: CanvasDoc,
	registries: Pick<ICanvasRegistries, "objectMapper" | "objectContentResizer">,
): MeasuredDocSource => {
	const nestedDocStates = readNestedDocStates(registries.objectMapper);
	const heldState = nestedDocStates.get(doc);
	if (heldState !== undefined) {
		return heldState;
	}
	const mappedState: MeasuredDocSource = {
		source: pickDocumentFields(
			canvasToState(
				doc,
				registries.objectMapper,
				registries.objectContentResizer,
			),
		),
		textMeasurementGeneration: readTextMeasurementGeneration(),
	};
	nestedDocStates.set(doc, mappedState);
	return mappedState;
};
