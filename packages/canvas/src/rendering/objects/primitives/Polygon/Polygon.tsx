import { hasPolyCurve } from "@jiscribe/geometry";
import type React from "react";
import { memo } from "react";

import { PolygonElement, PolygonPathElement } from "./PolygonStyled";
import type { PolygonState } from "../../../../states/objects/primitives/polygon/PolygonState";
import { useObjectShapeStyleDefaultsRegistry } from "../../registry/ObjectShapeStyleDefaultsRegistryContext";
import { formatPolygonPoints } from "../../utils/formatPolygonPoints";
import { getStrokeDasharray } from "../../utils/getStrokeDasharray";
import {
	buildPolyPathSegments,
	formatPolyPathSegments,
} from "../../utils/polyPathSegments";
import { resolveAutoColor } from "../../utils/resolveAutoColor";

type PolygonProps = PolygonState;

const PolygonComponent: React.FC<PolygonProps> = ({
	id,
	type,
	points,
	fill,
	fillOpacity,
	stroke,
	strokeWidth,
	strokeDashType,
	strokeOpacity,
}) => {
	const shapeStyle = useObjectShapeStyleDefaultsRegistry().resolveShapeStyle(
		type,
		{ stroke, strokeWidth, strokeDashType, strokeOpacity, fill, fillOpacity },
	);
	const paintProps = {
		strokeColor: resolveAutoColor(shapeStyle.stroke, "ink"),
		fillColor: resolveAutoColor(shapeStyle.fill, "surface"),
		strokeAlpha: shapeStyle.strokeOpacity,
		fillAlpha: shapeStyle.fillOpacity,
		strokeWidth: shapeStyle.strokeWidth,
		strokeDasharray: getStrokeDasharray(
			shapeStyle.strokeDashType,
			shapeStyle.strokeWidth,
		),
	};

	// A polygon with no curve keeps its `<polygon>`, which the e2e suites read.
	if (hasPolyCurve(points, true)) {
		return (
			<PolygonPathElement
				data-kind="object"
				data-id={id}
				d={formatPolyPathSegments(buildPolyPathSegments(points, true), true)}
				{...paintProps}
			/>
		);
	}

	return (
		<PolygonElement
			data-kind="object"
			data-id={id}
			points={formatPolygonPoints(points)}
			{...paintProps}
		/>
	);
};

export const Polygon = memo(PolygonComponent);
