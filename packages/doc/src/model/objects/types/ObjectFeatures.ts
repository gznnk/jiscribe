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
	/**
	 * Whether the type's frame is turned and flipped (TransformDoc); read it
	 * through readTransformMode, never on its own.
	 *
	 * - `"free"`: the doc carries `rotation` / `flipX` / `flipY` and the frame is
	 *   turned and flipped by them. `true` is the older spelling of the same,
	 *   `@deprecated` and still accepted.
	 * - `"identity"`: the frame is never turned or flipped. The doc carries none
	 *   of the three (only `lockAspectRatio`); the state carries the transform at
	 *   rotation 0 / scale 1, and a selection holding such an object at any depth
	 *   is neither turned nor flipped. The canvas's transform mapping
	 *   (`mapTransformDocToState`) yields that state whatever a doc says; a type
	 *   whose mapper maps the transform itself must do the same — read no turn or
	 *   flip from the doc and return rotation 0 / scaleX 1 / scaleY 1 — and the
	 *   canvas refuses a state that is not.
	 * - omitted (`false` is the same): no transform at all, doc or state.
	 *
	 * A type of geometry `"rect"`, `"ellipse"` or `"point"` must declare
	 * `"free"` or `"identity"` (checkTransformFeature).
	 */
	transform?: boolean | "free" | "identity";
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

/** Boolean flag keys of ObjectFeatures (excludes the structural `type` / `geometry`, and `transform`, which takes a mode as well). */
export type ObjectFeatureFlag = {
	[K in keyof ObjectFeatures]-?: ObjectFeatures[K] extends boolean | undefined
		? K
		: never;
}[keyof ObjectFeatures];
