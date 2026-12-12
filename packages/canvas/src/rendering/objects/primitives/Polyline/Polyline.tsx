import {
	calcArrowHeadLength,
	calcArrowHeadRadians,
	resolveArrowHeadPath,
	calcArrowLineInset,
	calcArrowLineEndWedge,
	calcArrowOutlineWidth,
} from "@jiscribe/doc";
import { hasPolyCurve } from "@jiscribe/geometry";
import type React from "react";
import { memo } from "react";

import {
	PolylineArrowHeads,
	PolylineElement,
	PolylineHitArea,
	PolylinePathElement,
	PolylinePathHitArea,
} from "./PolylineStyled";
import type { PolylineState } from "../../../../states/objects/primitives/polyline/PolylineState";
import { Arrow } from "../../arrow";
import { useObjectShapeStyleDefaultsRegistry } from "../../registry/ObjectShapeStyleDefaultsRegistryContext";
import { formatPolygonPoints } from "../../utils/formatPolygonPoints";
import { getStrokeDasharray } from "../../utils/getStrokeDasharray";
import { insetPolylineEnds } from "../../utils/insetPolylineEnds";
import {
	buildPolyPathSegments,
	formatPolyPathSegments,
	insetPolyPathSegmentEnds,
} from "../../utils/polyPathSegments";
import { resolveAutoColor } from "../../utils/resolveAutoColor";

type PolylineProps = PolylineState;

const PolylineComponent: React.FC<PolylineProps> = ({
	id,
	type,
	points,
	stroke,
	strokeWidth,
	strokeDashType,
	strokeOpacity,
	startArrow,
	endArrow,
	arrowScale,
}) => {
	const shapeStyle = useObjectShapeStyleDefaultsRegistry().resolveShapeStyle(
		type,
		{ stroke, strokeWidth, strokeDashType, strokeOpacity, arrowScale },
	);
	const resolvedStrokeWidth = shapeStyle.strokeWidth;
	const arrowHeadScale = resolvedStrokeWidth * shapeStyle.arrowScale;
	const arrowOutlineWidth = calcArrowOutlineWidth(shapeStyle.arrowScale);
	// Resolve auto (theme-following) — and an unspecified stroke, like every
	// other renderer — to the theme foreground (ink) (issue #38).
	const strokeColor = resolveAutoColor(shapeStyle.stroke, "ink");
	// The hit area keeps the stored points; the line and its heads follow the
	// collapsed path; where it is null (too short to aim a head on) the line
	// keeps the stored points and no head is drawn.
	const arrowPath = resolveArrowHeadPath(points);
	const linePath = arrowPath ?? points;
	// Stop the line where the head needs it (calcArrowLineInset) so it does not
	// show through a hollow head or past a thinned one. The arrow itself is drawn
	// at the path's endpoint (tip), so the visible endpoint position is unchanged.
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
	const lineStyleProps = {
		strokeColor,
		strokeAlpha: shapeStyle.strokeOpacity,
		strokeWidth: resolvedStrokeWidth,
		strokeDasharray: getStrokeDasharray(
			shapeStyle.strokeDashType,
			resolvedStrokeWidth,
		),
	};
	// A polyline with no curve keeps its `<polyline>` elements, which the e2e
	// suites read; a curved one draws both as paths.
	const isCurved = hasPolyCurve(points, false);
	const line = isCurved ? (
		<>
			<PolylinePathHitArea
				data-kind="object"
				data-id={id}
				d={formatPolyPathSegments(buildPolyPathSegments(points, false), false)}
			/>
			<PolylinePathElement
				d={formatPolyPathSegments(
					insetPolyPathSegmentEnds(
						buildPolyPathSegments(linePath, false),
						startInset,
						endInset,
					),
					false,
				)}
				{...lineStyleProps}
			/>
		</>
	) : (
		<>
			<PolylineHitArea
				data-kind="object"
				data-id={id}
				points={formatPolygonPoints(points)}
			/>
			<PolylineElement
				points={formatPolygonPoints(
					insetPolylineEnds(linePath, startInset, endInset),
				)}
				{...lineStyleProps}
			/>
		</>
	);
	const arrowHeads =
		arrowPath === null
			? null
			: {
					start: arrowPath[0],
					end: arrowPath[arrowPath.length - 1],
					// A head on a curved end faces from its base to its tip along the
					// curve, not along the tangent at the tip alone.
					...calcArrowHeadRadians(arrowPath, {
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
					}),
				};

	const hasStartArrow = startArrow !== undefined && startArrow !== "None";
	const hasEndArrow = endArrow !== undefined && endArrow !== "None";

	return (
		<>
			{line}
			{arrowHeads && (hasStartArrow || hasEndArrow) && (
				<PolylineArrowHeads>
					{hasStartArrow && (
						<Arrow
							type={startArrow}
							x={arrowHeads.start.x}
							y={arrowHeads.start.y}
							color={strokeColor}
							opacity={shapeStyle.strokeOpacity}
							radians={arrowHeads.startRadians}
							scale={arrowHeadScale}
							outlineWidth={arrowOutlineWidth}
							lineEndWedge={calcArrowLineEndWedge(
								startArrow,
								shapeStyle.arrowScale,
							)}
							dataKind="object"
							dataId={id}
						/>
					)}
					{hasEndArrow && (
						<Arrow
							type={endArrow}
							x={arrowHeads.end.x}
							y={arrowHeads.end.y}
							color={strokeColor}
							opacity={shapeStyle.strokeOpacity}
							radians={arrowHeads.endRadians}
							scale={arrowHeadScale}
							outlineWidth={arrowOutlineWidth}
							lineEndWedge={calcArrowLineEndWedge(
								endArrow,
								shapeStyle.arrowScale,
							)}
							dataKind="object"
							dataId={id}
						/>
					)}
				</PolylineArrowHeads>
			)}
		</>
	);
};

export const Polyline = memo(PolylineComponent);
