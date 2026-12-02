import {
	calcFlowMinWidth,
	FlowFeatures,
} from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import { readFlowFrame } from "@jiscribe/doc/rules/flow/readFlowFrame";
import type { Prettify } from "@jiscribe/utility-types";

import type { ObjectState } from "../../base/ObjectState";
import type { TransformState } from "../../base/TransformState";
import type { CreateObjectState } from "../../types/CreateObjectState";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const FlowStateBrand: unique symbol;

/**
 * A column stacking its children top to bottom (FlowDoc). Its left, top and width
 * are the author's; its height, and where each child sits, are laid out
 * (flowPlacementSettleStep, and layoutFlows before a document is mapped).
 *
 * The type declares no transform, so the document never holds one; the state
 * still carries the identity transform (rotation 0, no flip) so the frame reads
 * as a `TransformedFrame` to everything that measures, outlines or resizes a box.
 * Its behavior keeps it there (flowBehavior) and its handles offer no
 * rotation.
 */
export type FlowState = Prettify<
	CreateObjectState<
		typeof FlowFeatures,
		typeof FlowStateBrand,
		TransformState & {
			/** Ids of the stacked objects, top first; also their drawing order. May be empty. */
			childIds: string[];
			/** Room inside every edge, in px, as the document states it; omitted = FLOW_DEFAULT_PADDING (readFlowFrame). */
			padding?: number;
			/** Room between two stacked children, in px, as the document states it; omitted = FLOW_DEFAULT_GAP (readFlowFrame). */
			gap?: number;
		}
	>
>;

/**
 * Whether a state is a flow's. The one place the canvas tells a flow by its type,
 * as `isFlowDoc` is in the document layer; everything that treats a flow apart
 * asks this or {@link isPlacedByParentState}.
 *
 * @param value - Any value; only `type` and a `childIds` array are read
 */
export const isFlowState = (value: unknown): value is FlowState =>
	typeof value === "object" &&
	value !== null &&
	"type" in value &&
	value.type === FlowFeatures.type &&
	"childIds" in value &&
	Array.isArray(value.childIds);

/**
 * Whether where `object` sits is its parent's to decide: true for a direct child
 * of a flow, which keeps the x it is given within the flow but never its y — a
 * text keeping neither (`isFittedToFlowWidth`). The state counterpart of the
 * document layer's `isPlacedByParent`. What a group or a polyline in a flow holds
 * is not placed by its parent: it moves with the figure it belongs to.
 *
 * @param object - The object asked about; undefined answers false
 * @param objects - The map its `parentId` is looked up in
 */
export const isPlacedByParentState = (
	object: ObjectState | undefined,
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	object?.parentId !== undefined && isFlowState(objects[object.parentId]);

/**
 * The flow `object` sits in at any depth, or undefined when none holds it. A flow
 * sits at the root alone, so this is the root ancestor when that is a flow.
 *
 * @param object - The object asked about; a flow itself answers undefined
 * @param objects - The map the `parentId` chain is walked in
 */
export const findEnclosingFlow = (
	object: ObjectState | undefined,
	objects: Readonly<Record<string, ObjectState>>,
): FlowState | undefined => {
	for (
		let parentId = object?.parentId;
		parentId !== undefined;
		parentId = objects[parentId]?.parentId
	) {
		const parent = objects[parentId];
		if (isFlowState(parent)) {
			return parent;
		}
	}
	return undefined;
};

/**
 * The `minWidth` a flow's state carries: what its padding in effect leaves room
 * for (calcFlowMinWidth), the default padding when it states none. What the
 * mapper writes and what a pasted state must hold (isValidFlowState).
 *
 * @param flow - A flow's doc or state; only `padding` is read
 */
export const readFlowMinWidth = (
	flow: Readonly<Record<string, unknown>>,
): number => calcFlowMinWidth(readFlowFrame(flow).padding);
