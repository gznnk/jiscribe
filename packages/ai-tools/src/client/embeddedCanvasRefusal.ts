import {
	type CanvasDoc,
	readChildren,
	readFileDocuments,
	resolveDocDefinitions,
	type ObjectDoc,
} from "@jiscribe/doc";

import {
	type AiCanvasOpOutcome,
	EMBEDDED_CANVAS_COORDINATES_NOTE,
} from "../canvasOps";
import { quoteIds } from "../resultText";

/**
 * The built-in types alone: a plugin's type may hold neither children nor an
 * embedded document (checkPluginObjectDefinition), so they are all a walk to the
 * embedded documents needs to know.
 */
const BUILT_IN_DEFINITIONS = resolveDocDefinitions(undefined);

/** The canvas whose embedded document holds each of `ids`, for the ids so held. */
const findHoldingCanvasIds = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
): Map<string, string> => {
	const wantedIds = new Set(ids);
	const holderIdByEmbeddedId = new Map<string, string>();
	const visit = (objects: readonly ObjectDoc[], holderId: string): void => {
		for (const object of objects) {
			if (wantedIds.has(object.id)) {
				holderIdByEmbeddedId.set(object.id, holderId);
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
	return holderIdByEmbeddedId;
};

/**
 * The refusal a screen tool answers with when it names an object inside an embedded
 * canvas: the canvas on screen draws such an object inside its frame but does not
 * hold it as an object of its own, so nothing there can select, measure or frame
 * it.
 *
 * @param ids - Every id the tool names; an id not inside an embedded canvas, or in no
 *   document at all, is passed over
 * @param drawnDoc - The document drawn on screen, read for its embedded canvases
 * @returns The ok:false outcome naming each embedded id and the canvas holding it;
 *   null when none of `ids` sits inside an embedded canvas
 */
export const findEmbeddedCanvasRefusal = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
): AiCanvasOpOutcome | null => {
	if (ids.length === 0) {
		return null;
	}
	const holderIdByEmbeddedId = findHoldingCanvasIds(ids, drawnDoc);
	if (holderIdByEmbeddedId.size === 0) {
		return null;
	}
	const placed = [...holderIdByEmbeddedId]
		.map(([id, holderId]) => `${quoteIds([id])} inside canvas "${holderId}"`)
		.join(", ");
	return {
		ok: false,
		text: `${placed}: screen tools reach only the main canvas for now (${EMBEDDED_CANVAS_COORDINATES_NOTE}). Read it with get_object / get_object_bounds, or name the canvas object itself`,
	};
};
