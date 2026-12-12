import {
	calcCubicBezierPointAtArcLength,
	calcCubicBezierPointAtArcLengthFromEnd,
	calcVectorAngleRad,
	type CubicBezier,
	type Point,
} from "@jiscribe/geometry";

import { CURVED_CONNECTOR_SPAN_SUBDIVISIONS } from "./calcCurvedConnectorSpans";
import { calcArrowHeadRadians } from "../arrow/arrowHeadAim";
import { COINCIDENT_EPSILON } from "../arrow/coincidentEpsilon";

/**
 * The length of a span's control polygon (p0 → control1 → control2 → p3),
 * which its curve is never longer than.
 */
const calcControlPolygonLength = (span: CubicBezier): number =>
	Math.hypot(span.control1.x - span.p0.x, span.control1.y - span.p0.y) +
	Math.hypot(
		span.control2.x - span.control1.x,
		span.control2.y - span.control1.y,
	) +
	Math.hypot(span.p3.x - span.control2.x, span.p3.y - span.control2.y);

/**
 * The span a head at one end of the curve lies along: the first from that end
 * whose control polygon runs longer than the drawing tells apart. The spans
 * passed over are no longer than that themselves, and are the ones
 * `resolveArrowHeadPath` collapsed onto the end.
 */
const findEndSpan = (
	spans: readonly CubicBezier[],
	fromEnd: boolean,
): CubicBezier | null => {
	for (let offset = 0; offset < spans.length; offset++) {
		const span = spans[fromEnd ? spans.length - 1 - offset : offset];
		if (calcControlPolygonLength(span) > COINCIDENT_EPSILON) {
			return span;
		}
	}
	return null;
};

/**
 * The angle a head drawn at `tip` faces when aimed from the point `headLength`
 * back along its end span; null where no such point stands apart from the tip.
 */
const calcHeadRadiansAlongSpan = (
	tip: Point,
	spans: readonly CubicBezier[],
	headLength: number,
	fromEnd: boolean,
): number | null => {
	if (!(headLength > 0)) {
		return null;
	}
	const span = findEndSpan(spans, fromEnd);
	if (span === null) {
		return null;
	}
	const aimPoint = fromEnd
		? calcCubicBezierPointAtArcLengthFromEnd(
				span,
				headLength,
				CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
			)
		: calcCubicBezierPointAtArcLength(
				span,
				headLength,
				CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
			);
	return Math.hypot(aimPoint.x - tip.x, aimPoint.y - tip.y) > COINCIDENT_EPSILON
		? calcVectorAngleRad(tip.x, tip.y, aimPoint.x, aimPoint.y)
		: null;
};

/**
 * The angles the two arrowheads of a curved connector are drawn at: each faces
 * from the point its own length back along the curve to its tip, so the head
 * runs along the stretch of curve it covers, where the line is cut short under
 * it, rather than along the tangent at the tip alone. The counterpart of
 * calcArrowHeadRadians with `headLengths` for a line drawn through
 * calcCurvedConnectorSpans.
 *
 * The length is taken on one span only, the first from that end whose control
 * polygon is longer than 0.5px, and measured over
 * CURVED_CONNECTOR_SPAN_SUBDIVISIONS steps, as the line's cut is; a head longer
 * than that span aims from the span's other vertex. An end falls back to
 * calcArrowHeadRadians(path), the direction of the flattened curve's end
 * segment, where its head length is 0 or less (or `NaN`), where no span's
 * control polygon is longer than 0.5px (`spans` empty included), or where the
 * point found lies within 0.5px of the tip.
 *
 * @param path - A non-null return of resolveArrowHeadPath for the curve flattened (flattenCurvedConnectorSpans), in world coordinates; its first and last points are the tips the heads are drawn at. Fewer than two points throws
 * @param spans - What calcCurvedConnectorSpans returned for the same line, source end first
 * @param headLengths - How far back from each tip its head is drawn, in world units (calcArrowHeadLength)
 * @returns Radians in [-π, π] (atan2), 0 pointing along +x and π/2 along +y (y down), as calcArrowHeadRadians gives them: `startRadians` for the head at `path[0]`, `endRadians` for the one at the last point
 */
export const calcCurvedConnectorArrowHeadRadians = (
	path: readonly Point[],
	spans: readonly CubicBezier[],
	headLengths: { start: number; end: number },
): { startRadians: number; endRadians: number } => {
	const tangentRadians = calcArrowHeadRadians(path);
	return {
		startRadians:
			calcHeadRadiansAlongSpan(path[0], spans, headLengths.start, false) ??
			tangentRadians.startRadians,
		endRadians:
			calcHeadRadiansAlongSpan(
				path[path.length - 1],
				spans,
				headLengths.end,
				true,
			) ?? tangentRadians.endRadians,
	};
};
