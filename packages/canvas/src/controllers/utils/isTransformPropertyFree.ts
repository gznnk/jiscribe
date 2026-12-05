import { isHeightDecidedByChildren } from "@jiscribe/doc/rules/flow/flowPlacement";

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
 * Whether the selection may take a stated value of `property` at all: false for
 * a property its parent decides (readSelectionFreedom) — a flow child's y, every
 * field of a text a flow stacks directly, and anything of a selection holding a flow child
 * among other objects — and for the height of a selection holding an object whose
 * children decide it, a flow (isHeightDecidedByChildren). The sidebar shows such a
 * field read-only.
 *
 * @param state - Only `selection.objectIds` and the objects they name are read
 * @param property - Which of the frame's five numbers
 */
export const isTransformPropertyFree = (
	state: Pick<CanvasControllerState, "selection" | "objects">,
	property: TransformProperty,
): boolean =>
	readSelectionFreedom(state.selection.objectIds, state.objects)[
		FREEDOM_OF_PROPERTY[property]
	] &&
	!(
		property === "height" &&
		state.selection.objectIds.some((id) => {
			const object = state.objects[id];
			return object !== undefined && isHeightDecidedByChildren(object);
		})
	);
