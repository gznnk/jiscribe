import { OUTLINE_CURVE_SEGMENTS } from "@jiscribe/canvas-sdk/doc";
import type { ObjectDocOutlineCalculator } from "@jiscribe/canvas-sdk/doc";
import { sampleEllipseArc } from "@jiscribe/geometry";
import type { Dimensions } from "@jiscribe/geometry";

import { DB_CAP_RATIO } from "./DbDoc";

/**
 * Database cylinder outline (centered): elliptical top/bottom caps sampled as a
 * polyline, joined by the straight sides. Renderer draws the equivalent arcs
 * (buildDbPaths); this is the connector-attachment polyline.
 */
export const dbOutline: ObjectDocOutlineCalculator<Dimensions> = ({
	width,
	height,
}) => {
	const halfWidth = width / 2;
	const halfHeight = height / 2;
	const capRy = height * DB_CAP_RATIO;
	const topY = -halfHeight + capRy;
	const bottomY = halfHeight - capRy;
	return [
		// top cap: upper half from left over the top to right
		...sampleEllipseArc(
			0,
			topY,
			halfWidth,
			capRy,
			180,
			360,
			OUTLINE_CURVE_SEGMENTS,
		),
		// bottom cap: lower half from right under the bottom to left
		...sampleEllipseArc(
			0,
			bottomY,
			halfWidth,
			capRy,
			0,
			180,
			OUTLINE_CURVE_SEGMENTS,
		),
	];
};
