import type { Ellipse, Point, PolyVertex, Rect } from "@jiscribe/geometry";
import {
	mapPolyVertex,
	normalizeAngleDeg,
	roundToDecimal,
} from "@jiscribe/geometry";

import { PRECISION } from "./precision";

/**
 * Rounding applied where a State turns into a Doc.
 *
 * This is the only place the persisted precision is fixed. Rounding earlier — in a
 * gesture handler or a command — does not survive, because the Doc's geometry is
 * *derived* from the State's: `x = cx - width / 2` re-introduces a float tail from
 * two already-rounded operands (`100.1 - 33.3333 / 2 -> 83.43334999999999`), and a
 * State written by a path that rounds nothing (group transforms, plugin controls)
 * reaches the Doc unrounded either way.
 *
 * Rounding runs in this direction only. The Doc → State mappers leave values alone,
 * so a doc round trip rounds each number once (see TextMapper). The doc-ops, which
 * write a Doc without a State, round what they write with these same functions where
 * they write it, so a canvas save of an object they wrote writes it back unchanged.
 *
 * Not everything numeric belongs here. A value the State compares by exact equality
 * has to be put on the grid where it is written, or the comparison never settles:
 * a connector's free endpoint and anchor `t` (isSameEndpoint), the label's
 * position / offset, and the vertices reconcileConnectorVertices matches against.
 * Those keep rounding at their own call site.
 */

// A whole number is already on the grid and is handed back as it is: skipping the
// multiply and divide keeps a doc-op that moves every shape by whole pixels as fast as
// one that rounds nothing (docOps.bench).

/**
 * Rounds a Doc coordinate (x / y / cx / cy) to {@link PRECISION.COORDINATE}.
 *
 * @param value - World-space coordinate; ±Infinity and NaN pass through unchanged
 */
export const roundDocCoordinate = (value: number): number =>
	Number.isInteger(value) ? value : roundToDecimal(value, PRECISION.COORDINATE);

/**
 * Rounds a Doc size (width / height / rx / ry) to {@link PRECISION.SIZE}.
 *
 * @param value - Extent in world units; negatives are kept as-is (this only rounds,
 *   it does not normalize a flipped box)
 */
export const roundDocSize = (value: number): number =>
	Number.isInteger(value) ? value : roundToDecimal(value, PRECISION.SIZE);

/**
 * Rounds a Doc rotation to {@link PRECISION.ROTATION}.
 *
 * @param value - Angle in degrees; not normalized into a range (see {@link normalizeDocRotation})
 */
export const roundDocRotation = (value: number): number =>
	roundToDecimal(value, PRECISION.ROTATION);

/**
 * Brings a Doc rotation into [0, 360) and rounds it to {@link PRECISION.ROTATION}:
 * the angle as the canvas and the doc ops store it.
 *
 * @param value - Angle in degrees, of any magnitude and sign: -90 gives 270, 370
 *   gives 10, -0.001 gives 359.999, and one that rounds up to a whole turn
 *   (359.9999, 720) gives 0
 */
export const normalizeDocRotation = (value: number): number => {
	const rounded = roundDocRotation(normalizeAngleDeg(value));
	return rounded >= 360 ? 0 : rounded;
};

/**
 * Rounds a Doc point.
 *
 * @param point - Point in world space; returns a new object, leaving the argument untouched
 */
export const roundDocPoint = (point: Point): Point => ({
	x: roundDocCoordinate(point.x),
	y: roundDocCoordinate(point.y),
});

/**
 * Rounds every point of a Doc's `points` array.
 *
 * @param points - Waypoints in world space; an empty array returns a new empty array
 */
export const roundDocPoints = (points: readonly Point[]): Point[] =>
	points.map(roundDocPoint);

/**
 * Rounds a Doc vertex of a type declaring `features.curve`: its coordinates and
 * the offsets of the handles it holds, all to {@link PRECISION.COORDINATE} and
 * by {@link roundDocCoordinate}'s rule (a whole number, `-0` included, is kept
 * as it is). A handle is kept wherever the vertex holds one, a zero offset
 * included, so a doc that wrote one reads back spelled the same.
 *
 * @param vertex - Vertex in world space, handles as offsets from it; returns a
 *   new object, leaving the argument untouched
 */
export const roundDocPolyVertex = (vertex: PolyVertex): PolyVertex =>
	mapPolyVertex(vertex, roundDocPoint, roundDocPoint);

/**
 * Rounds every vertex of the `points` of a type declaring `features.curve`
 * ({@link roundDocPolyVertex}); a type declaring none rounds with
 * {@link roundDocPoints}, which keeps `x` / `y` alone.
 *
 * @param vertices - Vertices in world space; an empty array returns a new empty array
 */
export const roundDocPolyVertices = (
	vertices: readonly PolyVertex[],
): PolyVertex[] => vertices.map(roundDocPolyVertex);

/**
 * Rounds a Doc rect, coordinates and extents by their own precision.
 *
 * @param rect - Top-left based rect straight out of `convertFrameToRect`
 */
export const roundDocRect = (rect: Rect): Rect => ({
	x: roundDocCoordinate(rect.x),
	y: roundDocCoordinate(rect.y),
	width: roundDocSize(rect.width),
	height: roundDocSize(rect.height),
});

/**
 * Rounds a Doc ellipse, center and radii by their own precision.
 *
 * @param ellipse - Center based ellipse straight out of `convertFrameToEllipse`
 */
export const roundDocEllipse = (ellipse: Ellipse): Ellipse => ({
	cx: roundDocCoordinate(ellipse.cx),
	cy: roundDocCoordinate(ellipse.cy),
	rx: roundDocSize(ellipse.rx),
	ry: roundDocSize(ellipse.ry),
});
