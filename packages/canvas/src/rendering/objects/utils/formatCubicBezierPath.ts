import type { CubicBezier } from "@jiscribe/geometry";

/**
 * Formats a chain of cubic Béziers as a `<path>` `d` string: a move to the first curve's start,
 * then one `C` per curve. Each curve is taken to start where the one before it ends; only the
 * first curve's `p0` is written.
 *
 * @param curves - The curves in drawing order, in the element's own coordinates; an empty list
 *   yields an empty string (nothing to draw)
 */
export const formatCubicBezierPath = (
	curves: readonly CubicBezier[],
): string => {
	if (curves.length === 0) {
		return "";
	}
	const commands = [`M ${curves[0].p0.x},${curves[0].p0.y}`];
	for (const { control1, control2, p3 } of curves) {
		commands.push(
			`C ${control1.x},${control1.y} ${control2.x},${control2.y} ${p3.x},${p3.y}`,
		);
	}
	return commands.join(" ");
};
