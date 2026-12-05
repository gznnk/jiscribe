import type { Rect } from "@jiscribe/geometry";

import type { ObjectDocBoundsCalculator } from "../../../plugin/ObjectDocBounds";
import { readNumber } from "../../../rules/geometry/readGeometryFields";

/**
 * The box a figure doc fills, read off its own fields: what it holds is placed
 * freely and may stick out, so it plays no part.
 *
 * @param doc - Any figure doc; `x` / `y` / `width` / `height` are read as finite numbers, anything else as 0
 * @returns The box in world coordinates, never null
 */
export const calcFigureDocBounds = ((
	doc: Readonly<Record<string, unknown>>,
): Rect => ({
	x: readNumber(doc.x),
	y: readNumber(doc.y),
	width: readNumber(doc.width),
	height: readNumber(doc.height),
})) satisfies ObjectDocBoundsCalculator;
