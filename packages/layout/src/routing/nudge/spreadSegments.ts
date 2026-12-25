import type { Point } from "@jiscribe/geometry";

import { decideOrder } from "./decideOrder";
import { listFacingPairs } from "./listFacingPairs";
import { calcSegmentChannel, findEndGap, listStubEnds } from "./routeEnds";
import {
	LEAST_FOLD_GAP,
	LEAST_LANE_SPACING,
	type NudgePass,
	type NudgingLimits,
	type RouteSegment,
	WALL_CLEARANCE,
	WIDEST_PAIR_GAP,
	acrossOf,
	calcSegmentSpan,
	isAlongside,
	isImmovable,
	keepFromFolding,
	pairKey,
	walkAllSegments,
} from "./routeSegments";
import {
	ceilCoordinate,
	floorCoordinate,
	isAtLeast,
	isSameCoordinate,
} from "../../shared/coordinate";
import { EDGE_END_SPACING, GAP_LANE_SPACING } from "../../shared/edgeSpacing";
import { orderTopologically } from "../../shared/orderTopologically";
import {
	type SeparationConstraint,
	type SeparationVariable,
	solveSeparation,
} from "../../shared/solveSeparation";

/**
 * How many times the decided order is made again for facing pairs found standing
 * against it, before the groups they fall in settle for their current order.
 */
const MAX_DECIDED_ORDER_ROUNDS = 4;

/**
 * - `conflict`: closer than the lane spacing (an end pair's end gap) over a shared
 *   stretch; ordered by decideOrder and kept the spacing apart
 * - `order`: further apart, but able to come closer; kept in their current order
 * - `fold`: two segments of one route with a single segment between them, which
 *   must not fold
 */
type SegmentPairKind = "conflict" | "order" | "fold";

type SegmentPair = {
	/** The one first in the current order: an index into the sorted segments. */
	first: number;
	/** The one later in the current order. */
	second: number;
	kind: SegmentPairKind;
	/**
	 * The gap an `order` or `fold` pair keeps, an end pair's cut to the group's end cap
	 * as well; a conflict keeps its group's spacing.
	 */
	gap: number;
	/** Whether decideOrder puts a conflict's `second` on the low side; false otherwise. */
	isSwapped: boolean;
	/** Whether a conflict in the other order lays two stubs on one another; see decideOrder. */
	partsStubs: boolean;
	/**
	 * For two stubs sharing a side, the end gap of that side (the smaller of two): a
	 * conflict then keeps it apart, or the group's end cap when that is less. Undefined
	 * for every other pair, and for a conflict kept as it stands (see toOrderPair).
	 */
	endGap: number | undefined;
};

/** Whether each end's stub of one route may move, as applyFoldBounds is to read it. */
type StubMobility = { canSourceMove: boolean; canTargetMove: boolean };

/**
 * Whether each stub of a route may move, judged before any fold bound is applied to
 * it, so a bound applied for one stub does not decide the other.
 *
 * @param bySegmentIndex - The route's segments along the axis, by their index along
 *   the route
 */
const readStubMobility = (
	path: readonly Point[],
	bySegmentIndex: ReadonlyMap<number, RouteSegment>,
): StubMobility => {
	const sourceStub = bySegmentIndex.get(0);
	const targetStub = bySegmentIndex.get(path.length - 2);
	return {
		canSourceMove: sourceStub !== undefined && !isImmovable(sourceStub),
		canTargetMove: targetStub !== undefined && !isImmovable(targetStub),
	};
};

/**
 * Bound one route's segments so none folds the one between it and its partner two
 * on, where no fold pair (see listSegmentPairs) will: segment 2 by the source end and
 * segment last − 3 by the target end, when that end's stub cannot move; and a stub
 * that can by its partner, when the partner cannot. Whether a stub can move is
 * judged before any of these bounds (see readStubMobility), so neither stub of a Z
 * route decides the other.
 *
 * @param bySegmentIndex - The route's segments along the axis, by their index along
 *   the route; updated in place
 */
