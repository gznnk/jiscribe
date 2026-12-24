import { LAYOUT_SIDES } from "./layoutSides";
import type { LayoutArrowhead, LayoutEdgeAnchor, LayoutEndTie } from "./types";

/** What an edge says of its two ends: where one is tied, and the arrowhead drawn at it. */
export type EdgeEnds = {
	/** Left out, the source end is free to sit where the layout puts it. */
	sourceTie?: LayoutEndTie;
	/** Left out, the target end is. */
	targetTie?: LayoutEndTie;
	/** Left out for none, or for one nothing has to keep off. */
	sourceArrowhead?: LayoutArrowhead;
	/** The same at the target end. */
	targetArrowhead?: LayoutArrowhead;
};

/** Whether either end of the edge is tied to a place of its node. */
export const hasTiedEnd = ({
	sourceTie,
	targetTie,
}: Pick<EdgeEnds, "sourceTie" | "targetTie">): boolean =>
	sourceTie !== undefined || targetTie !== undefined;

/** Where an end sits on its node, with the arrowhead drawn there; left out for none. */
export type SeatedEnd = LayoutEdgeAnchor & { arrowhead?: LayoutArrowhead };

/** Every spot a tied end may sit at: one on each side its tie gives; none for a free end. */
export const listTiedSpots = (
	tie: LayoutEndTie | undefined,
	arrowhead: LayoutArrowhead | undefined,
): SeatedEnd[] =>
	LAYOUT_SIDES.flatMap((side) => {
		const t = tie?.[side];
		return t === undefined ? [] : [{ side, t, arrowhead }];
	});

/**
 * Refuse a tie that gives no side or a ratio that is not a finite number within 0..1, and
 * an arrowhead whose size is not finite numbers of 0 or more.
 *
 * @param subject - What the ends are of, as the error names it: "edge a"
 */
export const requireEdgeEnds = (ends: EdgeEnds, subject: string): void => {
	for (const name of ["sourceTie", "targetTie"] as const) {
		const tie = ends[name];
		if (tie === undefined) {
			continue;
		}
		const spots = listTiedSpots(tie, undefined);
		if (spots.length === 0) {
			throw new Error(`${subject} has a ${name} that gives no side`);
		}
		for (const { side, t } of spots) {
			if (!(t >= 0 && t <= 1)) {
				throw new Error(
					`${subject} has a ${name}.${side} that is not within 0..1: ${t}`,
				);
			}
		}
	}
	for (const name of ["sourceArrowhead", "targetArrowhead"] as const) {
		const arrowhead = ends[name];
		if (arrowhead === undefined) {
			continue;
		}
		for (const measure of ["length", "halfWidth"] as const) {
			const size = arrowhead[measure];
			if (!(Number.isFinite(size) && size >= 0)) {
				throw new Error(
					`${subject} has a ${name}.${measure} that is not a finite number of 0 or more: ${size}`,
				);
			}
		}
	}
};
