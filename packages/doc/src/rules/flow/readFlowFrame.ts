import {
	FLOW_DEFAULT_GAP,
	FLOW_DEFAULT_PADDING,
} from "../../model/objects/primitives/FlowDoc";
import { readNumber } from "../geometry/readGeometryFields";

/** The fields of a flow its children are stacked by, all in world px. */
export type FlowFrame = {
	/** Left edge of the flow. */
	x: number;
	/** Top edge of the flow. */
	y: number;
	/** Width of the flow, padding included. */
	width: number;
	/** Room inside every edge. */
	padding: number;
	/** Room between two stacked children. */
	gap: number;
};

/** A field read as a finite number, or `fallback` for anything else. */
const readFiniteNumber = (value: unknown, fallback: number): number =>
	typeof value === "number" && Number.isFinite(value) ? value : fallback;

/**
 * The frame and spacing a flow is stacked by: its own `padding` and `gap` where it
 * states a finite number and the defaults where it does not.
 *
 * @param flow - Any flow doc, read as a plain record; an `x`, `y` or `width` that is not a finite number reads as 0
 */
export const readFlowFrame = (
	flow: Readonly<Record<string, unknown>>,
): FlowFrame => ({
	x: readNumber(flow.x),
	y: readNumber(flow.y),
	width: readNumber(flow.width),
	padding: readFiniteNumber(flow.padding, FLOW_DEFAULT_PADDING),
	gap: readFiniteNumber(flow.gap, FLOW_DEFAULT_GAP),
});
