import type { Point } from "@jiscribe/geometry";

import type {
	AxisLockFeedback,
	SnapCandidates,
	SnapFeedback,
} from "../../../../CanvasTypes";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { applyAxisLock } from "../../utils/axisLock";
import {
	SNAP_THRESHOLD_PX,
	buildSnapFeedback,
	findSnap,
} from "../../utils/snap/findSnap";
import { isSnapSuppressed } from "../../utils/snap/isSnapSuppressed";

/** What {@link lockAndSnapDrawPoint} resolves a pointer position to. */
export type LockedAndSnappedPoint = {
	/** SVG coordinates, after the axis lock and the snap */
	point: Point;
	/** The guides the snap matched; both axes empty when nothing snapped or no candidates were given */
	snapFeedback: SnapFeedback;
	/** Null unless the axis is locked */
	axisLockFeedback: AxisLockFeedback | null;
};

/**
 * Where a point being drawn lands: locked by Shift to the horizontal or
 * vertical through `origin`, then snapped on the axes the lock left free. Never
 * pulled back onto `origin` itself, which would leave a segment of no length.
 * Shared by the draw drag's far corner and the vertices placed one at a time.
 *
 * @param origin - The point the segment being drawn starts at, in SVG coordinates
 * @param event - The pointer's `last` position (SVG coordinates) is resolved;
 *   `mods.ctrl` and `scrollDelta` stand the snap down (isSnapSuppressed)
 * @param options.lockAxis - Whether to lock; the caller decides from Shift and the shape being drawn
 * @param options.zoom - Viewport zoom, converting the screen-px thresholds to SVG units
 * @param options.snapCandidates - Candidates to snap to; null skips the snap
 */
export const lockAndSnapDrawPoint = (
	origin: Point,
	event: Pick<CanvasEvent, "last" | "mods" | "scrollDelta">,
	options: {
		lockAxis: boolean;
		zoom: number;
		snapCandidates: SnapCandidates | null;
	},
): LockedAndSnappedPoint => {
	const axisLock = applyAxisLock(origin, event.last, {
		shift: options.lockAxis,
		zoom: options.zoom,
		originSnap: false,
	});
	const { lockedAxis } = axisLock;
	let { x, y } = axisLock.point;
	let snapFeedback: SnapFeedback = { x: [], y: [] };

	const { snapCandidates } = options;
	if (snapCandidates && !isSnapSuppressed(event)) {
		const result = findSnap(
			snapCandidates,
			SNAP_THRESHOLD_PX / options.zoom,
			lockedAxis === "x" ? [] : [x],
			lockedAxis === "y" ? [] : [y],
		);
		x += result.delta.x;
		y += result.delta.y;
		snapFeedback = buildSnapFeedback(
			{ left: x, right: x, top: y, bottom: y },
			result.xResult,
			result.yResult,
			snapCandidates,
		);
	}

	return {
		point: { x, y },
		snapFeedback,
		axisLockFeedback: axisLock.feedback,
	};
};