const applyFoldBounds = (
	path: readonly Point[],
	bySegmentIndex: ReadonlyMap<number, RouteSegment>,
	isVertical: boolean,
	{ canSourceMove, canTargetMove }: StubMobility,
): void => {
	const last = path.length - 1;
	const sourceStub = bySegmentIndex.get(0);
	const targetStub = bySegmentIndex.get(last - 1);
	const afterSource = bySegmentIndex.get(2);
	const beforeTarget = bySegmentIndex.get(last - 3);
	if (afterSource !== undefined && !canSourceMove) {
		Object.assign(
			afterSource,
			keepFromFolding(afterSource, acrossOf(path[0], isVertical), false),
		);
	}
	if (beforeTarget !== undefined && !canTargetMove) {
		Object.assign(
			beforeTarget,
			keepFromFolding(beforeTarget, acrossOf(path[last], isVertical), true),
		);
	}
	if (
		canSourceMove &&
		sourceStub !== undefined &&
		afterSource !== undefined &&
		isImmovable(afterSource)
	) {
		Object.assign(
			sourceStub,
			keepFromFolding(sourceStub, afterSource.position, true),
		);
	}
	if (
		canTargetMove &&
		targetStub !== undefined &&
		beforeTarget !== undefined &&
		isImmovable(beforeTarget)
	) {
		Object.assign(
			targetStub,
			keepFromFolding(targetStub, beforeTarget.position, false),
		);
	}
};

/**
 * Every segment of every route running along the axis, each with the room it has to
 * move before any other segment is counted in, in the current order: by position,
 * then by route, then along the route. A stub may move only along its side, within
 * its ends' slides.
 */
const collectRouteSegments = (
	{ routes, borders, arrowheads, isVertical }: NudgePass,
	arrowheadClearance: number,
): RouteSegment[] => {
	const segments: RouteSegment[] = [];
	walkAllSegments(routes, { isVertical }, (segmentOnPath) => {
		const { route, routeIndex, segmentIndex } = segmentOnPath;
		const span = calcSegmentSpan(segmentOnPath, isVertical);
		const stubEnds = listStubEnds(segmentOnPath);
		segments.push({
			routeIndex,
			segmentIndex,
			...span,
			...calcSegmentChannel({
				route,
				segmentIndex,
				...span,
				borders,
				isVertical,
				clearance: WALL_CLEARANCE,
				arrowheads,
				arrowheadClearance,
			}),
			sideKeys: stubEnds.map(({ sideKey }) => sideKey),
			isFixed:
				route.isDrawn === true ||
				stubEnds.some(({ isFixed }) => isFixed === true),
		});
	});
	return segments.sort(
		(a, b) =>
			a.position - b.position ||
			a.routeIndex - b.routeIndex ||
			a.segmentIndex - b.segmentIndex,
	);
};

/**
 * Every segment running along the axis as the spreading takes it, in the current
 * order (see collectRouteSegments), each route's fold bounds applied (see
 * applyFoldBounds).
 */
const collectSegments = (
	pass: NudgePass,
	arrowheadClearance: number,
): RouteSegment[] => {
	const { routes, isVertical } = pass;
	const segments = collectRouteSegments(pass, arrowheadClearance);
	const byRoute = routes.map(() => new Map<number, RouteSegment>());
	for (const segment of segments) {
		byRoute[segment.routeIndex].set(segment.segmentIndex, segment);
	}
	const mobilities = routes.map(({ path }, routeIndex) =>
		readStubMobility(path, byRoute[routeIndex]),
	);
	routes.forEach(({ path }, routeIndex) => {
		applyFoldBounds(
			path,
			byRoute[routeIndex],
			isVertical,
			mobilities[routeIndex],
		);
	});
	return segments;
};

const isFoldPair = (a: RouteSegment, b: RouteSegment): boolean =>
	a.routeIndex === b.routeIndex &&
	Math.abs(a.segmentIndex - b.segmentIndex) === 2;

/**
 * Whether two parallel segments, at least one movable, run closer than the lane
 * spacing, or than `endGap` for an end pair, over a shared stretch (see isAlongside).
 */
const isConflicting = (
	a: RouteSegment,
	b: RouteSegment,
	endGap: number | undefined,
): boolean => {
	return (
		!(isImmovable(a) && isImmovable(b)) &&
		!isFoldPair(a, b) &&
		Math.abs(a.position - b.position) < (endGap ?? GAP_LANE_SPACING) &&
		isAlongside(a, b)
	);
};

