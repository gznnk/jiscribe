import type { Point } from "@jiscribe/geometry";

/**
 * Formats a polyline as a `<path>` `d` string with every inner vertex rounded: the line stops `c`
 * short of the vertex on both sides and a quadratic Bézier with the vertex as its control point
 * joins the two, where `c = min(radius, incoming length / 2, outgoing length / 2)`. The curve stays
 * inside the polyline's convex hull, and the ends are left where they are.
 *
 * @param points - Vertices in the element's own coordinates. An empty list yields an empty string
 *   (nothing to draw), one point a bare move, two points a single straight line. A vertex next to a
 *   zero-length segment (a repeated point) is left sharp rather than divided by zero
 * @param radius - How far before and after each vertex the rounding starts, in the same units as
 *   `points`; 0 or less draws the polyline unrounded
 */
export const formatRoundedPolylinePath = (
	points: readonly Point[],
	radius: number,
): string => {
	if (points.length === 0) {
		return "";
	}
	const commands = [`M ${points[0].x},${points[0].y}`];
	for (let index = 1; index < points.length - 1; index++) {
		const prevPoint = points[index - 1];
		const vertex = points[index];
		const nextPoint = points[index + 1];
		const incomingLength = Math.hypot(
			vertex.x - prevPoint.x,
			vertex.y - prevPoint.y,
		);
		const outgoingLength = Math.hypot(
			nextPoint.x - vertex.x,
			nextPoint.y - vertex.y,
		);
		const cornerDistance = Math.min(
			radius,
			incomingLength / 2,
			outgoingLength / 2,
		);
		if (cornerDistance <= 0) {
			commands.push(`L ${vertex.x},${vertex.y}`);
			continue;
		}
		const incomingRatio = cornerDistance / incomingLength;
		const outgoingRatio = cornerDistance / outgoingLength;
		const cornerStartX = vertex.x + (prevPoint.x - vertex.x) * incomingRatio;
		const cornerStartY = vertex.y + (prevPoint.y - vertex.y) * incomingRatio;
		const cornerEndX = vertex.x + (nextPoint.x - vertex.x) * outgoingRatio;
		const cornerEndY = vertex.y + (nextPoint.y - vertex.y) * outgoingRatio;
		commands.push(
			`L ${cornerStartX},${cornerStartY}`,
			`Q ${vertex.x},${vertex.y} ${cornerEndX},${cornerEndY}`,
		);
	}
	if (points.length > 1) {
		const lastPoint = points[points.length - 1];
		commands.push(`L ${lastPoint.x},${lastPoint.y}`);
	}
	return commands.join(" ");
};
