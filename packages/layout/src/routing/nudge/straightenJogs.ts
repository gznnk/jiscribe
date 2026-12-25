import { doSegmentsIntersectByCoords, type Point } from "@jiscribe/geometry";

import { calcSegmentChannel, findEndGap, listStubEnds } from "./routeEnds";
import {
	type Channel,
	type NudgeContext,
	type RouteSegment,
	type RouteToNudge,
	type SegmentOnPath,
	type SegmentWalk,
	WIDEST_PAIR_GAP,
	acrossOf,
	alongOf,
	calcOverlap,
	calcSegmentSpan,
	isAlongside,
	isZeroLength,
	runSignOf,
	walkAllSegments,
	walkRouteSegments,
} from "./routeSegments";
import { isAtLeast, isSameCoordinate, signOf } from "../../shared/coordinate";
import { GAP_LANE_SPACING } from "../../shared/edgeSpacing";

/** A segment as the straightening sets it against the segments parallel to it. */
type Stretch = Pick<
	RouteSegment,
	"routeIndex" | "position" | "from" | "to" | "sideKeys"
>;

const toStretch = (segment: SegmentOnPath, isVertical: boolean): Stretch => ({
	routeIndex: segment.routeIndex,
	...calcSegmentSpan(segment, isVertical),
	sideKeys: listStubEnds(segment).map(({ sideKey }) => sideKey),
});

/** One route's segments running along one axis, and the box they all lie in, as `Stretch` has it. */
type RouteStretches = {
	stretches: readonly Stretch[];
	/** The least `position` among them; Infinity for none. */
	lowest: number;
	/** The greatest `position`; -Infinity for none. */
	highest: number;
	/** The least `from` among them; Infinity for none. */
	from: number;
	/** The greatest `to`; -Infinity for none. */
	to: number;
};

/** A path read in place of one route's; see SegmentWalk.standIn. */
type StandIn = NonNullable<SegmentWalk["standIn"]>;

/** The segments of one route running along the axis; one of no length runs along neither. */
const listRouteStretches = (
	route: RouteToNudge,
	routeIndex: number,
	isVertical: boolean,
	standIn?: StandIn,
): RouteStretches => {
	const stretches: Stretch[] = [];
	walkRouteSegments(
		route,
		routeIndex,
		{ isVertical, skipZeroLength: true, standIn },
		(segment) => {
			stretches.push(toStretch(segment, isVertical));
		},
	);
	return {
		stretches,
		lowest: Math.min(...stretches.map(({ position }) => position)),
		highest: Math.max(...stretches.map(({ position }) => position)),
		from: Math.min(...stretches.map(({ from }) => from)),
		to: Math.max(...stretches.map(({ to }) => to)),
	};
};

/**
 * Each route's segments along each axis as last listed, by axis (vertical at 1) and
 * route index: a route's entry is dropped when its path changes (see dropStretches).
 */
type StretchCache = [
	(RouteStretches | undefined)[],
	(RouteStretches | undefined)[],
];

const createStretchCache = (): StretchCache => [[], []];

/** Forget what was listed for a route whose path has changed. */
const dropStretches = (cache: StretchCache, routeIndex: number): void => {
	cache[0][routeIndex] = undefined;
	cache[1][routeIndex] = undefined;
};

/**
 * Whether `moved`, which stood at `previous`, keeps clear of `other` where it runs
 * alongside it (see isAlongside): on the side it stood on, neither touching nor passing
 * it, and no nearer than the gap they keep (the end gap for two stubs sharing a side,
 * the lane spacing otherwise) or than they stood, whichever is less. A pair not
 * alongside before stood at that gap.
 */
const keepsSpacingTo = (
	other: Stretch,
	moved: Stretch,
	previous: Pick<Stretch, "position" | "from" | "to">,
	endGaps: ReadonlyMap<string, number>,
): boolean => {
	if (!isAlongside(moved, other)) {
		return true;
	}
	const distance = moved.position - other.position;
	const previousDistance = previous.position - other.position;
	const previousSide = signOf(previousDistance);
	if (
		signOf(distance) === 0 ||
		(previousSide !== 0 && signOf(distance) !== previousSide)
	) {
		return false;
	}
	const gap = findEndGap(moved, other, endGaps) ?? GAP_LANE_SPACING;
	const required = isAlongside(
		{ ...previous, routeIndex: moved.routeIndex },
		other,
	)
		? Math.min(gap, Math.abs(previousDistance))
		: gap;
	return isAtLeast(Math.abs(distance), required);
};