/**
 * Every pair the spreading must keep apart, each as indices into `segments` (sorted by
 * position): the conflicting pairs, with the order decideOrder sets them in;
 * each route's segments with one segment between them, both movable; and the facing
 * pairs (see listFacingPairs) whose room to move lets them come nearer than they keep,
 * facing in the current order or in the decided one, where a conflict turned round
 * can bring two others face to face. A pair neither of which may move is left out.
 * Two stubs sharing a side are an end pair, held to the side's end gap in place of
 * the lane spacing.
 */
const listSegmentPairs = (
	segments: readonly RouteSegment[],
	pass: NudgePass,
): SegmentPair[] => {
	const { endGaps } = pass;
	const pairs: SegmentPair[] = [];
	const decidedEdges: [number, number][] = [];
	const pairKeys = new Set<number>();
	const addPair = (pair: SegmentPair): void => {
		const { first, second, isSwapped } = pair;
		pairKeys.add(pairKey(first, second, segments.length));
		pairs.push(pair);
		decidedEdges.push(isSwapped ? [second, first] : [first, second]);
	};
	for (let first = 0; first < segments.length; first += 1) {
		for (
			let second = first + 1;
			second < segments.length &&
			segments[second].position - segments[first].position < WIDEST_PAIR_GAP;
			second += 1
		) {
			const a = segments[first];
			const b = segments[second];
			const endGap = findEndGap(a, b, endGaps);
			if (isConflicting(a, b, endGap)) {
				const { side, partsStubs } = decideOrder(a, b, pass);
				addPair({
					first,
					second,
					kind: "conflict",
					gap: 0,
					isSwapped: side > 0,
					partsStubs,
					endGap,
				});
			}
		}
	}
	const indexByKey = new Map<string, number>();
	segments.forEach(({ routeIndex, segmentIndex }, index) => {
		indexByKey.set(`${routeIndex}:${segmentIndex}`, index);
	});
	segments.forEach((segment, index) => {
		const partner = indexByKey.get(
			`${segment.routeIndex}:${segment.segmentIndex + 2}`,
		);
		if (
			partner === undefined ||
			isImmovable(segment) ||
			isImmovable(segments[partner])
		) {
			return;
		}
		const [first, second] =
			index < partner ? [index, partner] : [partner, index];
		addPair({
			first,
			second,
			isSwapped: false,
			partsStubs: false,
			kind: "fold",
			gap: Math.min(
				LEAST_FOLD_GAP,
				segments[second].position - segments[first].position,
			),
			endGap: undefined,
		});
	});
	const lowestOf = (segment: RouteSegment): number =>
		isImmovable(segment)
			? segment.position
			: Math.min(segment.position, segment.lowest);
	const highestOf = (segment: RouteSegment): number =>
		isImmovable(segment)
			? segment.position
			: Math.max(segment.position, segment.highest);
	/** Whether a pair it adds stands against `order`, which must then be made again. */
	const addFacingPairs = (order: readonly number[]): boolean => {
		let isReversed = false;
		for (const [one, other] of listFacingPairs(segments, order)) {
			const [first, second] = one < other ? [one, other] : [other, one];
			const a = segments[first];
			const b = segments[second];
			if (
				pairKeys.has(pairKey(first, second, segments.length)) ||
				(isImmovable(a) && isImmovable(b)) ||
				isFoldPair(a, b)
			) {
				continue;
			}
			const endGap = findEndGap(a, b, endGaps);
			const gap = Math.min(endGap ?? GAP_LANE_SPACING, b.position - a.position);
			if (
				highestOf(a) + gap > lowestOf(b) &&
				!isSameCoordinate(highestOf(a) + gap, lowestOf(b))
			) {
				addPair({
					first,
					second,
					kind: "order",
					gap,
					isSwapped: false,
					partsStubs: false,
					endGap,
				});
				isReversed ||= one !== first;
			}
		}
		return isReversed;
	};
	addFacingPairs(segments.map((_, index) => index));
	for (let round = 0; ; round += 1) {
		// A cycle is broken at its earliest segment, which takes back a conflict's
		// decided order and never a pair's current one, those all running forward.
		const decidedOrder = orderTopologically(segments.length, decidedEdges);
		if (round === MAX_DECIDED_ORDER_ROUNDS || !addFacingPairs(decidedOrder)) {
			return pairs;
		}
	}
};

