import type { FlowFeatures } from "@jiscribe/doc/model/objects/primitives/flow/FlowDoc";
import type { Prettify } from "@jiscribe/utility-types";

import { readStateChildrenKind } from "../../../utils/readStateChildrenKind";
import type { TransformState } from "../../base/TransformState";
import type { CreateObjectState } from "../../types/CreateObjectState";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const FlowStateBrand: unique symbol;

/**
 * A column stacking its children top to bottom (FlowDoc). Its frame's left, top
 * and width are the author's; its height, and where each child sits, are derived
 * (reconcileFlowLayouts, and CanvasMapper on load).
 *
 * The type declares no transform, so the document never holds one; the state
 * still carries the identity transform (rotation 0, no flip) so the frame reads
 * as a `TransformedFrame` to everything that measures, draws a selection frame
 * around or resizes a box. Nothing writes another value into it: the rotation
 * handle and the sidebar's rotation field are withheld from a flow.
 */
export type FlowState = Prettify<
	CreateObjectState<
		typeof FlowFeatures,
		typeof FlowStateBrand,
		TransformState & {
			/** Ids of the stacked objects, top first; also their drawing order. */
			childIds: string[];
			/** Room inside every edge, in px, as the document states it; omitted = FLOW_DEFAULT_PADDING (readFlowSpacing). */
			padding?: number;
			/** Room between two stacked children, in px, as the document states it; omitted = FLOW_DEFAULT_GAP (readFlowSpacing). */
			gap?: number;
		}
	>
>;

/**
 * Whether a value is a flow's state: its features declare stacked children
 * (`features.children: "flow"`) and it has a `childIds` array.
 *
 * @param value - Any value; one carrying no features is not a flow
 */
export const isFlowState = (value: unknown): value is FlowState =>
	readStateChildrenKind(value) === "flow" &&
	typeof value === "object" &&
	value !== null &&
	"childIds" in value &&
	Array.isArray(value.childIds);
