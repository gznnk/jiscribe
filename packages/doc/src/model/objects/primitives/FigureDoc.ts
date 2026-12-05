import type { ObjectDoc } from "../base/ObjectDoc";
import type { CreateObjectType } from "../types/CreateObjectType";
import type { ObjectFeatures } from "../types/ObjectFeatures";

/**
 * A region of a flow holding shapes placed freely inside it, in world coordinates
 * as a group's members are. It sits directly in a flow and nowhere else, and holds
 * no flow and no figure (checkStructure). The flow decides its `x`, `y` and `width`
 * (the inner left edge and the inner width, layoutFlows); its `height` is the
 * document's own. `transform: { resize: true }`: its height is resized but it is
 * never turned or flipped, and no connector ends on it (what it holds is
 * connectable). One stating no `stroke` draws no border
 * ({@link FIGURE_DOC_DEFAULTS}).
 */
export const FigureFeatures = {
	type: "figure",
	geometry: "point",
	transform: { resize: true },
	stroke: true,
	fill: true,
	connectable: false,
	children: true,
} as const satisfies ObjectFeatures;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const FigureDocBrand: unique symbol;

export type FigureDoc = CreateObjectType<
	typeof FigureFeatures,
	typeof FigureDocBrand,
	{
		/**
		 * Width in px, greater than 0. Set to the flow's inner width whenever the
		 * document is read (layoutFlows), whatever is written.
		 */
		width: number;
		/** Height in px, at least {@link FIGURE_MIN_HEIGHT}; the document's own, not derived from what it holds. */
		height: number;
		/** The shapes placed in it, in world coordinates; may be empty. */
		children: ObjectDoc[];
	}
>;

/**
 * Doc fields figure carries beyond the ones its features imply (see
 * ObjectDocDefinition.extraKeys). `children` is structure, as a flow's is
 * (FLOW_EXTRA_KEYS).
 */
export const FIGURE_EXTRA_KEYS = [
	"width",
	"height",
	"children",
] as const satisfies readonly (keyof FigureDoc)[];

/**
 * What a figure's style falls back to (ObjectDocDefinition.defaults): no border, as
 * a flow's (FLOW_DOC_DEFAULTS).
 */
export const FIGURE_DOC_DEFAULTS = {
	type: "figure",
	stroke: "transparent",
} as const satisfies Partial<FigureDoc>;

/** Lowest `height` a figure may have, in px. */
export const FIGURE_MIN_HEIGHT = 40;

/** `height` a figure is created at when none is given (FigureObjectFactory), in px. */
export const FIGURE_CREATED_HEIGHT = 240;