/**
 * Whether `moved`, which stood at `previous`, keeps its spacing (see keepsSpacingTo) to
 * every segment parallel to it, with `standIn` in place of its route. The other routes'
 * segments are read from `cache` and kept there.
 */
const keepsSpacing = (
	moved: Stretch,
	previous: Pick<Stretch, "position" | "from" | "to">,
	isVertical: boolean,
	{ routes, endGaps }: NudgeContext,
	standIn: StandIn,
	cache: StretchCache,
): boolean => {
	// A segment further off than this neither comes too near nor is passed.
	const lowest = Math.min(moved.position, previous.position) - WIDEST_PAIR_GAP;
	const highest = Math.max(moved.position, previous.position) + WIDEST_PAIR_GAP;
	const cached = cache[isVertical ? 1 : 0];
	return routes.every((route, routeIndex) => {
		const ofRoute =
			routeIndex === standIn.routeIndex
				? listRouteStretches(route, routeIndex, isVertical, standIn)
				: (cached[routeIndex] ??= listRouteStretches(
						route,
						routeIndex,
						isVertical,
					));
		return (
			ofRoute.highest < lowest ||
			ofRoute.lowest > highest ||
			!isAtLeast(calcOverlap(moved, ofRoute), 0) ||
			ofRoute.stretches.every((other) =>
				keepsSpacingTo(other, moved, previous, endGaps),
			)
		);
	});
};

/**
 * How many crossings `pieces` make with the segments of `routes` strictly inside
 * both, with `standIn` in place of its route.
 */
const countPieceCrossings = (
	pieces: readonly (readonly [Point, Point])[],
	routes: readonly RouteToNudge[],
	standIn: SegmentWalk["standIn"],
): number => {
	let crossings = 0;
	walkAllSegments(routes, { standIn }, ({ path, segmentIndex }) => {
		const start = path[segmentIndex];
		const end = path[segmentIndex + 1];
		for (const [pieceStart, pieceEnd] of pieces) {
			if (
				doSegmentsIntersectByCoords(
					pieceStart.x,
					pieceStart.y,
					pieceEnd.x,
					pieceEnd.y,
					start.x,
					start.y,
					end.x,
					end.y,
					false,
				)
			) {
				crossings += 1;
			}
		}
	});
	return crossings;
};

/**
 * Whether `coordinate` lies on a whole px of `channel`, or, not being a whole px
 * itself, between the channel's bounds widened to `position`.
 */
const isInChannel = (
	coordinate: number,
	position: number,
	{ lowest, highest }: Channel,
): boolean =>
	isSameCoordinate(coordinate, Math.round(coordinate))
		? isAtLeast(coordinate, lowest) && isAtLeast(highest, coordinate)
		: isAtLeast(coordinate, Math.min(lowest, position)) &&
			isAtLeast(Math.max(highest, position), coordinate);

const withAcross = (
	point: Point,
	coordinate: number,
	isVertical: boolean,
): Point =>
	isVertical ? { x: coordinate, y: point.y } : { x: point.x, y: coordinate };

/**
 * The length of segment `index` of `path` when it is a jog: between two parallel
 * segments running the same way. Undefined for any other segment.
 */
const measureJog = (
	path: readonly Point[],
	index: number,
): number | undefined => {
	if (index < 1 || index > path.length - 3) {
		return undefined;
	}
	for (let segment = index - 1; segment <= index + 1; segment += 1) {
		if (isZeroLength(path[segment], path[segment + 1])) {
			return undefined;
		}
	}
	const isVertical = isSameCoordinate(path[index - 1].x, path[index].x);
	if (
		isSameCoordinate(path[index].x, path[index + 1].x) === isVertical ||
		isSameCoordinate(path[index + 1].x, path[index + 2].x) !== isVertical ||
		runSignOf(path, index - 1, isVertical) !==
			runSignOf(path, index + 1, isVertical)
	) {
		return undefined;
	}
	return Math.abs(
		acrossOf(path[index + 1], isVertical) - acrossOf(path[index], isVertical),
	);
};