/** The group being spread, and where the segments around it stand. */
type SegmentGroup = {
	segments: readonly RouteSegment[];
	/**
	 * The movable segments that may move here, by index; every other one the pairs name
	 * stands where it is.
	 */
	members: ReadonlySet<number>;
	/** Where each of `segments` stands, by index; read for those not in `members` alone. */
	positions: readonly number[];
};

/** A group's pairs by one of their two places, each place's in the pairs' own order. */
type PairsByPlace = {
	/** The pairs, by index, one place's after another's. */
	indices: Int32Array;
	/** Where each place's start in `indices`, and past the last place its length. */
	starts: Int32Array;
};

/** @param places - Each pair's place, by the pair's index */
const groupPairsByPlace = (
	places: Int32Array,
	placeCount: number,
): PairsByPlace => {
	const starts = new Int32Array(placeCount + 1);
	for (const place of places) {
		starts[place + 1] += 1;
	}
	for (let place = 0; place < placeCount; place += 1) {
		starts[place + 1] += starts[place];
	}
	const indices = new Int32Array(places.length);
	const fills = starts.slice(0, placeCount);
	for (let index = 0; index < places.length; index += 1) {
		indices[fills[places[index]]] = index;
		fills[places[index]] += 1;
	}
	return { indices, starts };
};

/**
 * A group's segments in one order, the first place on the low side, its pairs as gaps
 * between two places, and how far up each place may stand (see calcGreatest).
 */
type OrderedGroup = {
	/** The segment at each place, by index: every one the pairs name. */
	sequence: readonly number[];
	/** The lower place of each pair. */
	lefts: Int32Array;
	/** The higher place of each pair. */
	rights: Int32Array;
	/** What each pair keeps between its two places; see calcPairGap. */
	gaps: Float64Array;
	/** The pairs by their lower place. */
	outs: PairsByPlace;
	/** The pairs by their higher place; undefined until a gap first changes. */
	ins: PairsByPlace | undefined;
	/** The greatest position each place after `stuckPlace` may take. */
	greatest: Float64Array;
	/** 1 for a place not worked out yet, or not since one of its pairs or a place above it changed. */
	isStale: Uint8Array;
	/**
	 * The pair that holds each place from `stuckPlace` on below its own greatest, -1 for
	 * none.
	 */
	heldBy: Int32Array;
	/** The last place its pairs leave no position; -1 when the group fits. */
	stuckPlace: number;
};

/**
 * What a pair keeps between its two segments.
 *
 * @param spacing - What the conflicts keep, the end pairs aside
 * @param endCap - Caps what an end pair keeps: a conflicting one the lesser of this and
 *   its end gap, an order one the lesser of this and its own gap
 */
const calcPairGap = (
	{ kind, gap, endGap }: SegmentPair,
	spacing: number,
	endCap: number,
): number => {
	if (endGap === undefined) {
		return kind === "conflict" ? spacing : gap;
	}
	return Math.min(kind === "conflict" ? endGap : gap, endCap);
};

/**
 * Work out how far up each stale place may stand, from place `from` down: a member where it
 * stands or on any whole px of its channel, at the greatest its pairs with the places after
 * it leave. It ends at the first place left none, where the group does not fit.
 *
 * @param from - No place after it is stale
 */
const calcGreatest = (
	{ segments, members, positions }: SegmentGroup,
	ordered: OrderedGroup,
	from: number,
): void => {
	const { sequence, lefts, rights, gaps, outs, ins } = ordered;
	const { greatest, isStale, heldBy } = ordered;
	for (let place = from; place >= 0; place -= 1) {
		if (isStale[place] === 0) {
			continue;
		}
		let most = Infinity;
		let holder = -1;
		for (let at = outs.starts[place]; at < outs.starts[place + 1]; at += 1) {
			const index = outs.indices[at];
			const reach = greatest[rights[index]] - gaps[index];
			if (reach < most) {
				most = reach;
				holder = index;
			}
		}
		const node = sequence[place];
		const segment = segments[node];
		const isFixed = !members.has(node);
		const desired = isFixed ? positions[node] : segment.position;
		const high = isFixed
			? positions[node]
			: Math.max(segment.position, segment.highest);
		let best = -Infinity;
		if (isAtLeast(most, desired)) {
			best = desired;
		}
		if (!isFixed) {
			const highestWhole = floorCoordinate(Math.min(most, segment.highest));
			if (highestWhole >= segment.lowest) {
				best = Math.max(best, highestWhole);
			}
		}
		if (best === -Infinity) {
			heldBy[place] = holder;
			ordered.stuckPlace = place;
			return;
		}
		heldBy[place] = best < high ? holder : -1;
		isStale[place] = 0;
		if (ins !== undefined && greatest[place] !== best) {
			for (let at = ins.starts[place]; at < ins.starts[place + 1]; at += 1) {
				isStale[lefts[ins.indices[at]]] = 1;
			}
		}
		greatest[place] = best;
	}
	ordered.stuckPlace = -1;
};

