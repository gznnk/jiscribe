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
	 * What may be done to the type's frame, and which transform fields it carries;
	 * read it through readTransformFeatures, never on its own. Each flag is read
	 * for a frame type (geometry `"rect"`, `"ellipse"`, `"point"`) alone: a
	 * `"poly"` or `"route"` type is resized and turned by its points and a `"none"` type (the
	 * group) by what it holds, whatever it declares.
	 *
	 * - `resize`: the frame's size may be changed — by the resize handles, a
	 *   stated width or height, `resize_objects` — and a group or selection resized
	 *   around it scales it. A frame type without it is moved, never resized: a
	 *   group resize scales where its centre sits and keeps its size
	 *   (isUnresizableFrame).
	 * - `turnAndFlip`: the doc carries `rotation` / `flipX` / `flipY`, the state
	 *   `rotation` / `scaleX` / `scaleY`, and the frame is turned and flipped by
	 *   them. A frame type without it is never turned or flipped: its state carries
	 *   none of the three, the canvas reads it as unturned, and a selection or a
	 *   group holding it at any depth is neither turned nor flipped
	 *   (isUnturnableFrame).
	 * - `aspectLock`: the doc and the state carry `lockAspectRatio`, which a resize
	 *   honours; declared without `resize`, the definition is refused when it is
	 *   resolved (checkTransformFeature).
	 * - `true` declares all three; omitted, `false` or `{}` declares none: a frame
	 *   that is moved but never resized, turned or flipped.
	 */
	transform?:
		boolean | { resize?: boolean; turnAndFlip?: boolean; aspectLock?: boolean };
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

/** Boolean flag keys of ObjectFeatures (excludes the structural `type` / `geometry`, and `transform`, which takes an object form as well). */
export type ObjectFeatureFlag = {
	[K in keyof ObjectFeatures]-?: ObjectFeatures[K] extends boolean | undefined
		? K
		: never;
}[keyof ObjectFeatures];
