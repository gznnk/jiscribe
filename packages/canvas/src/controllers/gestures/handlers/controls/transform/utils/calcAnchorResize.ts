import type {
	FlipScale,
	FrameKeyPoints,
	KeyPointId,
	TransformedFrame,
} from "@jiscribe/geometry";
import {
	calcInverseAffineTransformedPoint,
	calcNonZeroSign,
	calcProjectedPointOnLine,
	nanToZero,
} from "@jiscribe/geometry";

import {
	calcHeightWithAspectRatio,
	calcWidthWithAspectRatio,
	enforceResizeDimensions,
} from "./enforceResizeDimensions";
import type { TransformState } from "../../../../../../states/objects/base/TransformState";
import type { TransformAnchorType } from "../TransformAnchorType";

/** Result of an anchor resize calculation (center in the object's local space). */
export type AnchorResizeResult = {
	width: number;
	height: number;
	inversedCenterX: number;
	inversedCenterY: number;
	scaleX: FlipScale;
	scaleY: FlipScale;
};

/**
 * Geometry of a resize anchor, parameterized by a direction vector in the
 * object's local space.
 *
 * dx/dy: which way the anchor pushes each axis relative to the opposite
 * keypoint (-1 = toward left/top, 0 = axis fixed, 1 = toward right/bottom).
 * The opposite keypoint stays fixed during the resize.
 */
export type ResizeAnchorGeometry = {
	dx: -1 | 0 | 1;
	dy: -1 | 0 | 1;
	anchorKeyPointId: KeyPointId;
	oppositeKeyPointId: KeyPointId;
};

export const RESIZE_ANCHOR_GEOMETRIES: Partial<
	Record<TransformAnchorType, ResizeAnchorGeometry>
> = {
	topLeft: {
		dx: -1,
		dy: -1,
		anchorKeyPointId: "topLeft",
		oppositeKeyPointId: "bottomRight",
	},
	topCenter: {
		dx: 0,
		dy: -1,
		anchorKeyPointId: "topCenter",
		oppositeKeyPointId: "bottomCenter",
	},
	topRight: {
		dx: 1,
		dy: -1,
		anchorKeyPointId: "topRight",
		oppositeKeyPointId: "bottomLeft",
	},
	rightCenter: {
		dx: 1,
		dy: 0,
		anchorKeyPointId: "rightCenter",
		oppositeKeyPointId: "leftCenter",
	},
	bottomRight: {
		dx: 1,
		dy: 1,
		anchorKeyPointId: "bottomRight",
		oppositeKeyPointId: "topLeft",
	},
	bottomCenter: {
		dx: 0,
		dy: 1,
		anchorKeyPointId: "bottomCenter",
		oppositeKeyPointId: "topCenter",
	},
	bottomLeft: {
		dx: -1,
		dy: 1,
		anchorKeyPointId: "bottomLeft",
		oppositeKeyPointId: "topRight",
	},
	leftCenter: {
		dx: -1,
		dy: 0,
		anchorKeyPointId: "leftCenter",
		oppositeKeyPointId: "rightCenter",
	},
};

/**
 * The signed extent of an axis the anchor moves, held on the start frame's side
 * of the opposite edge: one that reached or crossed it reads as 0, which the
 * floor (enforceResizeDimensions) then raises.
 */
const holdStartSide = (extent: number, startScale: number): number =>
	extent * startScale > 0 ? extent : 0;

/** The floored dimensions, each signed by the scale of its axis. */
const signByScale = (
	dimensions: { width: number; height: number },
	scaleX: number,
	scaleY: number,
): { width: number; height: number } => ({
	width: scaleX * dimensions.width,
	height: scaleY * dimensions.height,
});

/**
 * Performs the resize calculation for a transform anchor.
 * Returns null when the anchor type does not resize (e.g. "rotation" or an
 * unknown value parsed from a control id).
 *
 * @param canFlip - Whether the drag may carry an edge past the opposite one and
 *   flip the frame: the selection's `turnAndFlip` (readAllowedSelectionTransforms). False
 *   keeps each axis on the start frame's side — the extent stops at the axis's
 *   floor, the start frame's scale is kept (a frame already flipped stays
 *   flipped), and a kept proportion stays at its ratio
 */