/**
 * The path of route `routeIndex` with the jog at `jogIndex` gone, segment
 * `movedIndex` (the one before the jog or the one after) moved sideways onto the
 * other's coordinate and the two merged; undefined when the move is not allowed. It
 * is allowed when the new coordinate lies in the segment's channel with
 * GAP_LANE_SPACING as the clearance (see calcSegmentChannel and isInChannel); when
 * the moved segment's other neighbour, its far one, keeps its
 * direction, or closes to no length between two segments running the same way, which
 * merge with it; when the moved segment and its far neighbour's new stretch keep
 * their spacing (see keepsSpacing) to every segment parallel to them but the two
 * merging; and when the three cross no more segments than they did, each one's own
 * neighbours left out.
 */
const straightenJog = (
	context: NudgeContext,
	routeIndex: number,
	jogIndex: number,
	movedIndex: number,
	stretchCache: StretchCache,
): Point[] | undefined => {
	const { routes, borders, arrowheads } = context;
	const route = routes[routeIndex];
	const { path } = route;
	const isBefore = movedIndex < jogIndex;
	const partnerIndex = isBefore ? jogIndex + 1 : jogIndex - 1;
	const isVertical = isSameCoordinate(
		path[movedIndex].x,
		path[movedIndex + 1].x,
	);
	const segmentOn = (
		segmentPath: readonly Point[],
		segmentIndex: number,
	): SegmentOnPath => ({ route, routeIndex, path: segmentPath, segmentIndex });
	const moved = toStretch(segmentOn(path, movedIndex), isVertical);
	const coordinate = acrossOf(path[partnerIndex], isVertical);

	const farIndex = isBefore ? movedIndex - 1 : movedIndex + 1;
	const beyondIndex = isBefore ? farIndex - 1 : farIndex + 1;
	const hasFar = farIndex >= 0 && farIndex <= path.length - 2;
	let isFarClosed = false;
	if (hasFar) {
		const farAcross = acrossOf(
			path[isBefore ? farIndex : farIndex + 1],
			isVertical,
		);
		const newSide = signOf(coordinate - farAcross);
		if (newSide === 0) {
			if (
				beyondIndex < 0 ||
				beyondIndex > path.length - 2 ||
				runSignOf(path, beyondIndex, isVertical) !==
					runSignOf(path, movedIndex, isVertical)
			) {
				return undefined;
			}
			isFarClosed = true;
		} else if (newSide !== signOf(moved.position - farAcross)) {
			return undefined;
		}
	}

	const shifted = path.map((point, index) =>
		index === movedIndex || index === movedIndex + 1
			? withAcross(point, coordinate, isVertical)
			: point,
	);
	const dropped = new Set([jogIndex, jogIndex + 1]);
	if (isFarClosed) {
		dropped.add(farIndex);
		dropped.add(farIndex + 1);
	}
	const straightened = shifted.filter((_, index) => !dropped.has(index));
	const mergedIndex = isBefore && isFarClosed ? movedIndex - 2 : jogIndex - 1;
	const hasNewFar = hasFar && !isFarClosed;
	const newFarIndex = isBefore ? mergedIndex - 1 : mergedIndex + 1;
	const newBeyondIndex = isBefore ? mergedIndex - 2 : mergedIndex + 2;

	if (
		!keepsSpacing(
			{
				...moved,
				position: coordinate,
				sideKeys: listStubEnds(segmentOn(straightened, mergedIndex)).map(
					({ sideKey }) => sideKey,
				),
			},
			moved,
			isVertical,
			context,
			{ routeIndex, path: straightened, skipped: new Set([mergedIndex]) },
			stretchCache,
		)
	) {
		return undefined;
	}
	if (
		hasNewFar &&
		!keepsSpacing(
			toStretch(segmentOn(straightened, newFarIndex), !isVertical),
			toStretch(segmentOn(path, farIndex), !isVertical),
			!isVertical,
			context,
			{ routeIndex, path: straightened, skipped: new Set([newFarIndex]) },
			stretchCache,
		)
	) {
		return undefined;
	}
	// Looks at every box and arrowhead, so it is asked of the few moves left.
	if (
		!isInChannel(
			coordinate,
			moved.position,
			calcSegmentChannel({
				route,
				segmentIndex: movedIndex,
				position: moved.position,
				from: moved.from,
				to: moved.to,
				borders,
				isVertical,
				clearance: GAP_LANE_SPACING,
				arrowheads,
				arrowheadClearance: GAP_LANE_SPACING,
			}),
		)
	) {
		return undefined;
	}

	const crossingsBefore = countPieceCrossings(
		[movedIndex, jogIndex, ...(hasFar ? [farIndex] : [])].map(
			(index) => [path[index], path[index + 1]] as const,
		),
		routes,
		{
			routeIndex,
			path,
			skipped: new Set([
				movedIndex,
				jogIndex,
				partnerIndex,
				farIndex,
				beyondIndex,
			]),
		},
	);
	const crossingsAfter = countPieceCrossings(
		[
			[shifted[movedIndex], shifted[movedIndex + 1]],
			...(hasNewFar
				? [[straightened[newFarIndex], straightened[newFarIndex + 1]] as const]
				: []),
		],
		routes,
		{
			routeIndex,
			path: straightened,
			skipped: new Set(
				hasNewFar ? [mergedIndex, newFarIndex, newBeyondIndex] : [mergedIndex],
			),
		},
	);
	return crossingsAfter > crossingsBefore ? undefined : straightened;
};

