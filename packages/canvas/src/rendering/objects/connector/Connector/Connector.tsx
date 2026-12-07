import type { ArrowType } from "@jiscribe/doc/model/objects/types/ArrowType";
import type { StrokeDashType } from "@jiscribe/doc/model/objects/types/StrokeDashType";
import {
	calcArrowHeadRadians,
	resolveArrowHeadPath,
} from "@jiscribe/doc/rules/arrow/arrowHeadAim";
import { calcArrowLineInset } from "@jiscribe/doc/rules/arrow/arrowLineInsets";
import {
	calcArrowLineEndWedge,
	calcArrowOutlineWidth,
} from "@jiscribe/doc/rules/arrow/arrowOutlineThinning";
import type { Point } from "@jiscribe/geometry";
import type React from "react";
import { memo } from "react";

import {
	ConnectorElement,
	ConnectorHitArea,
	ConnectorRoundedElement,
} from "./ConnectorStyled";
import { Arrow } from "../../arrow";
import { useObjectShapeStyleDefaultsRegistry } from "../../registry/ObjectShapeStyleDefaultsRegistryContext";
import { formatPolygonPoints } from "../../utils/formatPolygonPoints";
import { formatRoundedPolylinePath } from "../../utils/formatRoundedPolylinePath";
import { getStrokeDasharray } from "../../utils/getStrokeDasharray";
import { insetPolylineEnds } from "../../utils/insetPolylineEnds";
import { resolveAutoColor } from "../../utils/resolveAutoColor";

/** How far before and after each vertex a rounded connector starts its corner, in world units. */
const CONNECTOR_CORNER_RADIUS = 8;

type ConnectorProps = {
	id: string;
	/** Resolved coordinate sequence in source -> ...waypoints -> target order. At least 2 points. */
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
	const insetPoints = insetPolylineEnds(
		polyPoints,
		calcArrowLineInset(startArrow, resolvedStrokeWidth, shapeStyle.arrowScale),
		calcArrowLineInset(endArrow, resolvedStrokeWidth, shapeStyle.arrowScale),
	);

	const { startRadians, endRadians } = calcArrowHeadRadians(polyPoints);
	const linePaint = {
		strokeColor,
		strokeAlpha: shapeStyle.strokeOpacity,
		strokeWidth: resolvedStrokeWidth,
		strokeDasharray: getStrokeDasharray(
			shapeStyle.strokeDashType,
			resolvedStrokeWidth,
		),
	};

	return (
		<>
			{/* Wide transparent hit area for easier clicking (same as Polyline pattern) */}
			<ConnectorHitArea
				data-kind="connector"
				data-id={id}
				points={hitAreaPointsAttr}
				disablePointerEvents={disablePointerEvents}
			/>
			{roundedCorners ? (
				<ConnectorRoundedElement
					d={formatRoundedPolylinePath(insetPoints, CONNECTOR_CORNER_RADIUS)}
					{...linePaint}
				/>
			) : (
				<ConnectorElement
					points={formatPolygonPoints(insetPoints)}
					{...linePaint}
				/>
			)}
			{startArrow && startArrow !== "None" && (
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
			{endArrow && endArrow !== "None" && (
				<Arrow
					type={endArrow}
					x={end.x}
					y={end.y}
					color={strokeColor}
					opacity={shapeStyle.strokeOpacity}
					radians={endRadians}
					scale={arrowHeadScale}
					outlineWidth={arrowOutlineWidth}
					lineEndWedge={calcArrowLineEndWedge(endArrow, shapeStyle.arrowScale)}
					dataKind="connector"
					dataId={id}
				/>
			)}
		</>
	);
};

/** Renders a connector as a polyline, its corners optionally rounded, with optional start/end arrows. */
export const Connector = memo(ConnectorComponent);
