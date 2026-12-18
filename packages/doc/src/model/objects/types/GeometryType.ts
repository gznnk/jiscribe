/**
 * Defines the geometry type of an object.
 * - 'none': No geometry (e.g., group)
 * - 'rect': Uses top-left coordinate system (x, y, width, height); a doc
 *   leaving `height` out and turned or flipped vertically stores its own top
 *   edge instead (the rule is stated on getObjectBounds)
 * - 'ellipse': Uses center coordinate system (cx, cy, rx, ry)
 * - 'poly': Shape defined by a points array whose vertices may carry curve
 *   handles (Poly; polyline / polygon)
 * - 'route': Waypoints a line passes through, held as a points array of bare
 *   points (Route; connector)
 * - 'point': Doc carries a position only (x, y); the size is derived from the
 *   content, through the measurement the type declares
 *   (ObjectDocDefinition.bounds), and is stored on the state alone. The doc
 *   coordinate is where that derived box has its top-left corner drawn — the
 *   local (-w/2, -h/2) corner with the object's rotation and flips applied — so
 *   growing content leaves the anchor, and the stored coordinate, where they
 *   were.
 */
export type GeometryType =
	"none" | "rect" | "ellipse" | "poly" | "route" | "point";

/** The geometries that store a frame of their own. */
const FRAME_GEOMETRIES: ReadonlySet<string> = new Set([
	"rect",
	"ellipse",
	"point",
]);

/**
 * Whether a geometry stores a frame of its own (`"rect"`, `"ellipse"`, `"point"`):
 * the ones `features.transform` is read for. A `"poly"` or `"route"` type is
 * framed by its points and a `"none"` type by what it holds.
 *
 * @param geometry - A type's `features.geometry`; typed as a string so an
 *   unvalidated value may be asked, any string outside the three giving false
 */
export const isFrameGeometry = (geometry: string): boolean =>
	FRAME_GEOMETRIES.has(geometry);

/**
 * Smallest value a geometry's extent may take — the `minimum` the JSON schema
 * states for a width, a height, and a radius. Read at both boundaries, which
 * name those fields differently (a doc writes `width`/`height` or `rx`/`ry`, a
 * state always `width`/`height`) yet bound them alike: `validateGeometryFields` on the
 * doc side, `isValidFrameState` on the state side.
 */
export const GEOMETRY_SIZE_MIN = 0;

/**
 * Largest absolute value in px a stored coordinate or extent is held to by the
 * AI tools — a position, a size, a vertex or its handle, a connector's free end
 * or its label's offset. A capture or an export of the whole canvas has to
 * take in a shape past it, and draws the rest too small to read or not at all.
 *
 * Not checked by the parser, so a file holding a larger value still opens:
 * the tools refuse a write that brings a shape past it (`checkCanvasWrite` in
 * doc-tools) and `diagnoseDoc` warns about one already there. Not stated in
 * the JSON schema either. Both ends are inside: a value of exactly this, or its
 * negative, is held.
 */
export const GEOMETRY_MAGNITUDE_MAX = 1_000_000;

/**
 * Whether the geometry holds its coordinates as a `points` array: poly and
 * route alike.
 *
 * @param geometry - The type's `features.geometry`; only "poly" and "route"
 *   answer true. Whether the vertices may carry handles is a separate question,
 *   answered by `geometry === "poly"` alone
 */
export const isPointsGeometry = (
	geometry: GeometryType,
): geometry is "poly" | "route" => geometry === "poly" || geometry === "route";
