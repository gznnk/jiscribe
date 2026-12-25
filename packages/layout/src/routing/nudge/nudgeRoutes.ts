import type { BoundingBox } from "@jiscribe/geometry";

import { collectArrowheads, moveOffArrowheads } from "./arrowheads";
import { calcEndGaps } from "./routeEnds";
import type {
	NudgeContext,
	NudgingLimits,
	RouteToNudge,
} from "./routeSegments";
import { nudgeAlong } from "./spreadSegments";
import { straightenJogs } from "./straightenJogs";
import { ARROWHEAD_CLEARANCE } from "../../shared/edgeSpacing";

/**
 * About a second's worth of the first for one group, two of the second, and some four
 * seconds' of the last. A hundred and fifty lines ending on one box can pass the first, three
 * hundred the other two; 200 boxes placed by hand with 400 edges take over half of the last.
 */
const NUDGING_LIMITS: NudgingLimits = {
	remadeOrderPairs: 10_000_000,
	solverConstraints: 50_000_000,
	straighteningSegments: 1_000_000_000,
};

/**
 * Spread apart routes that run on top of one another or close alongside ("nudging",
 * as in Wybrow, Marriott & Stuckey 2009): every segment moves sideways, its two
 * neighbours stretching or shrinking to keep the route right-angled, so parallel
 * segments sharing a stretch stand GAP_LANE_SPACING apart, ordered so routes
 * running together do not cross needlessly. A route's first and last segments (its
 * stubs) move too, each end point sliding along its box side within the end's slide,
 * so the ends sharing a side stand up to EDGE_END_SPACING apart, as far as
 * their slides leave room for. A group of segments with too little room is spread as
 * far as whole px down to LEAST_LANE_SPACING allow, its ends squeezing before its
 * lanes do; a conflicting pair with no room to part at all is kept as it stands,
 * holding back none of the others. The vertical segments move first, then the
 * horizontal ones on the routes as that left them.
 *
 * An end's arrowhead is a wall to the segments that would cross it, those of its own
 * route too: before each pass, a segment crossing one is moved on past it where there is
 * room (see moveOffArrowheads). The spreading keeps ARROWHEAD_CLEARANCE off them; where
 * there are any, both passes are made once more at half of that, for the segments that
 * found too little room between them or have more now that the others have moved. A drawn
 * path stays as it is, the others keeping their distance to it.
 *
 * Last, a jog (a segment between two parallel ones running the same way), of any
 * length, is taken out where one of the two can move onto the other's line without
 * coming nearer than GAP_LANE_SPACING to a box, a border's side or another
 * segment alongside (than their end gap, for two ends of one side), unless it
 * already ran nearer, and without crossing more segments; its points go, and the two
 * segments merge. An end point moved for it stays on its box side, within its slide.
 *
 * A segment that moves lands on a whole px, or on the exact coordinate of the segment
 * it merges with; one that does not keeps its coordinate exactly.
 *
 * Past `limits`, more conflicts are kept as they stand than have to be, segments are
 * spread further from where they ran, or longer jogs stay.
 *
 * @param routes - In the edges' input order, which breaks ties; each path is
 *   rewritten in place and may lose points, but never its first or last
 * @param borders - Frames whose sides no segment moves across, as walls
 * @param limits - NUDGING_LIMITS outside the tests
 */
export const nudgeRoutes = (
	routes: readonly RouteToNudge[],
	borders: readonly BoundingBox[],
	limits: NudgingLimits = NUDGING_LIMITS,
): void => {
	const endGaps = calcEndGaps(routes);
	/** The routes as they stand now, an end that slid taking its arrowhead with it. */
	const readContext = (): NudgeContext => ({
		routes,
		borders,
		endGaps,
		arrowheads: collectArrowheads(routes),
		limits,
	});
	const clearances =
		readContext().arrowheads.length === 0
			? [ARROWHEAD_CLEARANCE]
			: [ARROWHEAD_CLEARANCE, ARROWHEAD_CLEARANCE / 2];
	for (const arrowheadClearance of clearances) {
		for (const isVertical of [true, false]) {
			const pass = { ...readContext(), isVertical };
			moveOffArrowheads(pass);
			nudgeAlong(pass, arrowheadClearance);
		}
	}
	straightenJogs(readContext());
};
