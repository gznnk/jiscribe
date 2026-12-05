import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import {
	FIGURE_CREATED_HEIGHT,
	FigureFeatures,
} from "../../../model/objects/primitives/FigureDoc";
import {
	FLOW_CREATED_WIDTH,
	FLOW_DEFAULT_PADDING,
} from "../../../model/objects/primitives/FlowDoc";
import type { ObjectFactory } from "../../../plugin/ObjectFactory";
import { roundDocCoordinate } from "../../../rules/rounding/roundDocNumbers";

/**
 * The width a new figure is written with: a flow's inner width at the sizes a flow is
 * created at. A placeholder, the factory having no flow to read; the flow the figure
 * is put in sets the real one (layoutFlows).
 */
const CREATED_WIDTH = FLOW_CREATED_WIDTH - 2 * FLOW_DEFAULT_PADDING;

/**
 * The box a new figure fills: the placeholder width and the height asked for, or
 * {@link FIGURE_CREATED_HEIGHT}.
 */
const calcCreatedBox = (
	overrides?: Record<string, unknown>,
): { width: number; height: number } => ({
	width: CREATED_WIDTH,
	height:
		typeof overrides?.height === "number"
			? overrides.height
			: FIGURE_CREATED_HEIGHT,
});

/**
 * Factory for an empty figure. Of `overrides` only `height` is read. A figure sits in
 * a flow alone, so what this makes is to be put in one (placeInFlow), which sets its
 * place and width.
 */
export const FigureObjectFactory: ObjectFactory = {
	createDoc: (position, overrides) => {
		const { width, height } = calcCreatedBox(overrides);
		return {
			id: crypto.randomUUID(),
			type: FigureFeatures.type,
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
