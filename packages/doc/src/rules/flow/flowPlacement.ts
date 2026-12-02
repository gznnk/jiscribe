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
 * Whether the position of an object held by `parent` is the parent's to decide: true
 * when the parent is a flow ({@link isFlowDoc}). Such a child keeps the x it is given
 * within the flow but never its y, and a text keeps neither
 * ({@link isFittedToFlowWidth}).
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
 * The fields of `object` a flow decides, which a reader rewrites whatever the document
 * holds (layoutFlows): a flow's own `height`; for a flow's child, the vertical place —
 * `y`, or an ellipse's `cy` — and for a text child its `x`, `width`, `textLayout` and
 * `rotation` as well (the last removed, a text in a flow being unturned). A child that
 * is moved whole — a group, a polyline or polygon, whose vertical place is spread over
 * what it holds or over its vertices — has none, its fields being moved by the flow but
 * also the author's. Answered from the fields the object holds, without a type table.
 *
 * @param object - The object asked about; only its `type` and whether it holds `children`, `points` or `cy` are read
 * @param parent - The object directly holding it, of which only `type` is read; undefined for one at the root
 * @returns The field names, a fresh array; empty for an object no flow places, a group, a polyline and a polygon
 */
export const listFlowDecidedFields = (
	object: PlacedObject,
	parent: PlacedObject | undefined,
): string[] => {
	const fields = isFlowDoc(object) ? ["height"] : [];
	if (!isPlacedByParent(parent)) {
		return fields;
	}
	if (isFittedToFlowWidth(object)) {
		return [...fields, "x", "y", "width", "textLayout", "rotation"];
	}
	if (Array.isArray(object.children) || Array.isArray(object.points)) {
		return fields;
	}
	return [...fields, "cy" in object ? "cy" : "y"];
};
