import {
	type CanvasDoc,
	readChildren,
	readFileDocuments,
	resolveDocDefinitions,
	type ObjectDoc,
} from "@jiscribe/doc";

import {
	type AiCanvasOpOutcome,
	NESTED_CANVAS_COORDINATES_NOTE,
} from "../canvasOps";
import { quoteIds } from "../resultText";

/**
 * The built-in types alone: a plugin's type may hold neither children nor a
 * nested document (checkPluginObjectDefinition), so they are all a walk to the
 * nested documents needs to know.
 */
const BUILT_IN_DEFINITIONS = resolveDocDefinitions(undefined);

/** The canvas whose nested document holds each of `ids`, for the ids so held. */
const findHoldingCanvasIds = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
): Map<string, string> => {
	const wantedIds = new Set(ids);
	const holderIdByNestedId = new Map<string, string>();
	const visit = (objects: readonly ObjectDoc[], holderId: string): void => {
		for (const object of objects) {
			if (wantedIds.has(object.id)) {
				holderIdByNestedId.set(object.id, holderId);
			}
			visit(readChildren(object, BUILT_IN_DEFINITIONS), holderId);
		}
	};
	for (const { holderId, doc } of readFileDocuments(
		drawnDoc,
		BUILT_IN_DEFINITIONS,
	)) {
		if (holderId !== null) {
			visit(doc.root, holderId);
		}
	}
	return holderIdByNestedId;
};

/**
 * The refusal a screen tool answers with when it names an object inside a nested
 * canvas: the canvas on screen draws such an object inside its frame but does not
 * hold it as an object of its own, so nothing there can select, measure or frame
 * it.
 *
 * @param ids - Every id the tool names; an id not inside a nested canvas, or in no
 *   document at all, is passed over
 * @param drawnDoc - The document drawn on screen, read for its nested canvases
 * @returns The ok:false outcome naming each nested id and the canvas holding it;
 *   null when none of `ids` sits inside a nested canvas
 */
export const findNestedCanvasRefusal = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
): AiCanvasOpOutcome | null => {
	if (ids.length === 0) {
		return null;
	}
	const holderIdByNestedId = findHoldingCanvasIds(ids, drawnDoc);
	if (holderIdByNestedId.size === 0) {
		return null;
	}
	const placed = [...holderIdByNestedId]
		.map(([id, holderId]) => `${quoteIds([id])} inside canvas "${holderId}"`)
		.join(", ");
	return {
		ok: false,
		text: `${placed}: screen tools reach only the outer canvas for now (${NESTED_CANVAS_COORDINATES_NOTE}). Read it with get_object / get_object_bounds, or name the canvas object itself`,
	};
};