/**
 * Set a group in the order of `sequence` (every pair's segment earlier in it on the low
 * side) and work out how far up each place may stand.
 *
 * @param sequence - Every segment the pairs name, by index
 * @param spacing - See calcPairGap
 * @param endCap - See calcPairGap
 * @returns Undefined when `sequence` reverses a pair that must keep its own order
 */
const setInOrder = (
	group: SegmentGroup,
	pairs: readonly SegmentPair[],
	sequence: readonly number[],
	spacing: number,
	endCap: number,
): OrderedGroup | undefined => {
	// Made once per order and spacing tried, on groups of thousands of pairs: plain
	// number arrays, the objects the solver takes being made for the one order taken.
	const placeOf = new Int32Array(group.segments.length);
	sequence.forEach((node, index) => {
		placeOf[node] = index;
	});
	const count = sequence.length;
	const lefts = new Int32Array(pairs.length);
	const rights = new Int32Array(pairs.length);
	const gaps = new Float64Array(pairs.length);
	for (let index = 0; index < pairs.length; index += 1) {
		const pair = pairs[index];
		const firstPlace = placeOf[pair.first];
		const secondPlace = placeOf[pair.second];
		if (pair.kind !== "conflict" && firstPlace > secondPlace) {
			return undefined;
		}
		lefts[index] = Math.min(firstPlace, secondPlace);
		rights[index] = Math.max(firstPlace, secondPlace);
		gaps[index] = calcPairGap(pair, spacing, endCap);
	}
	const ordered: OrderedGroup = {
		sequence,
		lefts,
		rights,
		gaps,
		outs: groupPairsByPlace(lefts, count),
		ins: undefined,
		greatest: new Float64Array(count),
		isStale: new Uint8Array(count).fill(1),
		heldBy: new Int32Array(count),
		stuckPlace: -1,
	};
	calcGreatest(group, ordered, count - 1);
	return ordered;
};

/** Whether the group fits the order, given as setInOrder returns it. */
const isFitting = (ordered: OrderedGroup | undefined): boolean =>
	ordered?.stuckPlace === -1;

/** Have the pair at `index` keep `gap` from here on, and work out again the places that hang on it. */
const changePairGap = (
	group: SegmentGroup,
	ordered: OrderedGroup,
	index: number,
	gap: number,
): void => {
	if (gap === ordered.gaps[index]) {
		return;
	}
	ordered.gaps[index] = gap;
	ordered.ins ??= groupPairsByPlace(ordered.rights, ordered.sequence.length);
	const place = ordered.lefts[index];
	ordered.isStale[place] = 1;
	// The places below the one left no position wait until that one has one.
	if (place >= ordered.stuckPlace) {
		calcGreatest(group, ordered, place);
	}
};

/**
 * The conflict that keeps a group from fitting its order: the first one met following, from
 * the place left no position, the pairs that held each place down. There always is one with
 * the end pairs at their narrowest cap, as the pairs but conflicts then all leave every
 * segment room to stand where it stands.
 *
 * @returns The conflict's index into `pairs`
 * @throws Error for a group with no such conflict, which the pairs it is given never make
 */
const findConflictInTheWay = (
	pairs: readonly SegmentPair[],
	{ rights, heldBy, stuckPlace }: OrderedGroup,
): number => {
	for (
		let index = heldBy[stuckPlace];
		index !== -1;
		index = heldBy[rights[index]]
	) {
		if (pairs[index].kind === "conflict") {
			return index;
		}
	}
	throw new Error(
		"nudgeRoutes: a group that does not fit has no conflict in the way",
	);
};

/**
 * Whole-px positions for the members of a group that fits its order. Going on from the
 * first place, each takes the position nearest the solver's that its pairs with the places
 * before it leave, below its greatest, which such a position always is. A member that keeps
 * its position keeps its coordinate exactly.
 *
 * @param solverConstraints - See NudgingLimits
 * @returns The new position of each member that moves, by its index
 */
