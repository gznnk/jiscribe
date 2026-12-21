import type React from "react";
import { memo } from "react";

import { NestedCanvasHitRect, NestedCanvasOutline } from "./NestedCanvasStyled";
import type { NestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";

type NestedCanvasProps = NestedCanvasState;

const NestedCanvasComponent: React.FC<NestedCanvasProps> = ({
	id,
	cx,
	cy,
	width,
	height,
}) => {
	const x = cx - width / 2;
	const y = cy - height / 2;
	return (
		<g>
			<NestedCanvasOutline
				data-canvas-export="exclude"
				x={x}
				y={y}
				width={width}
				height={height}
			/>
			<NestedCanvasHitRect
				data-kind="object"
				data-id={id}
				x={x}
				y={y}
				width={width}
				height={height}
				tabIndex={0}
			/>
		</g>
	);
};

/**
 * Renders a nested canvas's frame: its outline and the rect that takes the
 * pointer. The nested document itself is not drawn yet.
 */
export const NestedCanvas = memo(NestedCanvasComponent);
