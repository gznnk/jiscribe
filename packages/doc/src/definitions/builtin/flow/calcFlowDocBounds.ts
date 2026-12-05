import type { Rect } from "@jiscribe/geometry";

import type { ObjectDocBoundsCalculator } from "../../../plugin/ObjectDocBounds";
import { calcFlowLayout } from "../../../rules/flow/calcFlowLayout";
import { readFlowFrame } from "../../../rules/flow/readFlowFrame";

/**
 * The box a flow doc fills, read off its own fields: a bounds declaration receives
 * the flow alone and so cannot measure its children, which is why the height is the
 * one layoutFlows wrote. A flow not laid out yet, holding no `height`, measures as
 * one holding nothing.
 *
 * @param doc - Any flow doc; `x` / `y` / `width` are read as finite numbers, anything else as 0, and `height` where it is a finite number
 * @returns The box in world coordinates, never null
 */
export const calcFlowDocBounds = ((
	doc: Readonly<Record<string, unknown>>,
): Rect => {
	const frame = readFlowFrame(doc);
	return {
		x: frame.x,
		y: frame.y,
		width: frame.width,
		height:
			typeof doc.height === "number" && Number.isFinite(doc.height)
				? doc.height
				: calcFlowLayout(frame, []).height,
	};
}) satisfies ObjectDocBoundsCalculator;