const placeMembers = (
	{ segments, members, positions }: SegmentGroup,
	{ sequence, lefts, rights, gaps, greatest }: OrderedGroup,
	solverConstraints: number,
): Map<number, number> => {
	const constraints: SeparationConstraint[] = [];
	const ins: number[][] = sequence.map(() => []);
	for (let index = 0; index < gaps.length; index += 1) {
		constraints.push({
			left: lefts[index],
			right: rights[index],
			gap: gaps[index],
		});
		ins[rights[index]].push(index);
	}
	const variables = sequence.map((node): SeparationVariable => {
		const segment = segments[node];
		return members.has(node)
			? {
					desired: segment.position,
					isFixed: false,
					low: Math.min(segment.position, segment.lowest),
					high: Math.max(segment.position, segment.highest),
				}
			: {
					desired: positions[node],
					isFixed: true,
					low: positions[node],
					high: positions[node],
				};
	});
	const solved = solveSeparation(variables, constraints, solverConstraints);
	const placed: number[] = [];
	for (let place = 0; place < sequence.length; place += 1) {
		const { desired, isFixed } = variables[place];
		let least = -Infinity;
		for (const index of ins[place]) {
			const { left, gap } = constraints[index];
			least = Math.max(least, placed[left] + gap);
		}
		const keepsPosition =
			isAtLeast(desired, least) && isAtLeast(greatest[place], desired);
		if (
			isFixed ||
			(keepsPosition && isSameCoordinate(solved[place], desired))
		) {
			placed.push(desired);
			continue;
		}
		const segment = segments[sequence[place]];
		const low = Math.max(segment.lowest, ceilCoordinate(least));
		const high = Math.min(segment.highest, floorCoordinate(greatest[place]));
		placed.push(
			low <= high
				? Math.min(Math.max(Math.round(solved[place]), low), high)
				: desired,
		);
	}
	const moved = new Map<number, number>();
	sequence.forEach((node, place) => {
		if (
			!variables[place].isFixed &&
			placed[place] !== segments[node].position
		) {
			moved.set(node, placed[place]);
		}
	});
	return moved;
};

/** The current order's pair for a conflict: kept as the segments stand, no nearer. */
const toOrderPair = (
	segments: readonly RouteSegment[],
	{ first, second }: SegmentPair,
): SegmentPair => ({
	first,
	second,
	kind: "order",
	gap: Math.min(
		GAP_LANE_SPACING,
		segments[second].position - segments[first].position,
	),
	isSwapped: false,
	partsStubs: false,
	endGap: undefined,
});

/** Whether `order` keeps apart every two stubs that the wrong order of their pair lays on one another. */
const partsEveryStub = (
	pairs: readonly SegmentPair[],
	order: readonly number[],
): boolean => {
	const placeOf = new Map(order.map((node, place) => [node, place]));
	return pairs.every(
		({ first, second, isSwapped, partsStubs }) =>
			!partsStubs ||
			(placeOf.get(first) as number) > (placeOf.get(second) as number) ===
				isSwapped,
	);
};

/**
 * New positions for one group's members. The conflicts that keep the group from
 * fitting even at LEAST_LANE_SPACING, end pairs at it too, in the decided order or
 * the current one, are found one at a time where the current order fails (see
 * findConflictInTheWay). One with a fixed segment is turned the other way round, once: the
 * other segment then passes the fixed one on the side it has the room on. One already
 * turned and any without a fixed segment is kept as it stands instead (see
 * toOrderPair), so it holds back no other. Past `limits.remadeOrderPairs` they are found
 * until the current order fits, the decided one no longer looked at.
 *
 * The rest are set in the order decideOrder gives them, the other pairs in their own,
 * at the lane spacing or the widest whole px down to LEAST_LANE_SPACING that fits,
 * trying the current order at each spacing when the decided one does not fit. A group
 * whose stubs the current order lays on one another is set in one that keeps every two
 * of them apart, where such an order fits at all: the decided one, or the current one
 * with those pairs alone turned. At each spacing the end pairs squeeze first: the group
 * takes the widest end cap from the spacing's share of EDGE_END_SPACING down to
 * LEAST_LANE_SPACING that fits, and only a group that fits with none goes on to a
 * narrower spacing. Empty when nothing moves.
 */
