import type { TransformedFrame } from "@jiscribe/geometry";
import { calcNonZeroSign, nanToZero } from "@jiscribe/geometry";

import type { TransformState } from "../../../../../../states/objects/base/TransformState";
import { MIN_GROUP_DIMENSION } from "../../../../../../states/utils/groupDimensions";

/**
 * Floor for a frame's width/height when the canvas resizes it (a handle drag or
 * the property panel's W/H), so no resize leaves a zero-size shape behind.
 */
export const MIN_RESIZE_DIMENSION = 1;

/**
 * Raises the frame's minWidth/minHeight to the resize floor before
 * enforceResizeDimensions reads them. A group also takes MIN_GROUP_DIMENSION,
 * since its size divides when its children scale.
 *
 * @param startFrame - The frame being resized; a type's own minimum above the floor is kept
 * @param isGroupTarget - Whether the frame is a group's or the multiSelectGroup's
 */
export function floorResizeMinimums<
	T extends TransformedFrame & TransformState,
>(startFrame: T, isGroupTarget: boolean): T {
	const floor = isGroupTarget
		? Math.max(MIN_RESIZE_DIMENSION, MIN_GROUP_DIMENSION)
		: MIN_RESIZE_DIMENSION;
	return {
		...startFrame,
		minWidth: Math.max(startFrame.minWidth ?? 0, floor),
		minHeight: Math.max(startFrame.minHeight ?? 0, floor),
	};
}

/** Computes the height while preserving the aspect ratio. */
export function calcHeightWithAspectRatio(
	width: number,
	aspectRatio: number,
): number {
	return nanToZero(width / aspectRatio);
}

/** Computes the width while preserving the aspect ratio. */
export function calcWidthWithAspectRatio(
	height: number,
	aspectRatio: number,
): number {
	return nanToZero(height * aspectRatio);
}

/** Adjusts dimensions when they fall below the minimum values. */
export function enforceResizeDimensions(
	startFrame: TransformedFrame & TransformState,
	newWidth: number,
	newHeight: number,
	aspectRatio: number | undefined,
	shouldKeepProportion: boolean | undefined,
): { width: number; height: number } {
	const minWidth = startFrame.minWidth ?? 0;
	const minHeight = startFrame.minHeight ?? 0;

	const absWidth = Math.abs(newWidth);
	const absHeight = Math.abs(newHeight);
	const widthSign = calcNonZeroSign(newWidth);
	const heightSign = calcNonZeroSign(newHeight);

	// Check if either dimension is below minimum
	const widthBelowMin = absWidth < minWidth;
	const heightBelowMin = absHeight < minHeight;

	if (!widthBelowMin && !heightBelowMin) {
		return { width: newWidth, height: newHeight };
	}

	if (!shouldKeepProportion || !aspectRatio) {
		return {
			width: widthBelowMin ? minWidth * widthSign : newWidth,
			height: heightBelowMin ? minHeight * heightSign : newHeight,
		};
	}

	const minWidthFromHeight = minHeight * aspectRatio;
	const minHeightFromWidth = minWidth / aspectRatio;

	let adjustedWidth: number;
	let adjustedHeight: number;

	if (minWidthFromHeight > minWidth) {
		adjustedHeight = minHeight * heightSign;
		adjustedWidth = minWidthFromHeight * widthSign;
	} else {
		adjustedWidth = minWidth * widthSign;
		adjustedHeight = minHeightFromWidth * heightSign;
	}

	return {
		width: adjustedWidth,
		height: adjustedHeight,
	};
}
