import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";

import type { ObjectState } from "../../ObjectState";
import type { ParentState } from "../../ParentState";

/**
 * The `paper` type's declaration: a parent that is not a group and draws a shape
 * of its own (a box), the shape no built-in has yet.
 */
const PAPER_FEATURES: ObjectFeatures = {
	type: "paper",
	geometry: "rect",
	children: true,
};

/**
 * A `paper` state holding `childIds`, its box centered on (`cx`, `cy`).
 *
 * @param childIds - Its children in drawing order; their `parentId` is the caller's to set
 */
export const createPaperState = (
	id: string,
	{
		cx,
		cy,
		width,
		height,
	}: { cx: number; cy: number; width: number; height: number },
	childIds: string[],
): ParentState =>
	({
		id,
		type: "paper",
		features: PAPER_FEATURES,
		cx,
		cy,
		width,
		height,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		childIds,
	}) as ObjectState as ParentState;
