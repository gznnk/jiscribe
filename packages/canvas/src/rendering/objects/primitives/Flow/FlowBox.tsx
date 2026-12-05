import type { Rect } from "@jiscribe/geometry";
import type React from "react";

import { FlowBoxRect, FlowPlaceholderRect } from "./FlowStyled";
import type { FillStyleState } from "../../../../states/objects/base/FillStyleState";
import type { StrokeStyleState } from "../../../../states/objects/base/StrokeStyleState";
import { useObjectShapeStyleDefaultsRegistry } from "../../registry/ObjectShapeStyleDefaultsRegistryContext";
import { getStrokeDasharray } from "../../utils/getStrokeDasharray";
import { resolveAutoColor } from "../../utils/resolveAutoColor";

/** What {@link FlowBox} draws: the object's box and paint, and where its placeholder goes. */
type FlowBoxProps = StrokeStyleState &
	FillStyleState & {
		/** The object's id, carried by the box as its `data-id`. */
		id: string;
		/** The object's type, which its stroke defaults are looked up by. */
		type: string;
		/** The box in world coordinates. */
		box: Rect;
		/** The dashed placeholder in world coordinates, or null to draw none. */
		placeholder: Rect | null;
	};

/**
 * The box a flow or a figure draws for itself — its fill, its border on the box edge
 * (resolved through the type's defaults: none unless the document states a
 * `stroke`) — and, while it holds nothing, a dashed placeholder. A fill left out
 * draws none rather than the shared default. What it holds is drawn after it, over
 * it, by the objects renderer.
 */
export const FlowBox: React.FC<FlowBoxProps> = ({
	id,
	type,
	box,
	placeholder,
	fill,
	fillOpacity,
	stroke,
	strokeWidth,
	strokeDashType,
	strokeOpacity,
}) => {
	const strokeStyle = useObjectShapeStyleDefaultsRegistry().resolveShapeStyle(
		type,
		{ stroke, strokeWidth, strokeDashType, strokeOpacity },
	);
	return (
		<g>
			<FlowBoxRect
				data-kind="object"
				data-id={id}
				x={box.x}
				y={box.y}
				width={box.width}
				height={box.height}
				tabIndex={0}
				strokeColor={resolveAutoColor(strokeStyle.stroke, "ink")}
				strokeAlpha={strokeStyle.strokeOpacity}
				strokeWidth={strokeStyle.strokeWidth}
				strokeDasharray={getStrokeDasharray(
					strokeStyle.strokeDashType,
					strokeStyle.strokeWidth,
				)}
				fillColor={
					fill === undefined ? "transparent" : resolveAutoColor(fill, "surface")
				}
				fillAlpha={fill === undefined ? undefined : fillOpacity}
			/>
			{placeholder !== null && (
				<FlowPlaceholderRect
					x={placeholder.x}
					y={placeholder.y}
					width={placeholder.width}
					height={placeholder.height}
				/>
			)}
		</g>
	);
};
