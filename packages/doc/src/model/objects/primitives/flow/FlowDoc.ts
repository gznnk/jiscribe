import { calcFlowLayout } from "./calcFlowLayout";
import type { ObjectDoc } from "../../base/ObjectDoc";
import type { CreateObjectType } from "../../types/CreateObjectType";
import type { ObjectFeatures } from "../../types/ObjectFeatures";

/**
 * A column that stacks its children top to bottom in array order, a child
 * growing pushing the ones after it down. Its `x` / `y` / `width` are the
 * author's; its `height`, and where each child sits, are derived (settleFlows)
 * and written back as derived. No transform: a flow is never turned or flipped,
 * and no connector ends on it.
 */
export const FlowFeatures = {
	type: "flow",
	geometry: "rect",
	fill: true,
	children: "flow",
} as const satisfies ObjectFeatures;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const FlowDocBrand: unique symbol;

export type FlowDoc = CreateObjectType<
	typeof FlowFeatures,
	typeof FlowDocBrand,
	{
		/** Room left inside every edge, in px; omitted = {@link FLOW_DEFAULT_PADDING}. */
		padding?: number;
		/** Room between two stacked children, in px; omitted = {@link FLOW_DEFAULT_GAP}. */
		gap?: number;
		/** The stacked objects, top first; may be empty. */
		children: ObjectDoc[];
	}
>;

/**
 * Doc fields flow carries beyond the ones its features imply (see
 * ObjectDocDefinition.extraKeys). `children` is structure, as a group's is
 * (GROUP_EXTRA_KEYS), so doc-ops subtracts it from what `extraProps` may write.
 */
export const FLOW_EXTRA_KEYS = [
	"padding",
	"gap",
	"children",
] as const satisfies readonly (keyof FlowDoc)[];

/** Narrowest `width` a flow may have, in px. */
export const FLOW_MIN_WIDTH = 80;

/**
 * Narrowest room `padding` may leave between the two sides, in px: a padding
 * is accepted up to `(width - FLOW_MIN_INNER_WIDTH) / 2`.
 */
export const FLOW_MIN_INNER_WIDTH = 40;

/** `padding` a flow states none for, in px. */
export const FLOW_DEFAULT_PADDING = 24;

/** `gap` a flow states none for, in px. */
export const FLOW_DEFAULT_GAP = 16;

/** `width` a new flow is created at, in px. */
const FLOW_DEFAULT_WIDTH = 720;

/** The creation defaults: an empty column, its height the one settleFlows derives for it. */
export const FLOW_DOC_DEFAULTS: Omit<FlowDoc, "id"> = {
	type: "flow",
	x: 0,
	y: 0,
	width: FLOW_DEFAULT_WIDTH,
	height: calcFlowLayout(
		{
			x: 0,
			y: 0,
			width: FLOW_DEFAULT_WIDTH,
			padding: FLOW_DEFAULT_PADDING,
			gap: FLOW_DEFAULT_GAP,
		},
		[],
	).height,
	padding: FLOW_DEFAULT_PADDING,
	gap: FLOW_DEFAULT_GAP,
	children: [] as ObjectDoc[],
} as const as FlowDoc;

/**
 * The spacing a flow is stacked with, its own where it states a finite number
 * and the default where it does not.
 *
 * @param flow - Any flow doc, read as a plain record; a `padding` or `gap` that is not a finite number reads as the default
 */
export const readFlowSpacing = (
	flow: Readonly<Record<string, unknown>>,
): { padding: number; gap: number } => ({
	padding:
		typeof flow.padding === "number" && Number.isFinite(flow.padding)
			? flow.padding
			: FLOW_DEFAULT_PADDING,
	gap:
		typeof flow.gap === "number" && Number.isFinite(flow.gap)
			? flow.gap
			: FLOW_DEFAULT_GAP,
});
