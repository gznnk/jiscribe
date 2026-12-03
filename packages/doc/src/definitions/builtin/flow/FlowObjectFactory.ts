import { calcFlowDocBounds } from "./calcFlowDocBounds";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { FlowFeatures } from "../../../model/objects/primitives/FlowDoc";
import type { ObjectFactory } from "../../../plugin/ObjectFactory";
import { roundDocCoordinate } from "../../../rules/rounding/roundDocNumbers";

/** `width` a flow is created at when none is given, in px. */
const FLOW_CREATED_WIDTH = 720;

/**
 * The box a new flow fills: the width asked for, or {@link FLOW_CREATED_WIDTH}, and the
 * height of a flow holding nothing at the default padding.
 */
const calcCreatedBox = (
	overrides?: Record<string, unknown>,
): { width: number; height: number } => {
	const width =
		typeof overrides?.width === "number" ? overrides.width : FLOW_CREATED_WIDTH;
	return { width, height: calcFlowDocBounds({ width }).height };
};

/**
 * Factory for an empty flow. Of `overrides` only `width` is read; padding and gap are
 * left out of the doc, which then reads them as the defaults. The height written is
 * that of an empty flow at those defaults, which layoutFlows rewrites like any other.
 */
export const FlowObjectFactory: ObjectFactory = {
	createDoc: (position, overrides) => {
		const { width, height } = calcCreatedBox(overrides);
		return {
			id: crypto.randomUUID(),
			type: FlowFeatures.type,
			x: roundDocCoordinate(position.x - width / 2),
			y: roundDocCoordinate(position.y - height / 2),
			width,
			height,
			children: [],
		} as ObjectDoc;
	},

	calcDimensions: (overrides) => {
		const { width, height } = calcCreatedBox(overrides);
		return { halfWidth: width / 2, halfHeight: height / 2 };
	},
};
