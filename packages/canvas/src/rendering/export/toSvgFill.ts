/** The attributes an SVG shape is filled with. */
type SvgFill = {
	fill: string;
	/** From 0 to 1; left out when `fill` says it itself. */
	fillOpacity?: number;
};

/** A number of a `color()` function held to 0–1; `none`, and anything else that is no number, is 0. */
const readUnitNumber = (raw: string): number => {
	const parsed = Number.parseFloat(raw);
	return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 0;
};

/**
 * The fill attributes drawing a computed CSS color. Chrome computes a `color-mix()`
 * to `color(srgb 1 0.5 0 / 0.1)`, a form not every SVG renderer can be counted on to
 * read; it is written as `rgb()` and an opacity instead.
 *
 * @param color - As `getComputedStyle` gives it; every form but `color(srgb …)` is
 *   passed on as it is
 */
export const toSvgFill = (color: string): SvgFill => {
	const match = /^color\(srgb ([^/]+)(?:\/(.+))?\)$/i.exec(color.trim());
	if (match === null) {
		return { fill: color };
	}
	const [, channels, alpha] = match;
	const [red, green, blue] = channels
		.trim()
		.split(/\s+/)
		.map((channel) => Math.round(readUnitNumber(channel) * 255));
	return {
		fill: `rgb(${red}, ${green}, ${blue})`,
		...(alpha !== undefined && { fillOpacity: readUnitNumber(alpha) }),
	};
};
