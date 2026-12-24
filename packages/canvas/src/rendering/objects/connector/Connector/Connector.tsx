import type { ArrowType, StrokeDashType } from "@jiscribe/doc";
import {
	calcArrowHeadLength,
	calcArrowHeadRadians,
	calcCurvedConnectorArrowHeadRadians,
	resolveArrowHeadPath,
	calcArrowLineInset,
	calcArrowLineEndWedge,
	calcArrowOutlineWidth,
	CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
} from "@jiscribe/doc";
import type { CubicBezier, Point } from "@jiscribe/geometry";
import type React from "react";
import { memo } from "react";

import {
	ConnectorArrowHeads,
	ConnectorElement,
	ConnectorHitArea,
	ConnectorPathElement,
} from "./ConnectorStyled";
import { Arrow } from "../../arrow";
import { useObjectShapeStyleDefaultsRegistry } from "../../registry/ObjectShapeStyleDefaultsRegistryContext";
import { formatCubicBezierPath } from "../../utils/formatCubicBezierPath";
import { formatPolygonPoints } from "../../utils/formatPolygonPoints";
import { formatRoundedPolylinePath } from "../../utils/formatRoundedPolylinePath";
import { getStrokeDasharray } from "../../utils/getStrokeDasharray";
import { insetCubicBezierChainEnds } from "../../utils/insetCubicBezierChainEnds";
import { insetPolylineEnds } from "../../utils/insetPolylineEnds";
import { resolveAutoColor } from "../../utils/resolveAutoColor";

/** How far before and after each vertex a rounded connector starts its corner, in world units. */
const CONNECTOR_CORNER_RADIUS = 8;

type ConnectorProps = {
	id: string;
	/**
	 * The line drawn as a polyline, source first: the vertices, or a curve flattened when
	 * `curveSpans` is given. At least 2 points. The hit area reads it, and its ends are where the
	 * arrowheads are drawn; their aim reads it too, after `curveSpans` where that is given.
	 */
	points: readonly Point[];
	stroke?: string;
	strokeWidth?: number;
	strokeDashType?: StrokeDashType;
	strokeOpacity?: number;
	startArrow?: ArrowType;
	endArrow?: ArrowType;
	arrowScale?: number;
	/**
	 * Draws the visible line with rounded corners (a `<path>` instead of a `<polyline>`). Only the
	 * visible line changes: the hit area, the arrowheads and everything placed on the line follow
	 * the unrounded vertices. Omitted draws sharp corners.
	 */
	roundedCorners?: boolean;
	/**
	 * Draws the visible line as these cubic Béziers joined (a `<path>` of `C` commands), each
	 * starting where the one before ends, cut back at the ends along the curve where an arrowhead
	 * needs it, and aims each arrowhead along the stretch of curve it covers
	 * (calcCurvedConnectorArrowHeadRadians). `points` must then be the same curve flattened, since
	 * everything else still reads `points`. Omitted draws the line through `points`; given, it wins
	 * over `roundedCorners`.
	 */
	curveSpans?: readonly CubicBezier[];
	disablePointerEvents?: boolean;
};

