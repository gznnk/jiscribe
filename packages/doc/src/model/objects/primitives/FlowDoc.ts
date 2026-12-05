import type { ObjectDoc } from "../base/ObjectDoc";
import type { CreateObjectType } from "../types/CreateObjectType";
import type { ObjectFeatures } from "../types/ObjectFeatures";

/**
 * A column that stacks its children top to bottom in array order, a child growing
 * pushing the ones after it down. `x` / `y` are its top-left corner and `width` is
 * the author's; its `height`, and where each child sits, are the reader's to work
 * out (layoutFlows), so a document may hold any value for them. `transform:
 * { resize: true }`: a flow is resized (its width; the height is laid out again)
 * but never turned or flipped, and no connector ends on it. Its border is drawn on
 * the box edge and pushes no child in; one stating no `stroke` draws none
 * ({@link FLOW_DOC_DEFAULTS}).
 */
export const FlowFeatures = {
	type: "flow",
	geometry: "point",
	transform: { resize: true },
	stroke: true,
	fill: true,
	connectable: false,
	children: true,
} as const satisfies ObjectFeatures;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const FlowDocBrand: unique symbol;

export type FlowDoc = CreateObjectType<
	typeof FlowFeatures,
	typeof FlowDocBrand,
	{
		/** Width in px, padding included; at least {@link FLOW_MIN_WIDTH}. */
		width: number;
		/**
		 * Height in px, padding included. Worked out from the children whenever the
		 * document is read (layoutFlows), whatever is written; omitted reads as the
		 * height of a flow holding nothing until it is worked out.
		 */
		height?: number;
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
	"width",
	"height",
	"padding",
	"gap",
	"children",
] as const satisfies readonly (keyof FlowDoc)[];

/** `width` a flow is created at when none is given (FlowObjectFactory), in px. */
export const FLOW_CREATED_WIDTH = 720;

/**
 * What a flow's style falls back to (ObjectDocDefinition.defaults): no border, so a
 * flow stating no `stroke` draws none rather than the shared `"auto"` ink. Not a
 * creation template: FlowObjectFactory writes no style, and a flow it creates falls
 * back to these.
 */
export const FLOW_DOC_DEFAULTS = {
	type: "flow",
	stroke: "transparent",
} as const satisfies Partial<FlowDoc>;

/** Narrowest `width` a flow may have, in px. */
export const FLOW_MIN_WIDTH = 80;

/**
 * Narrowest room `padding` may leave between the two sides, in px
 * ({@link calcFlowMinWidth}).
 */
export const FLOW_MIN_INNER_WIDTH = 40;

/**
 * Narrowest `width` a flow of this padding may have: the one that leaves
 * {@link FLOW_MIN_INNER_WIDTH} between the two sides, or {@link FLOW_MIN_WIDTH},
 * whichever is wider. The one statement of how width and padding bound each other.
 *
 * @param padding - The padding in px, 0 or more; pass the stated one to judge a document's width, or the one in effect (FLOW_DEFAULT_PADDING when none is stated) to size a flow
 * @returns At least FLOW_MIN_WIDTH; `2 * padding + FLOW_MIN_INNER_WIDTH` past `(FLOW_MIN_WIDTH - FLOW_MIN_INNER_WIDTH) / 2`
 */
export const calcFlowMinWidth = (padding: number): number =>
	Math.max(FLOW_MIN_WIDTH, 2 * padding + FLOW_MIN_INNER_WIDTH);

/** `padding` a flow states none for, in px. */
export const FLOW_DEFAULT_PADDING = 24;

/** `gap` a flow states none for, in px. */
export const FLOW_DEFAULT_GAP = 16;

/** Height of the content area of a flow stacking nothing, in px. */
export const FLOW_EMPTY_CONTENT_HEIGHT = 40;