const isAt = (point: Point, other: Point): boolean =>
	point.x === other.x && point.y === other.y;

/** A jog as listed at the start of a walk, its segment by its two points. */
type ListedJog = {
	routeIndex: number;
	length: number;
	start: Point;
	end: Point;
};

/**
 * Remove the jogs of `routes` (see measureJog) but the drawn ones, where a move is
 * allowed (see straightenJog). Each walk lists every jog and takes them by length, then
 * route, then lower x and lower y, each one still standing removed at once; the walks
 * repeat until one removes none. Of the segments either side of a jog, the shorter moves
 * first, the one with the lower coordinate on equal lengths, and the other when that
 * move is not allowed. The arrowheads are walls where `context` has them, also one
 * whose stub a move has since taken along. Past `limits.straighteningSegments` the jogs
 * still to come stay.
 */
export const straightenJogs = (context: NudgeContext): void => {
	const { routes, limits } = context;
	const segmentCount = routes.reduce(
		(count, { path }) => count + path.length - 1,
		0,
	);
	let segmentsLeft = limits.straighteningSegments;
	const stretchCache = createStretchCache();
	let hasRemoved: boolean;
	do {
		hasRemoved = false;
		const jogs: ListedJog[] = [];
		routes.forEach(({ path, isDrawn }, routeIndex) => {
			if (isDrawn === true) {
				return;
			}
			for (let index = 1; index < path.length - 2; index += 1) {
				const length = measureJog(path, index);
				if (length !== undefined) {
					jogs.push({
						routeIndex,
						length,
						start: { ...path[index] },
						end: { ...path[index + 1] },
					});
				}
			}
		});
		const lowOf = ({ start, end }: ListedJog, isX: boolean): number =>
			isX ? Math.min(start.x, end.x) : Math.min(start.y, end.y);
		jogs.sort(
			(a, b) =>
				a.length - b.length ||
				a.routeIndex - b.routeIndex ||
				lowOf(a, true) - lowOf(b, true) ||
				lowOf(a, false) - lowOf(b, false),
		);
		for (const { routeIndex, start, end } of jogs) {
			const { path } = routes[routeIndex];
			const jogIndex = path.findIndex(
				(point, index) =>
					index < path.length - 1 &&
					((isAt(point, start) && isAt(path[index + 1], end)) ||
						(isAt(point, end) && isAt(path[index + 1], start))) &&
					measureJog(path, index) !== undefined,
			);
			if (jogIndex === -1) {
				continue;
			}
			segmentsLeft -= segmentCount;
			if (segmentsLeft < 0) {
				return;
			}
			const isVertical = isSameCoordinate(
				path[jogIndex - 1].x,
				path[jogIndex].x,
			);
			const lengthOf = (index: number): number =>
				Math.abs(
					alongOf(path[index + 1], isVertical) -
						alongOf(path[index], isVertical),
				);
			const [before, after] = [jogIndex - 1, jogIndex + 1];
			const isBeforeFirst = isSameCoordinate(lengthOf(before), lengthOf(after))
				? acrossOf(path[before], isVertical) < acrossOf(path[after], isVertical)
				: lengthOf(before) < lengthOf(after);
			for (const movedIndex of isBeforeFirst
				? [before, after]
				: [after, before]) {
				const straightened = straightenJog(
					context,
					routeIndex,
					jogIndex,
					movedIndex,
					stretchCache,
				);
				if (straightened !== undefined) {
					path.splice(0, path.length, ...straightened);
					dropStretches(stretchCache, routeIndex);
					hasRemoved = true;
					break;
				}
			}
		}
	} while (hasRemoved);
};
