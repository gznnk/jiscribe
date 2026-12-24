import type { Point, Rect } from "@jiscribe/geometry";

import { toRowKey } from "./RowIndex";
import { growByVisualMargin, readVisualMargin } from "./visualMargin";
import { isSameCoordinate } from "../shared/coordinate";
import { ARROWHEAD_CLEARANCE, GAP_LANE_SPACING } from "../shared/edgeSpacing";
import { type LayoutAxis, createLayoutAxis } from "../shared/LayoutAxis";
import type { LayoutDirection } from "../shared/LayoutDirection";
import { orderTopologically } from "../shared/orderTopologically";
import type { LayoutArrowhead, LayoutVisualMargin } from "../shared/types";

/** Room kept between a label on one lane and the route on the next, in px. */
const LABEL_LANE_MARGIN = 4;

/** How near in px the stubs of two routes have to be to read as one line. */
const LEAST_STUB_DISTANCE = 4;

/**
 * Least length in px of the stub between a box, or the visual margin it is drawn with,
 * and the first bend of a route leaving or entering it, or {@link LANE_STUB_RATIO} of
 * the rank spacing when that is more; a gap too narrow for its lanes and these stubs
 * is widened.
 */
const LANE_STUB_LENGTH = 24;

/** Share of the rank spacing a stub takes at least, so wider spacing gives longer stubs. */
const LANE_STUB_RATIO = 0.3;

/** A label a route carries: where dagre put it and how much of the rank axis it takes. */
export type GapLaneLabel = {
	point: Point;
	/** The label box's size along the rank axis (its height in a top-to-bottom flow). */
	alongExtent: number;
};

/** A node's box with the visual margin it is drawn with past its sides; see {@link spreadGapLanes}. */
export type GapLaneMarginBox = {
	/** The box itself, as the routes join it; moved in place with the boxes. */
	box: Rect;
	margin: LayoutVisualMargin;
};

/** An end the lanes have to heed, tied or with an arrowhead drawn at it; see {@link spreadGapLanes}. */
export type GapLaneEnd = {
	/** Where the end meets its box: the first or last point of its path itself, if it has one. */
	tip: Point;
	/** Whether it reaches out of the box's ahead side, toward greater rank coordinates. */
	isAhead: boolean;
	/** Whether it is tied (see LayoutEndTie). */
	isTied: boolean;
	/** The arrowhead drawn there, which the lanes keep off; left out for none. */
	arrowhead?: LayoutArrowhead;
};

/** One horizontal run of a route through a gap between two ranks, in rank-axis terms. */
type GapRun = {
	path: Point[];
	/** Index into `path` of the run's first point; the run is that point and the next. */
	index: number;
	/** Across-axis coordinates of the run's two ends, in path order. */
	from: number;
	to: number;
	/** Rank-axis coordinate the route came from before the run, and goes to after it. */
	before: number;
	after: number;
	/** Rank-axis coordinate of the gap's midline, which the run sits on until spread. */
	along: number;
	/** How much of the rank axis the label this run carries takes; 0 without one. */
	labelExtent: number;
	/** Whether the route comes to the run straight from a tied end. */
	isFromTied: boolean;
	/** Whether it goes straight on from the run to one. */
	isToTied: boolean;
};

/** Number of crossings between `upper`'s route and `lower`'s when `upper` takes the lane nearer the smaller rank coordinate. */
const countPairCrossings = (upper: GapRun, lower: GapRun): number => {
	const lanes = { upper: upper.along - 1, lower: upper.along + 1 };
	const crossesRun = (
		verticalAcross: number,
		verticalFrom: number,
		verticalTo: number,
		run: GapRun,
		runLane: number,
	): boolean =>
		Math.min(run.from, run.to) < verticalAcross &&
		verticalAcross < Math.max(run.from, run.to) &&
		Math.min(verticalFrom, verticalTo) < runLane &&
		runLane < Math.max(verticalFrom, verticalTo);
	let crossings = 0;
	for (const [run, lane, other, otherLane] of [
		[upper, lanes.upper, lower, lanes.lower],
		[lower, lanes.lower, upper, lanes.upper],
	] as const) {
		if (crossesRun(run.from, run.before, lane, other, otherLane)) {
			crossings += 1;
		}
		if (crossesRun(run.to, lane, run.after, other, otherLane)) {
			crossings += 1;
		}
	}
	return crossings;
};

