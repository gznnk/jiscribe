import {
	type BoundingBox,
	convertRectToBoundingBox,
	type Point,
	type Rect,
} from "@jiscribe/geometry";

import { EDGE_ROUTE_MARGIN, ROUTE_COSTS } from "./edgeRoutingCosts";
import type { EndCandidate, Obstacle } from "./search/EdgeRouter";
import {
	type RouteDirection,
	STEP_X,
	STEP_Y,
	snapToGridResolution,
} from "./search/RouteGrid";
import type { RoutableNode } from "./types";
import { calcCentredAnchorRatio, readAnchorRange } from "../shared/anchorRange";
import { calcAnchorPoint } from "../shared/calcAnchorPoint";
import { isSameCoordinate } from "../shared/coordinate";
import { listTiedSpots } from "../shared/edgeEnds";
import { ARROWHEAD_CLEARANCE, GAP_LANE_SPACING } from "../shared/edgeSpacing";
import { createSideAxis } from "../shared/LayoutAxis";
import { LAYOUT_SIDES, toSideKey } from "../shared/layoutSides";
import { calcStraightAnchorRatio, columnAt } from "../shared/straightAnchor";
import type {
	LayoutArrowhead,
	LayoutEndTie,
	LayoutSide,
} from "../shared/types";

/** The direction an end on `side` leaves its box in. */
export const OUTWARD_DIRECTIONS: Record<LayoutSide, RouteDirection> = {
	top: 0,
	right: 1,
	bottom: 2,
	left: 3,
};

const OPPOSITE_SIDES: Record<LayoutSide, LayoutSide> = {
	top: "bottom",
	right: "left",
	bottom: "top",
	left: "right",
};

/**
 * Whether `obstacle` is no wall to an end on `side` of `node`: the node's own box, and
 * its caption when the end sits on the bottom side and so runs straight through it.
 */
export const isOwnWall = (
	obstacle: Obstacle,
	node: RoutableNode,
	side: LayoutSide,
): boolean =>
	obstacle.ownerId === node.id && (!obstacle.isLabel || side === "bottom");

/**
 * How wide, in margins, the gap between a side and the nearest obstacle facing it may
 * be for a stub to run to its middle (see calcStubLength): a channel between two rows
 * or columns of boxes, not open ground.
 */
const STUB_CHANNEL_MARGINS = 4;

/**
 * How far the stub of an end at `anchor` on `side` runs: {@link EDGE_ROUTE_MARGIN}
 * past the box, or past its caption on a bottom side; to the middle of the gap between
 * the side and the nearest obstacle facing any stretch of it, where that gap is a
 * channel no wider than STUB_CHANNEL_MARGINS margins, so the routes of two rows or
 * columns of boxes bend down the middle between them; but never past half the gap to
 * an obstacle straight ahead of the end itself, less half a lane (GAP_LANE_SPACING)
 * once it is longer than the margin, so two facing stubs stop a lane apart. A
 * border's side beyond the side ends the channel as an obstacle does.
 *
 * @param borders - Rects whose sides beyond the side end the channel too
 * @param leastLength - What a stub shorter than this is lengthened to, 0 for no more
 *   than the above; never past half the gap to an obstacle straight ahead either
 * @returns The length, or undefined when an obstacle sits on the stretch the stub
 *   must cross (between the box and the end of its caption) or right against it
 */
