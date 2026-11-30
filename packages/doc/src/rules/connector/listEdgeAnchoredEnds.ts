import { toEquivalentEdgeAnchor } from "./toEquivalentEdgeAnchor";
import type {
	EdgeAnchorSide,
	EndpointRef,
} from "../../model/objects/types/EndpointRef";

/** An end of a connector standing at a position along one side of its owner. */
export type EdgeAnchoredEnd = {
	ownerId: string;
	side: EdgeAnchorSide;
	/** Position along the side, 0..1; see `EdgeAnchorSpec`. */
	t: number;
};

/**
 * The ends of `connectors` standing at a position along a side of their owner (an
 * edge anchor, or a built-in edge midpoint as `t` 0.5; see toEquivalentEdgeAnchor),
 * source before target, connector by connector.
 *
 * @param connectors Anything carrying a `source` and a `target`, doc or state; an end
 *   with no owner, on the centre, or on a declared connect point is left out
 */
export const listEdgeAnchoredEnds = (
	connectors: readonly { source: EndpointRef; target: EndpointRef }[],
): EdgeAnchoredEnd[] => {
	const ends: EdgeAnchoredEnd[] = [];
	for (const { source, target } of connectors) {
		for (const endpoint of [source, target]) {
			const ownerId = endpoint.owner?.id;
			const edgeAnchor = toEquivalentEdgeAnchor(endpoint.anchor);
			if (ownerId !== undefined && edgeAnchor !== null) {
				ends.push({ ownerId, side: edgeAnchor.side, t: edgeAnchor.t });
			}
		}
	}
	return ends;
};