/** Whether the route comes to the run straight from a tied end, or goes on to one. */
const isOfTiedEnd = ({ isFromTied, isToTied }: GapRun): boolean =>
	isFromTied || isToTied;

/**
 * Whether the two routes would lie on one line between their lanes when `upper` takes
 * the one nearer the smaller rank coordinate: `upper` goes on past the gap at about the
 * across coordinate that `lower` comes from before it, one of the two straight from a
 * tied end or to one, which no other stage moves off the line. Two that change places
 * do so whichever of them is `upper`.
 */
const overlapsAbove = (upper: GapRun, lower: GapRun): boolean => {
	const listStubs = (run: GapRun) => [
		{ across: run.from, along: run.before, isTied: run.isFromTied },
		{ across: run.to, along: run.after, isTied: run.isToTied },
	];
	return listStubs(upper).some(
		(beyond) =>
			beyond.along > upper.along &&
			listStubs(lower).some(
				(before) =>
					before.along < lower.along &&
					(beyond.isTied || before.isTied) &&
					Math.abs(beyond.across - before.across) < LEAST_STUB_DISTANCE,
			),
	);
};

/**
 * The runs of one gap in the order their lanes take, the first nearest the smaller rank
 * coordinate: whichever way two cross less decides between them, unless one way round
 * puts them on one line (see overlapsAbove).
 */
const orderRuns = (runs: readonly GapRun[]): GapRun[] => {
	// A pairwise preference rather than a global optimum: with the lanes relative, the
	// order of two runs decides their crossings between themselves alone.
	const ordered = [...runs].sort(
		(left, right) =>
			countPairCrossings(left, right) - countPairCrossings(right, left) ||
			left.from - right.from,
	);
	const requiredEdges: [number, number][] = [];
	ordered.forEach((upper, upperIndex) => {
		ordered.forEach((lower, lowerIndex) => {
			// Asked of a run of a tied end alone: a gap may hold thousands of others.
			if (
				(isOfTiedEnd(upper) || isOfTiedEnd(lower)) &&
				upper !== lower &&
				overlapsAbove(lower, upper)
			) {
				requiredEdges.push([upperIndex, lowerIndex]);
			}
		});
	});
	return requiredEdges.length === 0
		? ordered
		: orderTopologically(ordered.length, requiredEdges).map(
				(index) => ordered[index],
			);
};

/** Whether two runs' sideways extents come within a lane's width of each other. */
const overlapsSideways = (left: GapRun, right: GapRun): boolean =>
	Math.min(left.from, left.to) - GAP_LANE_SPACING <
		Math.max(right.from, right.to) &&
	Math.min(right.from, right.to) - GAP_LANE_SPACING <
		Math.max(left.from, left.to);

/**
 * Collect the runs of every path that cross a gap sideways. A run is two consecutive
 * points on one rank coordinate, which only a gap midline produces (see
 * calcOrthogonalPath); the path's ends themselves never start one.
 */
const collectGapRuns = (
	paths: readonly Point[][],
	direction: LayoutDirection,
	rankSpacing: number,
	labels: readonly (GapLaneLabel | undefined)[],
	tiedTips: ReadonlySet<Point>,
): GapRun[] => {
	const axis = createLayoutAxis(direction);
	const runs: GapRun[] = [];
	paths.forEach((path, pathIndex) => {
		const label = labels[pathIndex];
		for (let index = 1; index + 2 < path.length; index += 1) {
			const start = path[index];
			const end = path[index + 1];
			if (
				!isSameCoordinate(axis.along(start), axis.along(end)) ||
				isSameCoordinate(axis.across(start), axis.across(end))
			) {
				continue;
			}
			runs.push({
				path,
				index,
				from: axis.across(start),
				to: axis.across(end),
				before: axis.along(path[index - 1]),
				after: axis.along(path[index + 2]),
				along: axis.along(start),
				// The run through the label's own gap is the one that carries it.
				labelExtent:
					label !== undefined &&
					Math.abs(axis.along(start) - axis.along(label.point)) <
						rankSpacing / 2
						? label.alongExtent
						: 0,
				isFromTied: tiedTips.has(path[index - 1]),
				isToTied: tiedTips.has(path[index + 2]),
			});
		}
	});
	return runs;
};

