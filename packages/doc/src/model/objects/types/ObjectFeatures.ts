import type { GeometryType } from "./GeometryType";
import type { ObjectType } from "./ObjectType";
import type { TextType } from "./text/TextType";

/**
 * Per-type declaration descriptor for canvas objects. Each entry decides one or
 * more of: which field groups the Doc / State types carry (CreateObjectType /
 * CreateObjectState), what a doc of the type is accepted with at runtime, or
 * how the type behaves on the canvas.
 */
export type ObjectFeatures = {
	/** The doc's `type` value; a type registered twice (built-in or plugin) is refused. */
	type: ObjectType;
	/** Which coordinate fields the doc carries (see GeometryType). */
	geometry: GeometryType;
	/** Position, rotation, and flip transformation (TransformDoc) */
	transform?: boolean;
	/** Stroke/border styling (StrokeStyleDoc) */
	stroke?: boolean;
	/** Fill/background styling (FillStyleDoc) */
	fill?: boolean;
	/** Corner radius `rx` (RadiusStyleDoc), for a type with rect geometry */
	radius?: boolean;
	/** Arrowhead ends (startArrow / endArrow) and their size (arrowScale) */
	arrow?: boolean;
	/** How the type holds its text (see {@link TextType}); left out by a type holding none */
	text?: TextType;
	/**
	 * Lets the body's `verticalAlign` be measured against the whole height rather
	 * than the declared region (TextVerticalBasis). Declared exactly when
	 * that region gives up part of the height (a cylinder's caps, a header band);
	 * needs `text` "body" or "source". Gates what is accepted at runtime, not the Doc type.
	 */
	textVerticalBasis?: boolean;
	/**
	 * Whether the vertices may carry `handleIn` / `handleOut`, bending the
	 * segments between them into cubic Béziers (PolyVertex); omitted = false.
	 * Declared only by a `geometry: "poly"` type (resolveDocDefinitions refuses it
	 * on any other) and only by a built-in one (checkPluginObjectDefinition).
	 * Decides the Doc / State type of `points`, the keys the parser keeps on a
	 * vertex, the validators, how `points` are rounded on the way to the Doc,
	 * and whether the doc ops take handles (requirePolyPoints).
	 */
	curve?: boolean;
	/** Whether a connector may end on this object; omitted = false. Read by the parser, ops and canvas alike. */
	connectable?: boolean;
	/**
	 * Whether an object of the type holds child objects, in its `children` array;
	 * omitted = false. The walks over the object tree (an id lookup, a deletion,
	 * the parser's checks) read it to decide where to descend, so an object of a
	 * type the definitions do not know is never descended into. Open to built-in
	 * types only: a plugin's type declaring it is refused when the definitions are
	 * resolved (checkPluginObjectDefinition), so a built-in type declaring it (the
	 * group) cannot be swapped out for a plugin's own definition. The type still
	 * names `children` among its `extraKeys` for a doc to be accepted with one.
	 */
	children?: boolean;
};

/** Boolean flag keys of ObjectFeatures (excludes the structural `type` / `geometry`). */
export type ObjectFeatureFlag = {
	[K in keyof ObjectFeatures]-?: ObjectFeatures[K] extends boolean | undefined
		? K
		: never;
}[keyof ObjectFeatures];
