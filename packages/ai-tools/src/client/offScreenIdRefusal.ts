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
import { ENTERED_CANVAS_CLAUSE } from "./enteredCanvasNote";

/**
 * The built-in types alone: a plugin's type may hold neither children nor a
 * nested document (checkPluginObjectDefinition), so they are all a walk to the
 * nested documents needs to know.
 */
const BUILT_IN_DEFINITIONS = resolveDocDefinitions(undefined);

/**
 * The document the canvas on screen holds: the file's own, or while the user is
 * inside a canvas object, that object's.
 *
 * @param drawnDoc - The whole document handed to the canvas
 * @param enteredCanvasId - The canvas object the user is inside of
 *   (readEnteredCanvasId); null for the outer canvas
 * @returns The document itself, not a copy; null when `drawnDoc` holds no canvas
 *   object of that id, as after a write that removed the object and that the
 *   canvas has yet to take in
 */
export const findOnScreenDoc = (
	drawnDoc: CanvasDoc,
	enteredCanvasId: string | null,
): CanvasDoc | null =>
	readFileDocuments(drawnDoc, BUILT_IN_DEFINITIONS).find(
		({ holderId }) => holderId === enteredCanvasId,
	)?.doc ?? null;

/** Where an id is: the canvas object whose document holds it, or null for the outer canvas. */
type OffScreenHolder = string | null;

/** The holder of each of `ids` that sits in a document other than the one on screen. */
const findOffScreenHolders = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
	enteredCanvasId: string | null,
): Map<string, OffScreenHolder> => {
	const wantedIds = new Set(ids);
	const holderByOffScreenId = new Map<string, OffScreenHolder>();
	const visit = (
		objects: readonly ObjectDoc[],
		holderId: OffScreenHolder,
	): void => {
		for (const object of objects) {
			if (wantedIds.has(object.id)) {
				holderByOffScreenId.set(object.id, holderId);
			}
			visit(readChildren(object, BUILT_IN_DEFINITIONS), holderId);
		}
	};
	for (const { holderId, doc } of readFileDocuments(
		drawnDoc,
		BUILT_IN_DEFINITIONS,
	)) {
		if (holderId !== enteredCanvasId) {
			visit(doc.root, holderId);
		}
	}
	return holderByOffScreenId;
};

/** Why the ids are out of reach, and what to do instead. */
const describeOutOfReach = (
	holders: readonly OffScreenHolder[],
	enteredCanvasId: string | null,
): string => {
	const readInstead = "Read it with get_object / get_object_bounds";
	if (enteredCanvasId === null) {
		return `the canvas on screen is the outer one (${NESTED_CANVAS_COORDINATES_NOTE}). ${readInstead}, or name the canvas object itself`;
	}
	const leaveNote = holders.includes(null)
		? ", or for what is on the outer canvas, ask the user to leave (Escape)"
		: "";
	return `the user is inside canvas "${enteredCanvasId}", and ${ENTERED_CANVAS_CLAUSE} (${NESTED_CANVAS_COORDINATES_NOTE}). ${readInstead}${leaveNote}`;
};

/**
 * The refusal a screen tool answers with when it names an object the file holds
 * in a document other than the one on screen: the canvas may draw such an object
 * (a nested one inside its frame, the outer ones around the canvas being edited)
 * but holds none of that id, so nothing there can select, measure or frame it.
 *
 * @param ids - Every id the tool names; an id in no document at all is passed
 *   over, as the canvas may hold a shape `drawnDoc` has yet to
 * @param drawnDoc - The whole document handed to the canvas
 * @param enteredCanvasId - The canvas object the user is inside of
 *   (readEnteredCanvasId), whose document's ids then pass; null for the outer
 *   canvas
 * @returns The ok:false outcome naming each such id and where it is, and while
 *   the user is inside, that they are; null when there is none
 */
export const findOffScreenIdRefusal = (
	ids: readonly string[],
	drawnDoc: CanvasDoc,
	enteredCanvasId: string | null,
): AiCanvasOpOutcome | null => {
	if (ids.length === 0) {
		return null;
	}
	const holderByOffScreenId = findOffScreenHolders(
		ids,
		drawnDoc,
		enteredCanvasId,
	);
	if (holderByOffScreenId.size === 0) {
		return null;
	}
	const placed = [...holderByOffScreenId]
		.map(([id, holderId]) =>
			holderId === null
				? `${quoteIds([id])} on the outer canvas`
				: `${quoteIds([id])} inside canvas "${holderId}"`,
		)
		.join(", ");
	return {
		ok: false,
		text: `${placed}: ${describeOutOfReach([...holderByOffScreenId.values()], enteredCanvasId)}`,
	};
};
