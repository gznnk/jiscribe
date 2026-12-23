import type { Point } from "@jiscribe/geometry";

import type { DagreResult } from "./runDagre";

/**
 * The layout moved so that the top-left of its boxes and containers is (0, 0), whatever
 * margin dagre's ranking left beside them, so the caller works in one known coordinate
 * frame. A visual margin may reach past it.
 */
export const pinToOrigin = (placed: DagreResult): DagreResult => {
	let originX = Infinity;
	let originY = Infinity;
	for (const { bounds } of [...placed.nodes, ...placed.containers]) {
		originX = Math.min(originX, bounds.x);
		originY = Math.min(originY, bounds.y);
	}
	const toOrigin = <P extends Point>(point: P): P => ({
		...point,
		x: point.x - originX,
		y: point.y - originY,
	});
	return {
		...placed,
		nodes: placed.nodes.map(({ id, bounds }) => ({
			id,
			bounds: toOrigin(bounds),
		})),
		containers: placed.containers.map((container) => ({
			...container,
			bounds: toOrigin(container.bounds),
		})),
		edges: placed.edges.map((dagreEdge) => ({
			...dagreEdge,
			points: dagreEdge.points.map(toOrigin),
		})),
	};
};
