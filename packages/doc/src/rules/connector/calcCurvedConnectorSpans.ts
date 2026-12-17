import {
	sampleCubicBezier,
	type CubicBezier,
	type Point,
} from "@jiscribe/geometry";

/**
 * The farthest a curved connector's control point sits from the end it pulls on, in world units:
 * the line leaves an end along its outward direction by half the first span's length, but never
 * by more than this.
 */
export const CURVED_CONNECTOR_MAX_CONTROL_DISTANCE = 150;

/**
 * How many equal steps of `t` each span of a curved connector is flattened into
 * (flattenCurvedConnectorSpans), for whatever reads the line as a polyline: the hit test, the
 * label, the bounds and where the arrowheads are drawn. Also the steps a span's length is
 * measured over where the line is cut short under a head and where the head is aimed from
 * (calcCurvedConnectorArrowHeadRadians).
 */
export const CURVED_CONNECTOR_SPAN_SUBDIVISIONS = 16;

const normalizeVector = (x: number, y: number): Point | null => {
	const length = Math.hypot(x, y);
	return length > 0 && Number.isFinite(length)
		? { x: x / length, y: y / length }
		: null;
};

/**
 * The unit direction a curve leaves an end in: the end's own outward vector when it has one,
 * otherwise straight toward its neighbour; the zero vector when neither gives a direction.
 */
const resolveEndUnitDirection = (
	end: Point,
	neighbour: Point,
	outward: Point | null,
): Point =>
	(outward && normalizeVector(outward.x, outward.y)) ??
	normalizeVector(neighbour.x - end.x, neighbour.y - end.y) ?? {
		x: 0,
		y: 0,
	};

/**
 * The cubic Béziers a curved connector is drawn with, one per pair of adjacent points: the curve
 * passes through every point, its tangent at an inner point running parallel to the line between
 * that point's neighbours (uniform Catmull-Rom), and it leaves / enters each end along the end's
 * direction by `min(span length / 2, CURVED_CONNECTOR_MAX_CONTROL_DISTANCE)`.
 *
 * @param vertices - The points the curve passes through in world coordinates, source end first and
 *   target end last (at least two); two adjacent points at the same coordinates give a span
 *   collapsed onto that point
 * @param sourceOutward - The direction the curve leaves the source in, of any non-zero length
 *   (calcEndpointOutwardVector); null heads straight for the next point instead
 * @param targetOutward - The direction pointing out of the target, i.e. opposite to the way the
 *   curve arrives; null arrives straight from the previous point instead
 * @returns `vertices.length - 1` spans, span `i` running from `vertices[i]` to `vertices[i + 1]`
 */
export const calcCurvedConnectorSpans = (
	vertices: readonly Point[],
	sourceOutward: Point | null,
	targetOutward: Point | null,
): CubicBezier[] => {
	const lastIndex = vertices.length - 1;
	// The control point offset from each point along the curve's tangent there, i.e. T / 3 of the
	// Hermite form; the target's is stored pointing out of the target.
	const controlOffsets = vertices.map((vertex, index): Point => {
		if (index === 0 || index === lastIndex) {
			const neighbour = vertices[index === 0 ? 1 : lastIndex - 1];
			const direction = resolveEndUnitDirection(
				vertex,
				neighbour,
				index === 0 ? sourceOutward : targetOutward,
			);
			const distance = Math.min(
				Math.hypot(neighbour.x - vertex.x, neighbour.y - vertex.y) / 2,
				CURVED_CONNECTOR_MAX_CONTROL_DISTANCE,
			);
			return { x: direction.x * distance, y: direction.y * distance };
		}
		const previous = vertices[index - 1];
		const next = vertices[index + 1];
		return { x: (next.x - previous.x) / 6, y: (next.y - previous.y) / 6 };
	});
	const spans: CubicBezier[] = [];
	for (let index = 0; index < lastIndex; index++) {
		const start = vertices[index];
		const end = vertices[index + 1];
		if (start.x === end.x && start.y === end.y) {
			spans.push({ p0: start, control1: start, control2: start, p3: end });
			continue;
		}
		const startOffset = controlOffsets[index];
		const endOffset = controlOffsets[index + 1];
		// Inner offsets point along the travel; the target's points back out of it.
		const endSign = index + 1 === lastIndex ? 1 : -1;
		spans.push({
			p0: start,
			control1: { x: start.x + startOffset.x, y: start.y + startOffset.y },
			control2: {
				x: end.x + endSign * endOffset.x,
				y: end.y + endSign * endOffset.y,
			},
			p3: end,
		});
	}
	return spans;
};

/**
 * Each span as a polyline of {@link CURVED_CONNECTOR_SPAN_SUBDIVISIONS} equal steps of `t`.
 *
 * @param spans - What {@link calcCurvedConnectorSpans} returned
 * @returns One point list per span, in the same order; each has `SUBDIVISIONS + 1` points, starting
 *   at the span's `p0` and ending at its `p3` exactly, so adjacent lists share their seam point
 */
export const flattenCurvedConnectorSpans = (
	spans: readonly CubicBezier[],
): Point[][] =>
	spans.map((span) => {
		const points = sampleCubicBezier(
			span.p0,
			span.control1,
			span.control2,
			span.p3,
			CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
		);
		points[0] = span.p0;
		points[points.length - 1] = span.p3;
		return points;
	});