const spreadGroup = (
	group: SegmentGroup,
	groupPairs: readonly SegmentPair[],
	{ remadeOrderPairs, solverConstraints }: NudgingLimits,
): Map<number, number> => {
	const { segments } = group;
	const pairs = [...groupPairs];
	/** The current order, which reverses no pair. */
	const currentOrder = [
		...new Set(pairs.flatMap(({ first, second }) => [first, second])),
	].sort((a, b) => a - b);
	const placeInCurrent = new Map(
		currentOrder.map((node, place) => [node, place]),
	);
	/** The pair as orderTopologically takes it, its second segment first when turned. */
	const toOrderEdge = (
		{ first, second }: SegmentPair,
		isTurned: boolean,
	): [number, number] => {
		const firstPlace = placeInCurrent.get(first) as number;
		const secondPlace = placeInCurrent.get(second) as number;
		return isTurned ? [secondPlace, firstPlace] : [firstPlace, secondPlace];
	};
	const orderNodes = (edges: readonly [number, number][]): number[] =>
		orderTopologically(currentOrder.length, edges).map(
			(place) => currentOrder[place],
		);
	const decidedEdges = pairs.map((pair) => toOrderEdge(pair, pair.isSwapped));
	/** The decided order, or the current one itself when the two agree. */
	const listDecidedOrder = (): readonly number[] => {
		const decided = orderNodes(decidedEdges);
		return decided.every((node, place) => node === currentOrder[place])
			? currentOrder
			: decided;
	};
	const setAtLeast = (order: readonly number[]): OrderedGroup | undefined =>
		setInOrder(group, pairs, order, LEAST_LANE_SPACING, LEAST_LANE_SPACING);

	const inCurrentOrder = setAtLeast(currentOrder) as OrderedGroup;
	let decidedOrder = listDecidedOrder();
	const setInDecidedOrder = (): OrderedGroup | undefined =>
		decidedOrder === currentOrder ? inCurrentOrder : setAtLeast(decidedOrder);
	let inDecidedOrder = setInDecidedOrder();
	let remadeOrderPairsLeft = remadeOrderPairs;
	const turned = new Set<SegmentPair>();
	while (!isFitting(inDecidedOrder) && !isFitting(inCurrentOrder)) {
		const index = findConflictInTheWay(pairs, inCurrentOrder);
		const blocking = pairs[index];
		const isTurnable =
			!turned.has(blocking) &&
			(segments[blocking.first].isFixed || segments[blocking.second].isFixed);
		const replacing = isTurnable
			? { ...blocking, isSwapped: !blocking.isSwapped, partsStubs: false }
			: toOrderPair(segments, blocking);
		turned.add(replacing);
		pairs[index] = replacing;
		const gap = calcPairGap(replacing, LEAST_LANE_SPACING, LEAST_LANE_SPACING);
		changePairGap(group, inCurrentOrder, index, gap);
		// The decided order follows from which pairs are swapped alone.
		if (isTurnable || blocking.isSwapped) {
			decidedEdges[index] = toOrderEdge(replacing, replacing.isSwapped);
			remadeOrderPairsLeft -= pairs.length;
			if (remadeOrderPairsLeft >= 0) {
				decidedOrder = listDecidedOrder();
				inDecidedOrder = setInDecidedOrder();
			} else {
				inDecidedOrder = undefined;
			}
		} else if (inDecidedOrder !== undefined) {
			const { sequence, lefts } = inDecidedOrder;
			if (sequence[lefts[index]] === replacing.first) {
				changePairGap(group, inDecidedOrder, index, gap);
			} else {
				// It turned the pair, which is no conflict any more and must keep its order.
				inDecidedOrder = undefined;
			}
		}
	}
	if (!pairs.some(({ kind }) => kind === "conflict")) {
		return new Map();
	}
	if (remadeOrderPairsLeft < 0) {
		decidedOrder = listDecidedOrder();
	}
	let orders =
		decidedOrder === currentOrder
			? [currentOrder]
			: [decidedOrder, currentOrder];
	if (pairs.some(({ isSwapped, partsStubs }) => isSwapped && partsStubs)) {
		const partingOrders = [
			decidedOrder,
			orderNodes(
				pairs.map((pair) =>
					toOrderEdge(pair, pair.isSwapped && pair.partsStubs),
				),
			),
		].filter(
			(order) => partsEveryStub(pairs, order) && isFitting(setAtLeast(order)),
		);
		if (partingOrders.length > 0) {
			orders = partingOrders;
		}
	}
	/** The group in the first of `orders` it fits; undefined when it fits none. */
	const arrange = (
		spacing: number,
		endCap: number,
	): OrderedGroup | undefined => {
		for (const order of orders) {
			const ordered = setInOrder(group, pairs, order, spacing, endCap);
			if (isFitting(ordered)) {
				return ordered;
			}
		}
		return undefined;
	};
	const hasEndPairs = pairs.some(({ endGap }) => endGap !== undefined);
	for (
		let spacing = GAP_LANE_SPACING;
		spacing >= LEAST_LANE_SPACING;
		spacing -= 1
	) {
		const atLeastEndCap = arrange(spacing, LEAST_LANE_SPACING);
		if (atLeastEndCap === undefined) {
			continue;
		}
		if (!hasEndPairs) {
			return placeMembers(group, atLeastEndCap, solverConstraints);
		}
		for (
			let endCap = Math.round((spacing * EDGE_END_SPACING) / GAP_LANE_SPACING);
			endCap > LEAST_LANE_SPACING;
			endCap -= 1
		) {
			const arrangement = arrange(spacing, endCap);
			if (arrangement !== undefined) {
				return placeMembers(group, arrangement, solverConstraints);
			}
		}
		return placeMembers(group, atLeastEndCap, solverConstraints);
	}
	return new Map();
};