const calcStubLength = (
	node: RoutableNode,
	side: LayoutSide,
	anchor: Point,
	obstacles: readonly Obstacle[],
	excluded: ReadonlySet<Obstacle>,
	borders: readonly BoundingBox[],
	leastLength: number,
): number | undefined => {
	const box = convertRectToBoundingBox(node.bounds);
	const runsThroughLabel = side === "bottom" && node.labelBounds !== undefined;
	const clearFrom = runsThroughLabel
		? convertRectToBoundingBox(node.labelBounds as Rect).bottom - box.bottom
		: 0;
	let nearestGap = Infinity;
	let facingGap = Infinity;
	for (const obstacle of obstacles) {
		if (excluded.has(obstacle) || isOwnWall(obstacle, node, side)) {
			continue;
		}
		const { left, top, right, bottom } = obstacle.box;
		const isVertical = side === "top" || side === "bottom";
		// Straight ahead of the end itself, or only of some other stretch of the side.
		const isAheadOfEnd = isVertical
			? left < anchor.x && anchor.x < right
			: top < anchor.y && anchor.y < bottom;
		const isAheadOfSide = isVertical
			? left < box.right && box.left < right
			: top < box.bottom && box.top < bottom;
		if (!isAheadOfEnd && !isAheadOfSide) {
			continue;
		}
		let near: number;
		let far: number;
		switch (side) {
			case "top":
				near = box.top - bottom;
				far = box.top - top;
				break;
			case "bottom":
				near = top - box.bottom;
				far = bottom - box.bottom;
				break;
			case "left":
				near = box.left - right;
				far = box.left - left;
				break;
			case "right":
				near = left - box.right;
				far = right - box.right;
				break;
		}
		if (far <= 0) {
			continue;
		}
		if (!isAheadOfEnd) {
			// One against the side, or beside the caption, leaves no channel at all.
			facingGap = Math.min(facingGap, Math.max(near - clearFrom, 0));
			continue;
		}
		if (near < clearFrom || isSameCoordinate(near, clearFrom)) {
			return undefined;
		}
		nearestGap = Math.min(nearestGap, near - clearFrom);
		facingGap = Math.min(facingGap, near - clearFrom);
	}
	// A border's side lying beyond the side ends the channel as an obstacle would, so
	// no stub is lengthened across a frame.
	const isVerticalSide = side === "top" || side === "bottom";
	for (const border of borders) {
		const isFacing = isVerticalSide
			? border.left < box.right && box.left < border.right
			: border.top < box.bottom && box.top < border.bottom;
		if (!isFacing) {
			continue;
		}
		const sideEdge = {
			top: box.top,
			right: box.right,
			bottom: box.bottom,
			left: box.left,
		}[side];
		const outward = side === "bottom" || side === "right" ? 1 : -1;
		for (const borderSide of isVerticalSide
			? [border.top, border.bottom]
			: [border.left, border.right]) {
			const gap = (borderSide - sideEdge) * outward - clearFrom;
			if (gap > 0) {
				facingGap = Math.min(facingGap, gap);
			}
		}
	}
	// In a channel between this side and what faces it, the stub reaches the middle;
	// less half a lane where something stands straight ahead, so the stub of an end
	// facing it across the channel does not run into this one's.
	const reach =
		facingGap <= EDGE_ROUTE_MARGIN * STUB_CHANNEL_MARGINS
			? Math.max(EDGE_ROUTE_MARGIN, facingGap / 2)
			: EDGE_ROUTE_MARGIN;
	return (
		clearFrom +
		Math.max(
			Math.min(EDGE_ROUTE_MARGIN, nearestGap / 2),
			Math.min(reach, (nearestGap - GAP_LANE_SPACING) / 2),
			Math.min(leastLength, nearestGap / 2),
		)
	);
};

const offsetPoint = (
	point: Point,
	direction: RouteDirection,
	distance: number,
): Point => ({
	x: point.x + STEP_X[direction] * distance,
	y: point.y + STEP_Y[direction] * distance,
});

/**
 * The sides of the nodes that two or more edges may each want the centre of: a side
 * some two of the edges have their other end's node wholly beyond, as its key
 * (toSideKey). Only there does a spot beside the centre help, so only there
 * listEndCandidates offers one.
 *
 * @param ends - Every edge's two nodes, each a box no self loop among them
 */
export const listContendedSideKeys = (
	ends: readonly { source: RoutableNode; target: RoutableNode }[],
): Set<string> => {
	const counts = new Map<string, number>();
	const count = (node: RoutableNode, other: RoutableNode): void => {
		const box = convertRectToBoundingBox(node.bounds);
		const otherBox = convertRectToBoundingBox(other.bounds);
		const beyond: [LayoutSide, boolean][] = [
			["top", otherBox.bottom <= box.top],
			["right", otherBox.left >= box.right],
			["bottom", otherBox.top >= box.bottom],
			["left", otherBox.right <= box.left],
		];
		for (const [side, isBeyond] of beyond) {
			if (isBeyond) {
				const key = toSideKey(node.id, side);
				counts.set(key, (counts.get(key) ?? 0) + 1);
			}
		}
	};
	for (const { source, target } of ends) {
		count(source, target);
		count(target, source);
	}
	return new Set(
		[...counts].filter(([, total]) => total >= 2).map(([key]) => key),
	);
};