/**
 * A visual margin, or an arrowhead and the clearance past it, reaching past one side of
 * a box along the rank axis, where a gap may face it.
 */
type FacingMargin = {
	/** Rank-axis coordinate of the box's side the margin reaches past. */
	side: number;
	/** How far the margin reaches past that side, more than 0. */
	reach: number;
	/** Where it starts across the rank axis: a box grown by its whole margin, or an arrowhead. */
	acrossFrom: number;
	/** Where it ends across the rank axis. */
	acrossTo: number;
};

/**
 * The margins along the rank axis, the ones reaching past a box's ahead side and the
 * ones reaching past its behind side, each sorted by the side's coordinate, with the
 * farthest reach of each kind: what lets a gap find the margins facing it without going
 * through every box (see calcDistanceBefore and calcDistanceAfter).
 */
type FacingMarginIndex = {
	ahead: FacingMargin[];
	behind: FacingMargin[];
	maxAheadReach: number;
	maxBehindReach: number;
};

/** The index of margins in any order; takes the two lists over. */
const createFacingMarginIndex = (
	ahead: FacingMargin[],
	behind: FacingMargin[],
): FacingMarginIndex => {
	const bySide = (left: FacingMargin, right: FacingMargin): number =>
		left.side - right.side;
	const calcMaxReach = (margins: readonly FacingMargin[]): number =>
		margins.reduce((most, { reach }) => Math.max(most, reach), 0);
	return {
		ahead: ahead.sort(bySide),
		behind: behind.sort(bySide),
		maxAheadReach: calcMaxReach(ahead),
		maxBehindReach: calcMaxReach(behind),
	};
};

const indexVisualMargins = (
	marginBoxes: readonly GapLaneMarginBox[],
	axis: LayoutAxis,
): FacingMarginIndex => {
	const ahead: FacingMargin[] = [];
	const behind: FacingMargin[] = [];
	for (const { box, margin } of marginBoxes) {
		const grown = growByVisualMargin(box, margin);
		const acrossFrom = axis.acrossStart(grown);
		const acrossTo = acrossFrom + axis.acrossExtent(grown);
		const boxStart = axis.alongStart(box);
		const aheadReach = readVisualMargin(margin, axis.aheadSide);
		const behindReach = readVisualMargin(margin, axis.behindSide);
		if (aheadReach > 0) {
			ahead.push({
				side: boxStart + axis.alongExtent(box),
				reach: aheadReach,
				acrossFrom,
				acrossTo,
			});
		}
		if (behindReach > 0) {
			behind.push({ side: boxStart, reach: behindReach, acrossFrom, acrossTo });
		}
	}
	return createFacingMarginIndex(ahead, behind);
};

/** Each arrowhead as a margin as wide as it is, reaching ARROWHEAD_CLEARANCE past its far end. */
const indexArrowheads = (
	ends: readonly GapLaneEnd[],
	axis: LayoutAxis,
): FacingMarginIndex => {
	const ahead: FacingMargin[] = [];
	const behind: FacingMargin[] = [];
	for (const { tip, isAhead, arrowhead } of ends) {
		if (arrowhead === undefined || arrowhead.length === 0) {
			continue;
		}
		(isAhead ? ahead : behind).push({
			side: axis.along(tip),
			reach: arrowhead.length + ARROWHEAD_CLEARANCE,
			acrossFrom: axis.across(tip) - arrowhead.halfWidth,
			acrossTo: axis.across(tip) + arrowhead.halfWidth,
		});
	}
	return createFacingMarginIndex(ahead, behind);
};

/**
 * Index into `margins` (sorted by side) of the first whose side lies past `along`, or
 * at it as well when `includesAlong`; `margins.length` when there is none.
 */
