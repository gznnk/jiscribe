import { ConnectorFeatures } from "../../model/objects/connector/ConnectorDoc";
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

/**
 * Whether a flow may hold an object of this type directly: a text or a figure, nothing
 * else (checkStructure). Everything else a flow shows sits in a figure.
 *
 * @param child - The object asked about; only its `type` is read
 */
export const isFlowChildType = (child: PlacedObject): boolean =>
	isFittedToFlowWidth(child) ||
	isFigureDoc(child) ||
	// PROTOTYPE (word mode): a table sits in the flow directly, at its own size.
	child.type === "table" ||
	child.type === "image";

/**
 * Whether a figure may hold an object of this type, directly or in a group: anything
 * but a connector (it stays at the top level), a flow (at the top level only) and a
 * figure (directly in a flow only). The one rule `placeInFigure` and the canvas's drop
 * into a figure both read.
 *
 * @param object - The object asked about; only its `type` is read, and an unknown type answers true
 */
export const isFigureContentType = (object: PlacedObject): boolean =>
	object.type !== ConnectorFeatures.type &&
	!isFlowDoc(object) &&
	!isFigureDoc(object);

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

/** PROTOTYPE (word mode): a child placed by its parent at its own size. */
const PLACE_DECIDED: ParentDecidedPlacement = Object.freeze({
	x: true,
	y: true,
	width: false,
	height: false,
	turn: true,
});

/**
 * What `parent` decides of `child`, the one reading the document layer's refusals and
 * the canvas's selection freedom both derive from: nothing when the parent does not
 * place what it holds ({@link isPlacedByParent}); everything for a text, fitted to the
 * flow's width ({@link isFittedToFlowWidth}); everything but the height for a figure
 * ({@link isFigureDoc}). A flow holds nothing else directly (isFlowChildType); any
 * other child is answered as one nothing decides.
 *
 * @param child - The object asked about; only its `type` is read
 * @param parent - The object directly holding it, of which only `type` is read; undefined for one at the root
 * @returns One of three shared frozen answers, never a fresh object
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
	// PROTOTYPE (word mode)
	if (child.type === "table" || child.type === "image") {
		return PLACE_DECIDED;
	}
	return NOTHING_DECIDED;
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
 * ({@link readParentDecidedPlacement}) — for a text child its `x`, `y`, `width`,
 * `textLayout` and `rotation` (the last removed, a text in a flow being unturned), and
 * for a figure child its `x`, `y` and `width` (a figure holds no turn to remove).
 * Answered without a type table.
 *
 * @param object - The object asked about; only its `type` is read
 * @param parent - The object directly holding it, of which only `type` is read; undefined for one at the root
 * @returns The field names, a fresh array; empty for an object no flow places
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
	if (decided.y) {
		fields.push("y");
	}
	if (decided.width) {
		fields.push("width");
	}
	if (isFittedToFlowWidth(object) && decided.width) {
		fields.push("textLayout");
	}
	if (isFittedToFlowWidth(object) && decided.turn) {
		fields.push("rotation");
	}
	return fields;
};