const ConnectorComponent: React.FC<ConnectorProps> = ({
	id,
	points,
	stroke,
	strokeWidth,
	strokeDashType,
	strokeOpacity,
	startArrow,
	endArrow,
	arrowScale,
	roundedCorners = false,
	curveSpans,
	disablePointerEvents = false,
}) => {
	// The component draws that one type, so the type is named here rather than
	// carried as a prop. It declares no creation defaults, which leaves every
	// unset field on the shared last resort (SHAPE_STYLE_FALLBACK).
	const shapeStyle = useObjectShapeStyleDefaultsRegistry().resolveShapeStyle(
		"connector",
		{ stroke, strokeWidth, strokeDashType, strokeOpacity, arrowScale },
	);
	const resolvedStrokeWidth = shapeStyle.strokeWidth;
	const arrowHeadScale = resolvedStrokeWidth * shapeStyle.arrowScale;
	const arrowOutlineWidth = calcArrowOutlineWidth(shapeStyle.arrowScale);
	// Resolve auto (theme-following) to the theme foreground (ink) (issue #38).
	const strokeColor = resolveAutoColor(shapeStyle.stroke, "ink");

	const polyPoints = resolveArrowHeadPath(points);
	if (polyPoints === null) {
		return null;
	}
	const start = polyPoints[0];
	const end = polyPoints[polyPoints.length - 1];

	// The hit area keeps its full length up to the endpoints for easier clicking.
	const hitAreaPointsAttr = formatPolygonPoints(polyPoints);

	// Stop the line where the head needs it (calcArrowLineInset) so it does not show through a hollow head or past a thinned one.
	const startInset = calcArrowLineInset(
		startArrow,
		resolvedStrokeWidth,
		shapeStyle.arrowScale,
	);
	const endInset = calcArrowLineInset(
		endArrow,
		resolvedStrokeWidth,
		shapeStyle.arrowScale,
	);

	// A head on a curve faces from its base to its tip along the curve, not
	// along the tangent at the tip alone.
	const { startRadians, endRadians } = curveSpans
		? calcCurvedConnectorArrowHeadRadians(polyPoints, curveSpans, {
				start: calcArrowHeadLength(
					startArrow,
					resolvedStrokeWidth,
					shapeStyle.arrowScale,
				),
				end: calcArrowHeadLength(
					endArrow,
					resolvedStrokeWidth,
					shapeStyle.arrowScale,
				),
			})
		: calcArrowHeadRadians(polyPoints);
	const linePaint = {
		strokeColor,
		strokeAlpha: shapeStyle.strokeOpacity,
		strokeWidth: resolvedStrokeWidth,
		strokeDasharray: getStrokeDasharray(
			shapeStyle.strokeDashType,
			resolvedStrokeWidth,
		),
	};

	let drawnLine: React.ReactNode;
	if (curveSpans) {
		drawnLine = (
			<ConnectorPathElement
				d={formatCubicBezierPath(
					insetCubicBezierChainEnds(
						curveSpans,
						startInset,
						endInset,
						CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
					),
				)}
				{...linePaint}
			/>
		);
	} else if (roundedCorners) {
		drawnLine = (
			<ConnectorPathElement
				d={formatRoundedPolylinePath(
					insetPolylineEnds(polyPoints, startInset, endInset),
					CONNECTOR_CORNER_RADIUS,
				)}
				{...linePaint}
			/>
		);
	} else {
		drawnLine = (
			<ConnectorElement
				points={formatPolygonPoints(
					insetPolylineEnds(polyPoints, startInset, endInset),
				)}
				{...linePaint}
			/>
		);
	}

	const hasStartArrow = startArrow !== undefined && startArrow !== "None";
	const hasEndArrow = endArrow !== undefined && endArrow !== "None";

	return (
		<>
			{/* Wide transparent hit area for easier clicking (same as Polyline pattern) */}
			<ConnectorHitArea
				data-kind="connector"
				data-id={id}
				points={hitAreaPointsAttr}
				disablePointerEvents={disablePointerEvents}
			/>
			{drawnLine}
			{(hasStartArrow || hasEndArrow) && (
				<ConnectorArrowHeads>
					{hasStartArrow && (
						<Arrow
							type={startArrow}
							x={start.x}
							y={start.y}
							color={strokeColor}
							opacity={shapeStyle.strokeOpacity}
							radians={startRadians}
							scale={arrowHeadScale}
							outlineWidth={arrowOutlineWidth}
							lineEndWedge={calcArrowLineEndWedge(
								startArrow,
								shapeStyle.arrowScale,
							)}
							dataKind="connector"
							dataId={id}
						/>
					)}
					{hasEndArrow && (
						<Arrow
							type={endArrow}
							x={end.x}
							y={end.y}
							color={strokeColor}
							opacity={shapeStyle.strokeOpacity}
							radians={endRadians}
							scale={arrowHeadScale}
							outlineWidth={arrowOutlineWidth}
							lineEndWedge={calcArrowLineEndWedge(
								endArrow,
								shapeStyle.arrowScale,
							)}
							dataKind="connector"
							dataId={id}
						/>
					)}
				</ConnectorArrowHeads>
			)}
		</>
	);
};

/** Renders a connector as a polyline, its corners optionally rounded, or as a curve, with optional start/end arrows. */
export const Connector = memo(ConnectorComponent);
