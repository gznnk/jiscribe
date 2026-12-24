import {
	type NudgePass,
	type RouteSegment,
	type RouteToNudge,
	acrossOf,
	alongOf,
	calcOverlap,
} from "./routeSegments";
import { isSameCoordinate } from "../../shared/coordinate";

/** One end of a run: the point it arrives at, and the way on along its route. */
type RunEnd = {
	route: RouteToNudge;
	/** The index into the route's path of the point the run arrives at. */
	pointIndex: number;
	/** Which way along the path the route goes on past that point: 1 forward, -1 back. */
	step: 1 | -1;
};

const isRouteEnd = ({ route: { path }, pointIndex, step }: RunEnd): boolean =>
	pointIndex + step < 0 || pointIndex + step >= path.length;

/** The side, -1 or 1 across the run, the route turns to at the run's end. */
const turnOf = (
	{ route: { path }, pointIndex, step }: RunEnd,
	isVertical: boolean,
): number =>
	Math.sign(
		acrossOf(path[pointIndex + step], isVertical) -
			acrossOf(path[pointIndex], isVertical),
	);

const nextRunEnd = ({ route, pointIndex, step }: RunEnd): RunEnd => ({
	route,
	pointIndex: pointIndex + step,
	step,
});

/** Whether the route goes straight on from the run to a fixed end (see RouteEnd.isFixed). */
const leadsToFixedEnd = ({
	route: { path, source, target },
	pointIndex,
	step,
}: RunEnd): boolean =>
	[
		{ end: source, endIndex: 0 },
		{ end: target, endIndex: path.length - 1 },
	].some(
		({ end: { isFixed }, endIndex }) =>
			isFixed === true && pointIndex + step === endIndex,
	);

/**
 * Whether two runs turn away from each other at one coordinate, each onto the stub of a
 * fixed end: in the wrong order the stubs lie on one another, and nothing after the
 * spreading parts them.
 */
const partOntoFixedStubs = (
	a: RunEnd,
	b: RunEnd,
	isVertical: boolean,
): boolean =>
	leadsToFixedEnd(a) &&
	leadsToFixedEnd(b) &&
	turnOf(a, isVertical) !== turnOf(b, isVertical) &&
	isSameCoordinate(
		alongOf(a.route.path[a.pointIndex], isVertical),
		alongOf(b.route.path[b.pointIndex], isVertical),
	);

/**
 * Which side of b's run a's should lie on, as one end of the stretch they share
 * decides it (`direction` -1 for the low end, 1 for the high): the run that turns
 * first goes on the side it turns to, and two turning together toward one side are
 * followed on along the path they share until they part. 0 when it decides nothing,
 * for an end reached at a route's end.
 *
 * @param a - The end of a's run on that side of the shared stretch, at it or beyond
 * @param b - The same for b
 * @returns 1 for a on the high side, -1 for the low, 0 for no preference
 */
const judgeEnd = (
	a: RunEnd,
	b: RunEnd,
	isVertical: boolean,
	direction: number,
): number => {
	const alongA = alongOf(a.route.path[a.pointIndex], isVertical);
	const alongB = alongOf(b.route.path[b.pointIndex], isVertical);
	if (!isSameCoordinate(alongA, alongB)) {
		if ((alongA - alongB) * direction < 0) {
			return isRouteEnd(a) ? 0 : turnOf(a, isVertical);
		}
		return isRouteEnd(b) ? 0 : -turnOf(b, isVertical);
	}
	if (isRouteEnd(a) || isRouteEnd(b)) {
		return 0;
	}
	const turn = turnOf(a, isVertical);
	if (turn !== turnOf(b, isVertical)) {
		return turn;
	}
	// The one whose next run lies nearer this stretch turns inside the other.
	const onward = judgeEnd(nextRunEnd(a), nextRunEnd(b), !isVertical, turn);
	return onward === 0 ? 0 : -turn * onward * direction;
};

/** The ends of a segment's run, the one at its `from` first. */
const listRunEnds = (
	segment: RouteSegment,
	{ routes, isVertical }: NudgePass,
): { low: RunEnd; high: RunEnd } => {
	const route = routes[segment.routeIndex];
	const start: RunEnd = { route, pointIndex: segment.segmentIndex, step: -1 };
	const end: RunEnd = { route, pointIndex: segment.segmentIndex + 1, step: 1 };
	return alongOf(route.path[start.pointIndex], isVertical) <
		alongOf(route.path[end.pointIndex], isVertical)
		? { low: start, high: end }
		: { low: end, high: start };
};

/**
 * The order two conflicting segments should take so their routes do not cross where
 * they run together (Wybrow, Marriott & Stuckey 2009): each end of the stretch they
 * share has its say (see judgeEnd), and the low end's wins when they disagree, unless
 * the high end's alone keeps the routes' stubs off one another (see
 * partOntoFixedStubs). Two that only touch end to end are judged where they touch, by
 * their turns alone.
 *
 * @returns `side` is 1 for a on the high side of b, -1 for the low, 0 for no
 *   preference; `partsStubs` tells whether the other way round lays a stub of each on
 *   the other's
 */
export const decideOrder = (
	a: RouteSegment,
	b: RouteSegment,
	pass: NudgePass,
): { side: number; partsStubs: boolean } => {
	const { isVertical } = pass;
	const endsOfA = listRunEnds(a, pass);
	const endsOfB = listRunEnds(b, pass);
	const overlap = calcOverlap(a, b);
	if (!(overlap > 0) || isSameCoordinate(overlap, 0)) {
		const [endOfA, endOfB] =
			a.to < b.to ? [endsOfA.high, endsOfB.low] : [endsOfA.low, endsOfB.high];
		if (isRouteEnd(endOfA) || isRouteEnd(endOfB)) {
			return { side: 0, partsStubs: false };
		}
		const turn = turnOf(endOfA, isVertical);
		return {
			side: turn === turnOf(endOfB, isVertical) ? 0 : turn,
			partsStubs: partOntoFixedStubs(endOfA, endOfB, isVertical),
		};
	}
	const partsAtLow = partOntoFixedStubs(endsOfA.low, endsOfB.low, isVertical);
	const partsAtHigh = partOntoFixedStubs(
		endsOfA.high,
		endsOfB.high,
		isVertical,
	);
	const atLow =
		partsAtHigh && !partsAtLow
			? 0
			: judgeEnd(endsOfA.low, endsOfB.low, isVertical, -1);
	return {
		side:
			atLow !== 0 ? atLow : judgeEnd(endsOfA.high, endsOfB.high, isVertical, 1),
		partsStubs: partsAtLow || partsAtHigh,
	};
};