/**
 * Spread apart the segments running along one axis (vertical ones in x when
 * `isVertical`). The movable segments that conflicts and fold pairs link make a group; the
 * groups are spread one by one in the current order of their first segment, each
 * holding the facing pairs it shares with another group against where the groups
 * before it left that one, so the pair keeps its gap whichever moves.
 */
export const nudgeAlong = (
	pass: NudgePass,
	arrowheadClearance: number,
): void => {
	const { routes, isVertical } = pass;
	const segments = collectSegments(pass, arrowheadClearance);
	const pairs = listSegmentPairs(segments, pass);
	const parents = segments.map((_, index) => index);
	const findRoot = (index: number): number => {
		let root = index;
		while (parents[root] !== root) {
			root = parents[root];
		}
		for (let at = index; parents[at] !== root;) {
			const next = parents[at];
			parents[at] = root;
			at = next;
		}
		return root;
	};
	for (const { first, second, kind } of pairs) {
		if (
			kind !== "order" &&
			!isImmovable(segments[first]) &&
			!isImmovable(segments[second])
		) {
			parents[findRoot(second)] = findRoot(first);
		}
	}
	const groups = new Map<
		number,
		{ members: Set<number>; pairs: SegmentPair[] }
	>();
	segments.forEach((segment, index) => {
		if (isImmovable(segment)) {
			return;
		}
		const root = findRoot(index);
		const group = groups.get(root);
		if (group === undefined) {
			groups.set(root, { members: new Set([index]), pairs: [] });
		} else {
			group.members.add(index);
		}
	});
	for (const pair of pairs) {
		const roots = new Set(
			[pair.first, pair.second]
				.filter((node) => !isImmovable(segments[node]))
				.map(findRoot),
		);
		for (const root of roots) {
			(groups.get(root) as { pairs: SegmentPair[] }).pairs.push(pair);
		}
	}
	// Every group is judged on the routes as they stood; all move at once at the end.
	const positions = segments.map(({ position }) => position);
	const moves = new Map<number, number>();
	for (const { members, pairs: groupPairs } of groups.values()) {
		if (!groupPairs.some(({ kind }) => kind === "conflict")) {
			continue;
		}
		for (const [node, position] of spreadGroup(
			{ segments, members, positions },
			groupPairs,
			pass.limits,
		)) {
			positions[node] = position;
			moves.set(node, position);
		}
	}
	for (const [node, position] of moves) {
		const { routeIndex, segmentIndex } = segments[node];
		const { path } = routes[routeIndex];
		for (const point of [path[segmentIndex], path[segmentIndex + 1]]) {
			if (isVertical) {
				point.x = position;
			} else {
				point.y = position;
			}
		}
	}
};