const findFirstMarginIndexPast = (
	margins: readonly FacingMargin[],
	along: number,
	includesAlong: boolean,
): number => {
	let low = 0;
	let high = margins.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		const side = margins[middle].side;
		if (side < along || (!includesAlong && side === along)) {
			low = middle + 1;
		} else {
			high = middle;
		}
	}
	return low;
};

/** Whether any of the runs passes in front of the margin. */
const isOverRun = (
	{ acrossFrom, acrossTo }: FacingMargin,
	runs: readonly GapRun[],
): boolean =>
	runs.some(
		(run) =>
			Math.min(run.from, run.to) < acrossTo &&
			acrossFrom < Math.max(run.from, run.to),
	);

/**
 * How far before a gap's midline the nearest margin facing it over one of its runs ends,
 * along the rank axis, or `limit` when none is nearer; below 0 for one reaching past the
 * midline. A margin is kept clear of as a box is, from wherever it reaches past the side
 * toward the gap; a side with none adds nothing, the box itself being measured from the
 * runs' own ends. The margins, those past the ahead side of the boxes ending at or
 * before the midline, are visited nearest side first, and the visit stops once no
 * farther side's margin could come within `limit`.
 */
const calcDistanceBefore = (
	along: number,
	runs: readonly GapRun[],
	limit: number,
	index: FacingMarginIndex,
): number => {
	let nearest = limit;
	for (
		let position = findFirstMarginIndexPast(index.ahead, along, false) - 1;
		position >= 0;
		position -= 1
	) {
		const margin = index.ahead[position];
		if (along - margin.side - index.maxAheadReach >= nearest) {
			break;
		}
		if (isOverRun(margin, runs)) {
			nearest = Math.min(nearest, along - (margin.side + margin.reach));
		}
	}
	return nearest;
};

/**
 * The same past the midline: how far after it the nearest margin past the behind side of
 * the boxes starting at or after it ends (see calcDistanceBefore).
 */
const calcDistanceAfter = (
	along: number,
	runs: readonly GapRun[],
	limit: number,
	index: FacingMarginIndex,
): number => {
	let nearest = limit;
	for (
		let position = findFirstMarginIndexPast(index.behind, along, true);
		position < index.behind.length;
		position += 1
	) {
		const margin = index.behind[position];
		if (margin.side - index.maxBehindReach - along >= nearest) {
			break;
		}
		if (isOverRun(margin, runs)) {
			nearest = Math.min(nearest, margin.side - margin.reach - along);
		}
	}
	return nearest;
};

/**
 * How far off the midline a stack of lanes `span` px wide is centred so that it lies
 * within the room before and after the midline, which together hold it: the least move,
 * 0 where it fits centred.
 */
const calcStackShift = (
	span: number,
	roomBefore: number,
	roomAfter: number,
): number => Math.min(roomAfter - span / 2, Math.max(0, span / 2 - roomBefore));

/**
 * Spread the routes that cross one gap sideways over lanes, so two of them never share
 * a line where they overlap: runs clear of each other sideways keep the gap's midline,
 * and the lanes are ordered to keep crossings few. A gap too narrow for its lanes is
 * widened, moving the ranks beyond it. Mutates the paths and boxes in place.
 *
 * @param paths - Full routes, each from the point on the source box to the point on the
 *   target box, as calcOrthogonalPath builds them; only the points of a sideways run
 *   are moved, and only along the rank axis
 * @param direction - Decides which axis is the rank axis
 * @param rankSpacing - Width of a gap in px; lanes stay inside it, closer than
 *   {@link GAP_LANE_SPACING} when there are too many for the gap
 * @param labels - The label each path carries, by the same index as `paths`, or
 *   undefined; a lane whose run carries one is kept clear of its neighbours by the
 *   label's extent along the rank axis, and its point moves with the ranks
 * @param boxes - The boxes the routes join, mutated: a gap too narrow for its lanes
 *   with {@link LANE_STUB_LENGTH} on either side is widened, and every box and point
 *   beyond it moves along the rank axis by the same amount
 * @param marginBoxes - The boxes drawn past their sides, each one of `boxes` itself
 *   with its margin: the lanes and their stubs keep clear of a margin facing the gap
 *   over one of its runs as they do of the runs' own boxes, so a route leaving through
 *   its own node's margin bends only beyond it
 * @param ends - The ends that are tied or have an arrowhead, as the boxes stand before the
 *   call. No lane comes nearer than ARROWHEAD_CLEARANCE to the far end of an arrowhead
 *   facing the gap over one of its runs, the stack moving off the midline for it, and the
 *   gap widened, as far as it takes; and no order of the lanes puts a route coming from a
 *   tied end or going to one on another's line where one that does not will do
 */
