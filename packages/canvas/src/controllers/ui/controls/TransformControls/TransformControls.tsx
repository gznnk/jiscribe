import {
	calcFrameKeyPoints,
	calcAffineTransformedPoint,
	degreesToRadians,
} from "@jiscribe/geometry";
import type {
	FrameKeyPoints,
	Point,
	TransformedFrame,
} from "@jiscribe/geometry";
import { memo } from "react";

import { useCanvasTheme } from "../../../../foundation/theme/CanvasThemeContext";
import { theme } from "../../../../foundation/theme/themeTokens";
import { RotateRight } from "../../icons/RotateRight";
import { getResizeCursorForRotation } from "../../utils/getResizeCursorForRotation";
import type { ObjectTransformHandles } from "../ObjectTransformHandlesRegistry";
import { resolveTransformHandles } from "../ObjectTransformHandlesRegistry";

/** A resize handle, named after the key point of the frame it sits on */
type ResizeAnchor = keyof FrameKeyPoints;

/** The handles that move a horizontal edge, in paint order */
const HEIGHT_RESIZE_ANCHORS = [
	"topLeft",
	"topRight",
	"bottomLeft",
	"bottomRight",
	"topCenter",
	"bottomCenter",
] as const satisfies readonly ResizeAnchor[];

/** The handles that move the width alone, painted above HEIGHT_RESIZE_ANCHORS */
const WIDTH_RESIZE_ANCHORS = [
	"rightCenter",
	"leftCenter",
] as const satisfies readonly ResizeAnchor[];

type ResizeHandleProps = {
	anchor: ResizeAnchor;
	/** Center of the handle in world coordinates */
	point: Point;
	/** Side of the square in world units, stroke excluded */
	side: number;
	strokeWidth: number;
	/** Rotation of the frame in degrees, which the square's sides stay parallel to */
	rotation: number;
	cursor: string;
};

const ResizeHandle: React.FC<ResizeHandleProps> = ({
	anchor,
	point,
	side,
	strokeWidth,
	rotation,
	cursor,
}) => (
	<rect
		x={point.x - side / 2}
		y={point.y - side / 2}
		width={side}
		height={side}
		transform={`rotate(${rotation} ${point.x} ${point.y})`}
		strokeWidth={strokeWidth}
		data-kind="control"
		data-id="transform"
		data-action={`resize:${anchor}`}
		// Handle colors may hold var(--jiscribe-*), so they are applied via style
		// (fill/stroke) rather than SVG presentation attributes.
		style={{
			fill: theme.handleFill,
			stroke: theme.handleAccent,
			cursor,
		}}
	/>
);

type TransformControlsProps = {
	/**
	 * The frame (bounding box) to show controls for.
	 */
	frame: TransformedFrame;
	/**
	 * Zoom level for adjusting handle sizes.
	 * @default 1
	 */
	zoom?: number;
	/**
	 * Which resize handles to draw, as the selected type declares them for this
	 * very object (ObjectTransformHandlesRegistry.resolve). Omitted = all. Pass the
	 * declaration's own object rather than a freshly built one, so memo keeps
	 * holding.
	 */
	handles?: ObjectTransformHandles;
	/**
	 * Whether the rotation knob is drawn: the selection's `turnAndFlip`
	 * (readAllowedSelectionTransforms), false when it holds an object of a type never turned.
	 */
	rotatable: boolean;
};

/**
 * TransformControls component for canvas.
 *
 * This component renders visual transform handles for the selected object.
 * All interaction logic is handled by the GestureHandler via data attributes.
 *
 * Each anchor has:
 * - data-kind="control" for GestureHandler to identify
 * - data-id="transform" + data-action="resize:<anchorType>" / "rotation" for identifying which anchor was interacted with
 */
