import styled from "@emotion/styled";

import { LINE_HIT_STROKE_WIDTH } from "../../utils/hitStrokeWidth";
import type { StrokePaintProps } from "../../utils/shapePaint";
import { strokePaint } from "../../utils/shapePaint";

export const PolylineElement = styled.polyline<StrokePaintProps>`
	${strokePaint}
	pointer-events: none;
	cursor: grab;
	fill: none;

	&:focus {
		outline: none;
	}
`;

export const PolylineHitArea = styled.polyline`
	pointer-events: stroke;
	cursor: grab;
	fill: none;
	stroke: transparent;
	stroke-width: ${LINE_HIT_STROKE_WIDTH};
	stroke-linecap: round;
	stroke-linejoin: round;
`;

/** PolylineElement's paint on a `<path>`, for a polyline whose segments curve. */
export const PolylinePathElement = styled.path<StrokePaintProps>`
	${strokePaint}
	pointer-events: none;
	cursor: grab;
	fill: none;

	&:focus {
		outline: none;
	}
`;

/** PolylineHitArea on a `<path>`, for a polyline whose segments curve. */
export const PolylinePathHitArea = styled.path`
	pointer-events: stroke;
	cursor: grab;
	fill: none;
	stroke: transparent;
	stroke-width: ${LINE_HIT_STROKE_WIDTH};
	stroke-linecap: round;
	stroke-linejoin: round;
`;

/**
 * The group both arrowheads draw into. A head drags the polyline like its line
 * does, so it shows the same cursor; the head elements name none of their own.
 */
export const PolylineArrowHeads = styled.g`
	cursor: grab;
`;
