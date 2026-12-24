import type { Point } from "@jiscribe/geometry";

import { calcSegmentChannel } from "./routeEnds";
import {
	type Arrowhead,
	type NudgePass,
	type RouteToNudge,
	WALL_CLEARANCE,
	acrossOf,
	alongOf,
	calcSegmentSpan,
	keepFromFolding,
	runSignOf,
	toAxisExtent,
	walkAllSegments,
} from "./routeSegments";
import {
	ceilCoordinate,
	floorCoordinate,
	isSameCoordinate,
} from "../../shared/coordinate";
import { ARROWHEAD_CLEARANCE } from "../../shared/edgeSpacing";
import { simplifyRoute } from "../../shared/simplifyRoute";
import type { LayoutArrowhead } from "../../shared/types";

/**
 * @param tip - The end point of the path it is drawn at
 * @param next - The point of the path next to `tip`, toward which it reaches out
 */
const createArrowhead = (
	tip: Point,
	next: Point,
	{ length, halfWidth }: LayoutArrowhead,
): Arrowhead => {
	const isUpright = isSameCoordinate(tip.x, next.x);
	const isTowardGreater = alongOf(next, isUpright) > alongOf(tip, isUpright);
	const start = alongOf(tip, isUpright) - (isTowardGreater ? 0 : length);
	const low = acrossOf(tip, isUpright) - halfWidth;
	const high = acrossOf(tip, isUpright) + halfWidth;
	return {
		box: isUpright
			? { left: low, right: high, top: start, bottom: start + length }
			: { left: start, right: start + length, top: low, bottom: high },
		isUpright,
		isTowardGreater,
	};
};

/** The arrowheads of the routes' ends, one of no length left out. */
export const collectArrowheads = (
	routes: readonly RouteToNudge[],
): Arrowhead[] =>
	routes.flatMap(({ path, source, target }) =>
		(
			[
				[source, path[0], path[1]],
				[target, path[path.length - 1], path[path.length - 2]],
			] as const
		).flatMap(([{ arrowhead }, tip, next]) =>
			arrowhead !== undefined && arrowhead.length > 0
				? [createArrowhead(tip, next, arrowhead)]
				: [],
		),
	);

/**
 * Moves each run that crosses an arrowhead, or passes its far end nearer than
 * ARROWHEAD_CLEARANCE, on past that end: the search pays no heed to arrowheads, and the
 * spreading lets no run off one it already crosses. Between arrowheads reaching for each
 * other with less than twice the clearance left, a run goes about midway. A run with no
 * room for the move, a stub's end point sliding no further than its slide, stays where it
 * is (see calcSegmentChannel). Only the runs along the pass's axis move; two of one route
 * that come to lie on one line are merged.
 */
export const moveOffArrowheads = (pass: NudgePass): void => {
	const { routes, borders, arrowheads, isVertical } = pass;
	const facing = arrowheads.filter(({ isUpright }) => isUpright !== isVertical);
	if (facing.length === 0) {
		return;
	}
	const movedRoutes = new Set<RouteToNudge>();
	walkAllSegments(routes, { isVertical }, (segmentOnPath) => {
		const { route, path, segmentIndex } = segmentOnPath;
		const span = calcSegmentSpan(segmentOnPath, isVertical);
		// The far ends of the arrowheads that reach for the run from either side of it.
		let farEndBefore = -Infinity;
		let farEndAfter = Infinity;
		for (const { box, isTowardGreater } of facing) {
			const { low, high, start, end } = toAxisExtent(box, isVertical);
			if (start > span.to || end < span.from) {
				continue;
			}
			if (isTowardGreater && low <= span.position) {
				farEndBefore = Math.max(farEndBefore, high);
			} else if (!isTowardGreater && high >= span.position) {
				farEndAfter = Math.min(farEndAfter, low);
			}
		}
		// Whole px, and one less than half of what is left, so that a whole px lies between.
		const clearance = Math.min(
			ARROWHEAD_CLEARANCE,
			Math.floor((farEndAfter - farEndBefore - 1) / 2),
		);
		const least = farEndBefore + clearance;
		const greatest = farEndAfter - clearance;
		if (
			clearance < 0 ||
			(span.position >= least && span.position <= greatest)
		) {
			return;
		}
		let channel = calcSegmentChannel({
			route,
			segmentIndex,
			...span,
			borders,
			isVertical,
			clearance: WALL_CLEARANCE,
			arrowheads: [],
			arrowheadClearance: 0,
		});
		// Past a run two on that goes the same way, the segment between them only turns
		// round; past one coming back, the two would cross.
		for (const [partnerIndex, corner, isPartnerAfter] of [
			[segmentIndex - 2, segmentIndex - 1, false],
			[segmentIndex + 2, segmentIndex + 2, true],
		] as const) {
			if (
				partnerIndex >= 0 &&
				partnerIndex <= path.length - 2 &&
				runSignOf(path, partnerIndex, isVertical) !==
					runSignOf(path, segmentIndex, isVertical)
			) {
				channel = keepFromFolding(
					{ position: span.position, ...channel },
					acrossOf(path[corner], isVertical),
					isPartnerAfter,
				);
			}
		}
		const lowest = Math.max(channel.lowest, ceilCoordinate(least));
		const highest = Math.min(channel.highest, floorCoordinate(greatest));
		if (lowest > highest) {
			return;
		}
		const position = Math.min(
			Math.max(Math.round(span.position), lowest),
			highest,
		);
		for (const point of [
			route.path[segmentIndex],
			route.path[segmentIndex + 1],
		]) {
			if (isVertical) {
				point.x = position;
			} else {
				point.y = position;
			}
		}
		movedRoutes.add(route);
	});
	for (const { path } of movedRoutes) {
		path.splice(0, path.length, ...simplifyRoute(path));
	}
};