const TransformControlsComponent: React.FC<TransformControlsProps> = ({
	frame,
	zoom = 1,
	handles,
	rotatable: drawsRotationHandle,
}) => {
	const { cx, cy, width, height, rotation, scaleX, scaleY } = frame;
	const { resize } = resolveTransformHandles(handles);
	// The left and right anchors are the ones a "width" declaration keeps: every
	// other anchor moves a horizontal edge too, which a derived height owns.
	const drawsWidthHandles = resize !== false;
	const drawsHeightHandles = resize === true;
	const { handleDimensions } = useCanvasTheme();
	const rotationIconSize = handleDimensions.rotationIconSize;

	// Adjust sizes based on zoom level to maintain consistent visual size
	const scale = 1 / zoom;
	// The stroke is taken out of the side, which leaves it odd at the standard sizes:
	// the 1px stroke then falls on whole pixels instead of blurring over two.
	const adjustedResizeHandleSide =
		Math.max(
			0,
			handleDimensions.anchorRadius * 2 - handleDimensions.anchorStrokeWidth,
		) / zoom;
	const adjustedStrokeWidth = handleDimensions.anchorStrokeWidth / zoom;
	const adjustedRotationOffset = handleDimensions.rotationHandleOffset / zoom;
	const adjustedRotationHitRadius = handleDimensions.rotationHitRadius / zoom;

	// Calculate all feature points (corners and edge midpoints)
	const points = calcFrameKeyPoints({
		cx,
		cy,
		width,
		height,
		rotation,
		scaleX,
		scaleY,
	});

	// Rotation handle position (top-right corner with offset).
	//
	// Spec (intentional design; issue #73 behaves per this spec and is closed):
	// The scale in the 3rd/4th arguments is always 1, 1, not scaleX/scaleY.
	// The resize handles (calcFrameKeyPoints) reflect the actual scale, so with a
	// negative scale (flip) the corners swap left/right or top/bottom from their
	// logical positions. The rotation handle, however, should behave as "a rotate
	// knob that always appears at the top-right on screen", not "the top-right of
	// the object's content". Fixing the scale at 1, 1 keeps the rotation handle's
	// display position and rotation direction constant even when flipped, so the
	// user doesn't have to hunt for the knob.
	// → Therefore the rotation handle appearing away from the flipped corner is by
	//   design, not a bug. Do not re-flag this as a bug that "ignores" scaleX/scaleY
	//   in static analysis.
	const radians = degreesToRadians(rotation);
	const rotationPoint = calcAffineTransformedPoint(
		width / 2 + adjustedRotationOffset,
		-(height / 2 + adjustedRotationOffset),
		1,
		1,
		radians,
		cx,
		cy,
	);

	// Get cursors based on rotation angle and scale
	const cursors = {
		topLeft: getResizeCursorForRotation(225, rotation, scaleX, scaleY),
		topCenter: getResizeCursorForRotation(-90, rotation, scaleX, scaleY),
		topRight: getResizeCursorForRotation(-45, rotation, scaleX, scaleY),
		rightCenter: getResizeCursorForRotation(0, rotation, scaleX, scaleY),
		bottomRight: getResizeCursorForRotation(45, rotation, scaleX, scaleY),
		bottomCenter: getResizeCursorForRotation(90, rotation, scaleX, scaleY),
		bottomLeft: getResizeCursorForRotation(135, rotation, scaleX, scaleY),
		leftCenter: getResizeCursorForRotation(180, rotation, scaleX, scaleY),
	};

	const resizeAnchors: readonly ResizeAnchor[] = [
		...(drawsHeightHandles ? HEIGHT_RESIZE_ANCHORS : []),
		...(drawsWidthHandles ? WIDTH_RESIZE_ANCHORS : []),
	];

	return (
		<g>
			{resizeAnchors.map((anchor) => (
				<ResizeHandle
					key={anchor}
					anchor={anchor}
					point={points[anchor]}
					side={adjustedResizeHandleSide}
					strokeWidth={adjustedStrokeWidth}
					rotation={rotation}
					cursor={cursors[anchor]}
				/>
			))}

			{/* Rotation handle */}
			{drawsRotationHandle && (
				<>
					<g
						transform={`translate(${rotationPoint.x} ${rotationPoint.y}) rotate(${rotation}) scale(${scale}) translate(${-rotationIconSize / 2} ${-rotationIconSize / 2})`}
					>
						<RotateRight width={rotationIconSize} height={rotationIconSize} />
					</g>
					<circle
						cx={rotationPoint.x}
						cy={rotationPoint.y}
						r={adjustedRotationHitRadius}
						fill="transparent"
						data-kind="control"
						data-id="transform"
						data-action="rotation"
						style={{ cursor: "grab" }}
					/>
				</>
			)}
		</g>
	);
};

export const TransformControls = memo(TransformControlsComponent);
