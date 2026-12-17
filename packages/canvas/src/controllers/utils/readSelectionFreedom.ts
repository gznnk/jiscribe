import { readParentDecidedPlacement } from "@jiscribe/doc/rules/flow/flowPlacement";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isPlacedByParentState } from "../../states/objects/primitives/flow/FlowState";
import { isWordMode } from "../word/wordLayout";

/**
 * What the selection may be moved, resized and turned by: each true when the
 * gestures, the arrow keys and the sidebar's fields may change it.
 */
export type SelectionFreedom = {
	/** Whether it may be moved, either way: a flow decides both of its child's (x, y). */
	move: boolean;
	/**
	 * Whether it may be resized at all: some side its parent leaves it. Which sides,
	 * the sidebar reads per field (isTransformPropertyFree) and the handles from the
	 * type's declaration (a figure's bottom one alone).
	 */
	resize: boolean;
	/** Whether it may be turned. */
	rotate: boolean;
};

/** A selection nothing decides the place of. */
const FREE: SelectionFreedom = {
	move: true,
	resize: true,
	rotate: true,
};

/** A selection whose place, size and turn are its parent's, or that cannot keep them apart. */
const FIXED: SelectionFreedom = {
	move: false,
	resize: false,
	rotate: false,
};

/** The three freedoms as the bits of one number. */
const readFreedomKey = (freedom: SelectionFreedom): number =>
	(freedom.move ? 1 : 0) | (freedom.resize ? 2 : 0) | (freedom.rotate ? 4 : 0);

/** Every freedom handed out, by {@link readFreedomKey}, so each reading is one shared answer. */
const FREEDOM_BY_KEY = new Map<number, SelectionFreedom>(
	[FREE, FIXED].map((freedom) => [readFreedomKey(freedom), freedom]),
);

/** The shared answer equal to `freedom`, which becomes that answer when none is yet. */
const internFreedom = (freedom: SelectionFreedom): SelectionFreedom => {
	const key = readFreedomKey(freedom);
	const shared = FREEDOM_BY_KEY.get(key);
	if (shared !== undefined) {
		return shared;
	}
	FREEDOM_BY_KEY.set(key, freedom);
	return freedom;
};

/**
 * What the selection may be moved, resized and turned by, given the objects whose
 * place a parent decides (isPlacedByParentState):
 *
 * - None of them selected: everything.
 * - One of them alone: whatever its parent leaves it (readParentDecidedPlacement).
 * - One of them among others: nothing, the selection being moved and transformed as
 *   one while only some of it may go where the gesture takes it.
 *
 * What a figure holds is not placed by its parent and moves freely.
 *
 * @param selectedIds - The selection's top-level ids (`selection.objectIds`)
 * @param objects - The map they are looked up in
 * @returns A shared answer, one per reading, never a fresh object
 */
export const readSelectionFreedom = (
	selectedIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): SelectionFreedom => {
	// PROTOTYPE (word mode): a figure is as tall as its drawing (wordFigurePack).
	if (
		isWordMode() &&
		selectedIds.some((id) => objects[id]?.type === "figure")
	) {
		return FIXED;
	}
	const placedId = selectedIds.find((id) =>
		isPlacedByParentState(objects[id], objects),
	);
	if (placedId === undefined) {
		return FREE;
	}
	if (selectedIds.length > 1) {
		return FIXED;
	}
	const placed = objects[placedId];
	const decided = readParentDecidedPlacement(
		placed,
		placed.parentId === undefined ? undefined : objects[placed.parentId],
	);
	return internFreedom({
		move: !(decided.x || decided.y),
		resize: !(decided.width && decided.height),
		rotate: !decided.turn,
	});
};

/**
 * Whether the selection names an object whose place its parent decides
 * (isPlacedByParentState): what the commands that reorder, regroup or arrange a
 * parent's children are withheld for, a flow's order and membership being its
 * reading order.
 *
 * @param selectedIds - The selection's top-level ids (`selection.objectIds`)
 * @param objects - The map they are looked up in
 */
export const isSelectionPlacedByParent = (
	selectedIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	selectedIds.some((id) => isPlacedByParentState(objects[id], objects));