export const spreadGapLanes = (
	paths: readonly Point[][],
	direction: LayoutDirection,
	rankSpacing: number,
	labels: readonly (GapLaneLabel | undefined)[] = [],
	boxes: Rect[] = [],
	marginBoxes: readonly GapLaneMarginBox[] = [],
	ends: readonly GapLaneEnd[] = [],
): void => {
	const axis = createLayoutAxis(direction);
	const marginIndex =
		marginBoxes.length === 0
			? undefined
			: indexVisualMargins(marginBoxes, axis);
	const arrowheadIndex =
		ends.length === 0 ? undefined : indexArrowheads(ends, axis);
	const tiedTips = new Set(
		ends.filter(({ isTied }) => isTied).map(({ tip }) => tip),
	);
	const runsByGap = new Map<number, GapRun[]>();
	for (const run of collectGapRuns(
		paths,
		direction,
		rankSpacing,
		labels,
		tiedTips,
	)) {
		const key = toRowKey(run.along);
		const runs = runsByGap.get(key);
		if (runs === undefined) {
			runsByGap.set(key, [run]);
		} else {
			runs.push(run);
		}
	}
	// Each gap's lanes, with how much wider than it is the gap has to be for them.
	type GapPlan = {
		along: number;
		laneOf: Map<GapRun, number>;
		offsets: number[];
		widening: number;
		/** How far off the widened gap's midline the stack of lanes is centred, to clear the arrowheads. */
		stackShift: number;
	};
	const plans: GapPlan[] = [];
	for (const runs of runsByGap.values()) {
		const { along } = runs[0];
		const reachesMidline =
			arrowheadIndex !== undefined &&
			(calcDistanceBefore(along, runs, 0, arrowheadIndex) < 0 ||
				calcDistanceAfter(along, runs, 0, arrowheadIndex) < 0);
		// A lone run stays on the midline, unless an arrowhead reaches past that.
		if (runs.length < 2 && !reachesMidline) {
			continue;
		}
		const ordered = orderRuns(runs);
		// Runs that never come within a lane's width of each other sideways can share a
		// lane; a run goes below every earlier run it would otherwise touch.
		const laneOf = new Map<GapRun, number>();
		let laneCount = 0;
		for (const run of ordered) {
			let lane = 0;
			for (const [placed, placedLane] of laneOf) {
				if (overlapsSideways(run, placed)) {
					lane = Math.max(lane, placedLane + 1);
				}
			}
			laneOf.set(run, lane);
			laneCount = Math.max(laneCount, lane + 1);
		}
		// A lane carrying a label pushes its neighbours away by the label's extent; the
		// whole stack is centred on the midline and shrunk when the gap cannot hold it.
		const extentOfLane = new Array<number>(laneCount).fill(0);
		for (const [run, laneIndex] of laneOf) {
			extentOfLane[laneIndex] = Math.max(
				extentOfLane[laneIndex],
				run.labelExtent,
			);
		}
		const offsets = [0];
		for (let laneIndex = 1; laneIndex < laneCount; laneIndex += 1) {
			offsets.push(
				offsets[laneIndex - 1] +
					Math.max(
						GAP_LANE_SPACING,
						(extentOfLane[laneIndex - 1] + extentOfLane[laneIndex]) / 2 +
							LABEL_LANE_MARGIN,
					),
			);
		}
		const span = offsets[offsets.length - 1];
		// The gap is as wide as the nearest rank boundary on either side of the midline
		// says (a label dagre reserved room for widens it beyond rankSpacing), a visual
		// margin reaching into it included; the stack has to leave a stub's length clear
		// of both boundaries, or the gap grows.
		let halfGapToEnds = Infinity;
		for (const run of ordered) {
			halfGapToEnds = Math.min(
				halfGapToEnds,
				Math.abs(run.before - run.along),
				Math.abs(run.after - run.along),
			);
		}
		const halfGap =
			marginIndex === undefined
				? halfGapToEnds
				: calcDistanceAfter(
						along,
						runs,
						calcDistanceBefore(along, runs, halfGapToEnds, marginIndex),
						marginIndex,
					);
		const stub = Math.max(LANE_STUB_LENGTH, rankSpacing * LANE_STUB_RATIO);
		// How far either way from the midline the stack may reach: a stub's length short of
		// the gap's side, and no further than an arrowhead facing the gap leaves it.
		const halfRoom = halfGap - stub;
		const [roomBefore, roomAfter] =
			arrowheadIndex === undefined
				? [halfRoom, halfRoom]
				: [
						calcDistanceBefore(along, runs, halfRoom, arrowheadIndex),
						calcDistanceAfter(along, runs, halfRoom, arrowheadIndex),
					];
		const widening = Math.max(0, span - (roomBefore + roomAfter));
		plans.push({
			along,
			laneOf,
			offsets,
			widening,
			stackShift:
				roomBefore === roomAfter
					? 0
					: calcStackShift(
							span,
							roomBefore + widening / 2,
							roomAfter + widening / 2,
						),
		});
	}

	// Widen the gaps that need it, from the first rank on: everything beyond a gap's
	// midline moves by what that gap grew, and the moves add up along the ranks.
	const widenings = plans
		.filter(({ widening }) => widening > 0)
		.sort((a, b) => a.along - b.along);
	// Running totals over the widenings, so a coordinate's shift is one scan of the
	// few gaps that grew rather than a filter over them per point.
	const cumulative = widenings.reduce<number[]>((sums, plan) => {
		sums.push((sums[sums.length - 1] ?? 0) + plan.widening);
		return sums;
	}, []);
	const sumWhere = (keeps: (planAlong: number) => boolean): number => {
		let total = 0;
		for (let index = 0; index < widenings.length; index += 1) {
			if (!keeps(widenings[index].along)) {
				break;
			}
			total = cumulative[index];
		}
		return total;
	};
	const shiftBeyond = (along: number): number =>
		sumWhere((planAlong) => planAlong < along);
	const shiftedBefore = (along: number): number =>
		sumWhere((planAlong) => planAlong <= along);
	if (widenings.length > 0) {
		const pointsToMove = new Set<Point>();
		for (const path of paths) {
			for (const point of path) {
				pointsToMove.add(point);
			}
		}
		for (const label of labels) {
			if (label !== undefined) {
				pointsToMove.add(label.point);
			}
		}
		const deltaByPoint = new Map<Point, number>();
		for (const point of pointsToMove) {
			deltaByPoint.set(point, shiftBeyond(axis.along(point)));
		}
		for (const [point, delta] of deltaByPoint) {
			axis.shiftAlong(point, delta);
		}
		// A box beyond a gap moves whole; one spanning it (a container around ranks on both
		// sides) grows by the widening instead.
		for (const box of boxes) {
			const start = axis.alongStart(box);
			const startDelta = shiftBeyond(start);
			const endDelta = shiftBeyond(start + axis.alongExtent(box));
			axis.shiftBoxAlong(box, startDelta, endDelta - startDelta);
		}
	}

	for (const { along, laneOf, offsets, widening, stackShift } of plans) {
		// The midline sits half the widening further on than it did, after every
		// earlier widening has moved it on as well.
		const midline = along + shiftedBefore(along) - widening / 2 + stackShift;
		const span = offsets[offsets.length - 1];
		for (const [run, laneIndex] of laneOf) {
			const lane = midline + offsets[laneIndex] - span / 2;
			for (const point of [run.path[run.index], run.path[run.index + 1]]) {
				axis.setAlong(point, lane);
			}
		}
	}
};