export function calcAnchorResize(
	anchorType: TransformAnchorType,
	startFrame: TransformedFrame & TransformState,
	cursorX: number,
	cursorY: number,
	startFrameKeyPoints: FrameKeyPoints,
	radians: number,
	aspectRatio: number | undefined,
	doKeepProportion: boolean,
	canFlip: boolean,
): AnchorResizeResult | null {
	const anchorGeometry = RESIZE_ANCHOR_GEOMETRIES[anchorType];
	if (!anchorGeometry) {
		return null;
	}

	const { dx, dy, anchorKeyPointId, oppositeKeyPointId } = anchorGeometry;
	const isCornerAnchor = dx !== 0 && dy !== 0;

	// Apply drag constraints to the cursor position.
	// Edge anchors always move along the opposite->anchor line; corner anchors
	// are constrained onto the diagonal only while keeping proportion.
	const shouldConstrainCursor = isCornerAnchor ? doKeepProportion : true;
	const constrained = shouldConstrainCursor
		? calcProjectedPointOnLine(
				{ x: cursorX, y: cursorY },
				startFrameKeyPoints[oppositeKeyPointId],
				startFrameKeyPoints[anchorKeyPointId],
			)
		: { x: cursorX, y: cursorY };

	// Transform the cursor into the object's local space (rotation only, no scale)
	const inversedCursor = calcInverseAffineTransformedPoint(
		constrained.x,
		constrained.y,
		1,
		1,
		radians,
		startFrame.cx,
		startFrame.cy,
	);

	const oppositePoint = startFrameKeyPoints[oppositeKeyPointId];
	const inversedOpposite = calcInverseAffineTransformedPoint(
		oppositePoint.x,
		oppositePoint.y,
		1,
		1,
		radians,
		startFrame.cx,
		startFrame.cy,
	);

	// The signed extent along a moving axis; held on the start side when the
	// frame may not flip, before the other axis is derived from it.
	const readMovedExtent = (extent: number, startScale: number): number =>
		canFlip ? extent : holdStartSide(extent, startScale);

	// New dimensions: the moving axes follow the cursor (signed by direction),
	// a fixed axis keeps the start size unless the aspect ratio dictates it.
	let newWidth: number;
	let newHeight: number;
	if (dx === 0) {
		newHeight = readMovedExtent(
			dy * (inversedCursor.y - inversedOpposite.y),
			startFrame.scaleY,
		);
		newWidth =
			doKeepProportion && aspectRatio !== undefined
				? calcWidthWithAspectRatio(newHeight, aspectRatio)
				: startFrame.width;
	} else {
		newWidth = readMovedExtent(
			dx * (inversedCursor.x - inversedOpposite.x),
			startFrame.scaleX,
		);
		if (doKeepProportion && aspectRatio !== undefined) {
			newHeight = calcHeightWithAspectRatio(newWidth, aspectRatio);
		} else if (dy === 0) {
			newHeight = startFrame.height;
		} else {
			newHeight = readMovedExtent(
				dy * (inversedCursor.y - inversedOpposite.y),
				startFrame.scaleY,
			);
		}
	}

	// Calculate scaleX and scaleY from the sign of newWidth and newHeight;
	// an axis the anchor does not move keeps the current scale, and so does
	// every axis of a frame that may not flip (calcNonZeroSign(0) being +1)
	const newScaleX =
		dx !== 0 && canFlip ? calcNonZeroSign(newWidth) : startFrame.scaleX;
	const newScaleY =
		dy !== 0 && canFlip ? calcNonZeroSign(newHeight) : startFrame.scaleY;

	// A frame that may not flip is floored by magnitude and signed back with its
	// start scale afterwards: enforceResizeDimensions signs its floor by the
	// extent, which would read a held 0 as positive.
	const enforced = canFlip
		? enforceResizeDimensions(
				startFrame,
				newWidth,
				newHeight,
				aspectRatio,
				doKeepProportion,
			)
		: signByScale(
				enforceResizeDimensions(
					startFrame,
					Math.abs(newWidth),
					Math.abs(newHeight),
					aspectRatio,
					doKeepProportion,
				),
				dx === 0 ? 1 : startFrame.scaleX,
				dy === 0 ? 1 : startFrame.scaleY,
			);

	// The opposite keypoint stays fixed; the center moves half the new size toward the anchor
	const inversedCenterX =
		inversedOpposite.x + dx * nanToZero(enforced.width / 2);
	const inversedCenterY =
		inversedOpposite.y + dy * nanToZero(enforced.height / 2);

	return {
		width: enforced.width,
		height: enforced.height,
		inversedCenterX,
		inversedCenterY,
		scaleX: newScaleX,
		scaleY: newScaleY,
	};
}
