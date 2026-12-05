import { FigureFeatures } from "../../model/objects/primitives/FigureDoc";
import { FlowFeatures } from "../../model/objects/primitives/FlowDoc";
import { TextFeatures } from "../../model/objects/primitives/TextDoc";

/** An object as far as these questions read it: its type, and the fields it holds. */
type PlacedObject = Readonly<{ type: string } & Record<string, unknown>>;

/**
 * Whether `object` is a flow, the type that stacks what it holds (layoutFlows). The one
 * place the doc layer tells a flow by its type; a caller with a type table still checks
 * that the table registers it.
 *
 * @param object - The object asked about; only its `type` is read, so `{ type }` alone will do
 */
export const isFlowDoc = (object: PlacedObject): boolean =>
	object.type === FlowFeatures.type;

/**
 * Whether `object` is a figure, the region of a flow holding freely placed shapes. The
 * one place the doc layer tells a figure by its type; a caller with a type table still
 * checks that the table registers it.
 *
 * @param object - The object asked about; only its `type` is read, so `{ type }` alone will do
 */
export const isFigureDoc = (object: PlacedObject): boolean =>
	object.type === FigureFeatures.type;

/**
 * Whether the position of an object held by `parent` is the parent's to decide: true
 * when the parent is a flow ({@link isFlowDoc}). What the parent decides of such a
 * child is {@link readParentDecidedPlacement}'s answer.
 *
 * @param parent - The object directly holding the one asked about, not that object itself; undefined for an object at the root, whose position nothing decides
 */
export const isPlacedByParent = (parent: PlacedObject | undefined): boolean =>
	parent !== undefined && isFlowDoc(parent);

/**
 * Whether a flow fits this child to the room inside its padding: a text, which the
 * flow lays out wrapping at that width (`textLayout: "block"`), at the inner left
 * edge, unturned. Meaningful only for a child of an object {@link isPlacedByParent}
 * answers true for.
 *
 * @param child - The child asked about; only its `type` is read
 */
export const isFittedToFlowWidth = (child: PlacedObject): boolean =>
	child.type === TextFeatures.type;

/** What a parent decides of a child it holds: each true when the parent sets it, whatever the child or a write says. */
export type ParentDecidedPlacement = Readonly<{
	/** Its place across */
	x: boolean;
	/** Its place up and down */
	y: boolean;
	/** Its width (a text: its width and layout, fitted to the flow; a figure: its width) */
	width: boolean;
	/** Its height (a text's, measured at the width the flow gives it) */
	height: boolean;
	/** Its turn and flip (a decided turn is none) */
	turn: boolean;
}>;

/** A child whose parent decides nothing of it. */
const NOTHING_DECIDED: ParentDecidedPlacement = Object.freeze({
	x: false,
	y: false,
	width: false,
	height: false,
	turn: false,
});

/** A child whose vertical place its parent decides, keeping the x, size and turn it is given. */
const PLACE_DOWN_DECIDED: ParentDecidedPlacement = Object.freeze({
	x: false,
	y: true,
	width: false,
	height: false,
	turn: false,
});

/** A child its parent places, sizes and turns entirely. */
const ALL_DECIDED: ParentDecidedPlacement = Object.freeze({
	x: true,
	y: true,
	width: true,
	height: true,
	turn: true,
});

/** A child its parent places, widens and turns, keeping the height it is given. */
const ALL_BUT_HEIGHT_DECIDED: ParentDecidedPlacement = Object.freeze({
	x: true,
	y: true,
	width: true,
	height: false,
	turn: true,
});

/**
 * What `parent` decides of `child`, the one reading the document layer's refusals and
 * the canvas's selection freedom both derive from: nothing when the parent does not
 * place what it holds ({@link isPlacedByParent}); everything for a child fitted to the
 * flow's width ({@link isFittedToFlowWidth}); everything but the height for a figure
 * ({@link isFigureDoc}); otherwise its vertical place alone. A group, polyline or
 * polygon child answers `y` too, though no single field carries that place
 * ({@link listFlowDecidedFields}).
 *
 * @param child - The object asked about; only its `type` is read
 * @param parent - The object directly holding it, of which only `type` is read; undefined for one at the root
 * @returns One of four shared frozen answers, never a fresh object
 */
export const readParentDecidedPlacement = (
	child: PlacedObject,
	parent: PlacedObject | undefined,
): ParentDecidedPlacement => {
	if (!isPlacedByParent(parent)) {
		return NOTHING_DECIDED;
	}
	if (isFittedToFlowWidth(child)) {
		return ALL_DECIDED;
	}
	if (isFigureDoc(child)) {
		return ALL_BUT_HEIGHT_DECIDED;
	}
	return PLACE_DOWN_DECIDED;
};

/**
 * Whether `object`'s height is what its children stack up to rather than its own: true
 * for a flow ({@link isFlowDoc}), false for a figure, whose height is the document's.
 *
 * @param object - The object asked about; only its `type` is read
 */
export const isHeightDecidedByChildren = (object: PlacedObject): boolean =>
	isFlowDoc(object);

/**
 * The fields of `object` its parent or its children decide, which a reader rewrites
 * whatever the document holds (layoutFlows): a flow's own `height`
 * ({@link isHeightDecidedByChildren}), and the fields carrying what its parent decides
 * ({@link readParentDecidedPlacement}) — for a flow's child the vertical place, `y` or
 * an ellipse's `cy`, for a text child its `x`, `width`, `textLayout` and `rotation` as
 * well (the last removed, a text in a flow being unturned), and for a figure child its
 * `x`, `y` and `width` (a figure holds no turn to remove). A child that is moved whole
 * — a group, a polyline or polygon, whose vertical place is spread over what it holds
 * or over its vertices — names no vertical field, its fields being moved by the flow
 * but also the author's. A figure names its `y` though it holds children: its own `y`
 * is where it is, what it holds being placed inside it. Answered from the fields the
 * object holds, without a type table.
 *
 * @param object - The object asked about; only its `type` and whether it holds `children`, `points` or `cy` are read
 * @param parent - The object directly holding it, of which only `type` is read; undefined for one at the root
 * @returns The field names, a fresh array; empty for an object no flow places, a group, a polyline and a polygon
 */
export const listFlowDecidedFields = (
	object: PlacedObject,
	parent: PlacedObject | undefined,
): string[] => {
	const fields = isHeightDecidedByChildren(object) ? ["height"] : [];
	const decided = readParentDecidedPlacement(object, parent);
	if (decided.x) {
		fields.push("x");
	}
	if (
		decided.y &&
		(isFigureDoc(object) ||
			(!Array.isArray(object.children) && !Array.isArray(object.points)))
	) {
		fields.push("cy" in object ? "cy" : "y");
	}
	if (decided.width) {
		fields.push("width");
		if (isFittedToFlowWidth(object)) {
			fields.push("textLayout");
		}
	}
	if (decided.turn && !isFigureDoc(object)) {
		fields.push("rotation");
	}
	return fields;
};
