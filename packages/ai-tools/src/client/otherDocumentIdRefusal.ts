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
import { GO_BACK_CLAUSE, OPEN_CANVAS_CLAUSE } from "./openCanvasNote";

/**
 * The built-in types alone: a plugin's type may hold neither children nor an
 * embedded document (checkPluginObjectDefinition), so they are all a walk to the
 * embedded documents needs to know.
 */
const BUILT_IN_DEFINITIONS = resolveDocDefinitions(undefined);

/**
 * The document the canvas on screen holds: the main one, or while the user has a
 * canvas object open, that object's.
 *
 * @param drawnDoc - The whole document handed to the canvas
 * @param openCanvasId - The canvas object the user has open
 *   (readOpenCanvasId); null for the main canvas
 * @returns The document itself, not a copy; null when `drawnDoc` holds no canvas
 *   object of that id, as after a write that removed the object and that the
 *   canvas has yet to take in
 */
export const findOnScreenDoc = (
	drawnDoc: CanvasDoc,
	openCanvasId: string | null,
): CanvasDoc | null =>
	readFileDocuments(drawnDoc, BUILT_IN_DEFINITIONS).find(
		({ holderId }) => holderId === openCanvasId,
	)?.doc ?? null;

/** Where an id is: the canvas object whose document holds it, or null for the main canvas. */
type OtherDocumentHolder = string | null;

/** The holder of each of `ids` that sits in a document other than the one on screen. */
const findOtherDocumentHolders = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
	openCanvasId: string | null,
): Map<string, OtherDocumentHolder> => {
	const wantedIds = new Set(ids);
	const holderByOtherDocumentId = new Map<string, OtherDocumentHolder>();
	const visit = (
		objects: readonly ObjectDoc[],
		holderId: OtherDocumentHolder,
	): void => {
		for (const object of objects) {
			if (wantedIds.has(object.id)) {
				holderByOtherDocumentId.set(object.id, holderId);
			}
			visit(readChildren(object, BUILT_IN_DEFINITIONS), holderId);
		}
	};
	for (const { holderId, doc } of readFileDocuments(
		drawnDoc,
		BUILT_IN_DEFINITIONS,
	)) {
		if (holderId !== openCanvasId) {
			visit(doc.root, holderId);
		}
	}
	return holderByOtherDocumentId;
};

/** The documents going back from the open canvas object puts on screen, the main one last. */
const findHoldersAround = (
	drawnDoc: CanvasDoc,
	openCanvasId: string,
): OtherDocumentHolder[] => {
	const holdersAround: OtherDocumentHolder[] = [];
	let innerCanvasId: OtherDocumentHolder = openCanvasId;
	while (innerCanvasId !== null) {
		// null as well for an open object the file holds no more.
		const holderId: OtherDocumentHolder =
			findOtherDocumentHolders([innerCanvasId], drawnDoc, innerCanvasId).get(
				innerCanvasId,
			) ?? null;
		holdersAround.push(holderId);
		innerCanvasId = holderId;
	}
	return holdersAround;
};

const describeHolder = (holderId: OtherDocumentHolder): string =>
	holderId === null ? "on the main canvas" : `inside canvas "${holderId}"`;

/** Why the ids are out of reach, and what to do instead. */
const describeOutOfReach = (
	holders: readonly OtherDocumentHolder[],
	drawnDoc: CanvasDoc,
	openCanvasId: string | null,
): string => {
	const readInstead = "Read it with get_object / get_object_bounds";
	if (openCanvasId === null) {
		return `the canvas on screen is the main one (${EMBEDDED_CANVAS_COORDINATES_NOTE}). ${readInstead}, or name the canvas object itself`;
	}
	const holdersToGoBackTo = findHoldersAround(drawnDoc, openCanvasId).filter(
		(holderId) => holders.includes(holderId),
	);
	const backNote =
		holdersToGoBackTo.length > 0
			? `, or for what is ${holdersToGoBackTo.map(describeHolder).join(" or ")}, ask the user to ${GO_BACK_CLAUSE}`
			: "";
	return `the user has canvas "${openCanvasId}" open, and ${OPEN_CANVAS_CLAUSE} (${EMBEDDED_CANVAS_COORDINATES_NOTE}). ${readInstead}${backNote}`;
};

/**
 * The refusal a screen tool answers with when it names an object the file holds
 * in a document other than the one on screen: the canvas may draw such an object
 * (an embedded one inside its frame) but holds none of that id, so nothing there can select, measure or frame it.
 *
 * @param ids - Every id the tool names; an id in no document at all is passed
 *   over, as the canvas may hold a shape `drawnDoc` has yet to
 * @param drawnDoc - The whole document handed to the canvas
 * @param openCanvasId - The canvas object the user has open
 *   (readOpenCanvasId), whose document's ids then pass; null for the main
 *   canvas
 * @returns The ok:false outcome naming each such id and where it is, and while
 *   a canvas object is open, that it is; null when there is none
 */
export const findOtherDocumentIdRefusal = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
	openCanvasId: string | null,
): AiCanvasOpOutcome | null => {
	if (ids.length === 0) {
		return null;
	}
	const holderByOtherDocumentId = findOtherDocumentHolders(
		ids,
		drawnDoc,
		openCanvasId,
	);
	if (holderByOtherDocumentId.size === 0) {
		return null;
	}
	const placed = [...holderByOtherDocumentId]
		.map(([id, holderId]) => `${quoteIds([id])} ${describeHolder(holderId)}`)
		.join(", ");
	return {
		ok: false,
		text: `${placed}: ${describeOutOfReach([...holderByOtherDocumentId.values()], drawnDoc, openCanvasId)}`,
	};
};