/**
 * The places one end of an edge may sit: on each side, the side's centre (as a side's
 * only end sits in a layered layout) and, when the other node lies wholly beyond the
 * side, the spot that runs straight to the other node's centred end (see
 * calcStraightAnchorRatio); and the spots GAP_LANE_SPACING either side of this
 * node's and the other node's centred end that run straight between the two boxes
 * with a margin clear alongside (see routeEdgesAroundNodes), each a little dearer
 * than the others, on a side of either box that another edge may want too
 * (`contendedSideKeys`). A spot whose stub is blocked is left out. A tied end may sit
 * where it is tied alone, on each side its tie gives. The stub of an end with an
 * arrowhead reaches ARROWHEAD_CLEARANCE past it where there is room.
 *
 * @param borders - Rects whose sides a spot beside the centre keeps a margin off
 * @param contendedSideKeys - The sides (toSideKey) that two or more of the edges
 *   being routed have their other node wholly beyond (see listContendedSideKeys)
 * @param end - What the end is tied to on `node`, undefined for a free one, and the
 *   arrowhead drawn at it, undefined for none
 */
export const listEndCandidates = (
	node: RoutableNode,
	other: RoutableNode,
	obstacles: readonly Obstacle[],
	excluded: ReadonlySet<Obstacle>,
	borders: readonly BoundingBox[],
	contendedSideKeys: ReadonlySet<string>,
	{ tie, arrowhead }: { tie?: LayoutEndTie; arrowhead?: LayoutArrowhead } = {},
): EndCandidate[] => {
	const toCandidate = (
		side: LayoutSide,
		t: number,
		isBeside = false,
	): EndCandidate | undefined => {
		const anchor = calcAnchorPoint(node.bounds, { side, t });
		const stubLength = calcStubLength(
			node,
			side,
			anchor,
			obstacles,
			excluded,
			borders,
			arrowhead === undefined ? 0 : arrowhead.length + ARROWHEAD_CLEARANCE,
		);
		if (stubLength === undefined) {
			return undefined;
		}
		const outward = OUTWARD_DIRECTIONS[side];
		const tip = offsetPoint(anchor, outward, stubLength);
		// An end with no room for a stub on the grid would leave along its own side.
		if (
			snapToGridResolution(tip.x) === snapToGridResolution(anchor.x) &&
			snapToGridResolution(tip.y) === snapToGridResolution(anchor.y)
		) {
			return undefined;
		}
		return {
			side,
			t,
			anchor,
			tip,
			outward,
			sideCost:
				(side === "bottom" && node.labelBounds !== undefined
					? ROUTE_COSTS.labelledBottom
					: 0) + (isBeside ? 1 : 0),
			endKey: `${toSideKey(node.id, side)}\u0000${t}`,
			isTied: tie !== undefined,
		};
	};
	if (tie !== undefined) {
		return listTiedSpots(tie, arrowhead).flatMap(
			({ side, t }) => toCandidate(side, t) ?? [],
		);
	}
	const box = convertRectToBoundingBox(node.bounds);
	const otherBox = convertRectToBoundingBox(other.bounds);
	const isBeyond: Record<LayoutSide, boolean> = {
		top: otherBox.bottom <= box.top,
		right: otherBox.left >= box.right,
		bottom: otherBox.top >= box.bottom,
		left: otherBox.right <= box.left,
	};
	/**
	 * Whether a straight run at `column` from `side` to the other box keeps
	 * EDGE_ROUTE_MARGIN off every obstacle but the two boxes' own.
	 */
	const isClearBetween = (column: number, side: LayoutSide): boolean => {
		const isVertical = side === "top" || side === "bottom";
		const strip: BoundingBox = isVertical
			? {
					left: column - EDGE_ROUTE_MARGIN,
					right: column + EDGE_ROUTE_MARGIN,
					top: Math.min(box.bottom, otherBox.bottom),
					bottom: Math.max(box.top, otherBox.top),
				}
			: {
					top: column - EDGE_ROUTE_MARGIN,
					bottom: column + EDGE_ROUTE_MARGIN,
					left: Math.min(box.right, otherBox.right),
					right: Math.max(box.left, otherBox.left),
				};
		const isOffStrip = (rect: BoundingBox): boolean =>
			rect.right <= strip.left ||
			rect.left >= strip.right ||
			rect.bottom <= strip.top ||
			rect.top >= strip.bottom;
		return (
			obstacles.every(
				(obstacle) =>
					excluded.has(obstacle) ||
					obstacle.ownerId === node.id ||
					obstacle.ownerId === other.id ||
					isOffStrip(obstacle.box),
			) &&
			borders.every(
				(border) =>
					isOffStrip(border) ||
					(isVertical
						? [border.left, border.right]
						: [border.top, border.bottom]
					).every(
						(borderSide) =>
							borderSide <= column - EDGE_ROUTE_MARGIN ||
							borderSide >= column + EDGE_ROUTE_MARGIN,
					),
			)
		);
	};
	const candidates: EndCandidate[] = [];
	for (const side of LAYOUT_SIDES) {
		const usable = readAnchorRange(node.anchorRanges, side);
		const ratios = [
			calcCentredAnchorRatio(
				readAnchorRange(node.anchorBodyRanges, side),
				usable,
			),
		];
		const besideRatios: number[] = [];
		if (isBeyond[side]) {
			const otherSide = OPPOSITE_SIDES[side];
			const axis = createSideAxis(side);
			const straight = calcStraightAnchorRatio(
				node.bounds,
				columnAt(
					other.bounds,
					calcCentredAnchorRatio(
						readAnchorRange(other.anchorBodyRanges, otherSide),
						readAnchorRange(other.anchorRanges, otherSide),
					),
					axis,
				),
				usable,
				axis,
			);
			if (
				straight !== undefined &&
				!isSameCoordinate(
					columnAt(node.bounds, straight, axis),
					columnAt(node.bounds, ratios[0], axis),
				)
			) {
				ratios.push(straight);
			}
		}
		if (
			isBeyond[side] &&
			(contendedSideKeys.has(toSideKey(node.id, side)) ||
				contendedSideKeys.has(toSideKey(other.id, OPPOSITE_SIDES[side])))
		) {
			const otherSide = OPPOSITE_SIDES[side];
			const axis = createSideAxis(side);
			const centres = [
				columnAt(node.bounds, ratios[0], axis),
				columnAt(
					other.bounds,
					calcCentredAnchorRatio(
						readAnchorRange(other.anchorBodyRanges, otherSide),
						readAnchorRange(other.anchorRanges, otherSide),
					),
					axis,
				),
			];
			for (const centre of centres) {
				for (const offset of [-GAP_LANE_SPACING, GAP_LANE_SPACING]) {
					const column = centre + offset;
					const beside = calcStraightAnchorRatio(
						node.bounds,
						column,
						usable,
						axis,
					);
					const otherBeside = calcStraightAnchorRatio(
						other.bounds,
						column,
						readAnchorRange(other.anchorRanges, otherSide),
						axis,
					);
					if (
						beside !== undefined &&
						otherBeside !== undefined &&
						isClearBetween(column, side) &&
						[...ratios, ...besideRatios].every(
							(ratio) =>
								!isSameCoordinate(
									columnAt(node.bounds, beside, axis),
									columnAt(node.bounds, ratio, axis),
								),
						)
					) {
						besideRatios.push(beside);
					}
				}
			}
		}
		for (const t of ratios) {
			const candidate = toCandidate(side, t);
			if (candidate !== undefined) {
				candidates.push(candidate);
			}
		}
		for (const t of besideRatios) {
			const candidate = toCandidate(side, t, true);
			if (candidate !== undefined) {
				candidates.push(candidate);
			}
		}
	}
	return candidates;
};
