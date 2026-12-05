import {
	isHeightDecidedByChildren,
	readParentDecidedPlacement,
} from "@jiscribe/doc/rules/flow/flowPlacement";

import type { CanvasControllerState } from "../CanvasTypes";
import type { SelectionFreedom } from "./readSelectionFreedom";
import { readSelectionFreedom } from "./readSelectionFreedom";
import type { TransformProperty } from "../reducer/CanvasActions";

/** Which of {@link SelectionFreedom} a stated property needs. */
const FREEDOM_OF_PROPERTY: Record<TransformProperty, keyof SelectionFreedom> = {
	x: "moveX",
	y: "moveY",
	width: "resize",
	height: "resize",
	rotation: "rotate",
};

/**
 * Whether the selection names an object whose `width` or `height` its parent
 * decides (readParentDecidedPlacement): a text a flow stacks directly, both; a
 * figure in one, its width alone.
 */
const isSizeDecidedByParent = (
	state: Pick<CanvasControllerState, "selection" | "objects">,
	property: "width" | "height",
): boolean =>
	state.selection.objectIds.some((id) => {
		const object = state.objects[id];
		return (
			object?.parentId !== undefined &&
			readParentDecidedPlacement(object, state.objects[object.parentId])[
				property
			]
		);
	});

/**
 * Whether the selection may take a stated value of `property` at all: false for
 * a property its parent decides (readSelectionFreedom, and for `width` and `height`
 * readParentDecidedPlacement per side) — a flow child's y, every field of a text a
 * flow stacks directly, every field but the height of a figure in one, and anything
 * of a selection holding a flow child among other objects — and for the height of a
 * selection holding an object whose children decide it, a flow
 * (isHeightDecidedByChildren). The sidebar shows such a field read-only.
 *
 * @param state - Only `selection.objectIds` and the objects they name are read
 * @param property - Which of the frame's five numbers
 */
export const isTransformPropertyFree = (
	state: Pick<CanvasControllerState, "selection" | "objects">,
	property: TransformProperty,
): boolean => {
	if (
		!readSelectionFreedom(state.selection.objectIds, state.objects)[
			FREEDOM_OF_PROPERTY[property]
		]
	) {
		return false;
	}
	if (property !== "width" && property !== "height") {
		return true;
	}
	if (isSizeDecidedByParent(state, property)) {
		return false;
	}
	return !(
		property === "height" &&
		state.selection.objectIds.some((id) => {
			const object = state.objects[id];
			return object !== undefined && isHeightDecidedByChildren(object);
		})
	);
};
