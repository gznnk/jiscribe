import { convertRectToBoundingBox, doRectsOverlap } from "@jiscribe/geometry";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LayoutEndTie } from "../../shared/types";
import { EDGE_ROUTE_MARGIN } from "../edgeRoutingCosts";
import { listContendedSideKeys, listEndCandidates } from "../endCandidates";
import {
	EdgeRouter,
	type Obstacle,
	type PreparedEdge,
} from "../search/EdgeRouter";
import type * as recentlyUsed from "../search/RecentlyUsed";
import type * as routeGraph from "../search/RouteGraph";
import { buildRouteGraph } from "../search/RouteGraph";
import { createRouteLines, toGridLines } from "../search/RouteGrid";
import { collectOrigins } from "../search/routeOrigins";
import type {
	DrawnPath,
	RoutableEdge,
	RoutableNode,
	RoutedEdge,
} from "../types";

/** How many states a router's graphs may have to be kept, in place of what it sets, where set. */
const kept = vi.hoisted((): { stateLimit?: number } => ({}));

vi.mock("../search/RecentlyUsed", async (importOriginal) => {
	const { RecentlyUsed } = await importOriginal<typeof recentlyUsed>();
	return {
		RecentlyUsed: class<Value> extends RecentlyUsed<Value> {
			constructor(sizeLimit: number) {
				super(kept.stateLimit ?? sizeLimit);
			}
		},
	};
});

vi.mock("../search/RouteGraph", async (importOriginal) => {
	const original = await importOriginal<typeof routeGraph>();
	return {
		...original,
		buildRouteGraph: vi.fn<typeof original.buildRouteGraph>(
			original.buildRouteGraph,
		),
	};
});

const box = (id: string, x: number, y: number, width = 60, height = 40) => ({
	id,
	bounds: { x, y, width, height },
});

const edge = (
	id: string,
	sourceId: string,
	targetId: string,
	ends: Omit<RoutableEdge, "id" | "sourceId" | "targetId" | "label"> = {},
): RoutableEdge => ({
	id,
	sourceId,
	targetId,
	...ends,
});

/**
 * The edges prepared as routeEdgesAroundNodes prepares them, keyed by id, and a maker
 * of routers on lines of their own: a router counts its routes onto its lines, so two
 * routers cannot share them. No caption or border.
 */
const prepareScene = (
	nodes: readonly RoutableNode[],
	edges: readonly RoutableEdge[],
	drawnPaths: readonly DrawnPath[] = [],
): {
	prepared: Map<string, PreparedEdge>;
	/**
	 * @param known - The edges it is told of; all of them by default
	 * @param buildWorkLimit - None by default
	 */
	createRouter: (
		known?: readonly PreparedEdge[],
		buildWorkLimit?: number,
	) => EdgeRouter;
} => {
	const nodeById = new Map(nodes.map((node) => [node.id, node]));
	const obstacles: Obstacle[] = nodes.map((node, index) => ({
		index,
		rect: node.bounds,
		box: convertRectToBoundingBox(node.bounds),
		ownerId: node.id,
		isLabel: false,
	}));
	const ends = edges.map((routable) => ({
		routable,
		source: nodeById.get(routable.sourceId) as RoutableNode,
		target: nodeById.get(routable.targetId) as RoutableNode,
	}));
	const contendedSideKeys = listContendedSideKeys(ends);
	const prepared = new Map<string, PreparedEdge>();
	for (const { routable, source, target } of ends) {
		const excluded = obstacles.filter(
			({ ownerId, rect }) =>
				ownerId !== source.id &&
				ownerId !== target.id &&
				(doRectsOverlap(rect, source.bounds) ||
					doRectsOverlap(rect, target.bounds)),
		);
		const excludedSet = new Set(excluded);
		prepared.set(routable.id, {
			edge: routable,
			sourceNode: source,
			targetNode: target,
			sourceBox: convertRectToBoundingBox(source.bounds),
			targetBox: convertRectToBoundingBox(target.bounds),
			excluded,
			sources: listEndCandidates(
				source,
				target,
				obstacles,
				excludedSet,
				[],
				contendedSideKeys,
				{ tie: routable.sourceTie, arrowhead: routable.sourceArrowhead },
			),
			targets: listEndCandidates(
				target,
				source,
				obstacles,
				excludedSet,
				[],
				contendedSideKeys,
				{ tie: routable.targetTie, arrowhead: routable.targetArrowhead },
			),
		});
	}
	const { origins, xs, ys } = collectOrigins(
		obstacles,
		[],
		[...prepared.values()],
		drawnPaths,
	);
	return {
		prepared,
		createRouter: (known = [...prepared.values()], buildWorkLimit = Infinity) =>
			new EdgeRouter(
				createRouteLines(
					toGridLines(xs),
					toGridLines(ys),
					[],
					EDGE_ROUTE_MARGIN,
				),
				obstacles,
				origins,
				known,
				buildWorkLimit,
			),
	};
};

describe("EdgeRouter", () => {
	it("cuts a route back over its own stubs short for a tied end, and leaves a free one's", () => {
		// Only the left sides are open, and a path drawn round them at the stubs' tips, 48
		// out, makes the margin's line, 30 out, the cheapest to go down along.
		const drawn = [
			{ x: 0, y: 25 },
			{ x: -48, y: 25 },
			{ x: -48, y: 275 },
			{ x: 0, y: 275 },
		];
		const nodes = [
			box("a", 0, 0, 100, 100),
			box("between", 0, 100, 100, 100),
			box("b", 0, 200, 100, 100),
			box("above", 0, -40, 100, 40),
			box("below", 0, 300, 100, 40),
			box("beside", 100, -40, 40, 380),
			// Their middles, at y 48 and 252, give the lines the way back over a stub takes.
			box("near a", -900, 28, 40, 40),
			box("near b", -900, 232, 40, 40),
		];
		const routeWith = (tie?: LayoutEndTie) => {
			const arrowhead = { length: 40, halfWidth: 9 };
			const { prepared, createRouter } = prepareScene(
				nodes,
				[
					edge("e", "a", "b", {
						sourceTie: tie,
						targetTie: tie,
						sourceArrowhead: arrowhead,
						targetArrowhead: arrowhead,
					}),
				],
				[{ points: drawn }],
			);
			const router = createRouter();
			router.drawPath(drawn);
			return router.route(prepared.get("e") as PreparedEdge)?.points;
		};

		expect(routeWith()).toEqual([
			{ x: -48, y: 50 },
			{ x: -48, y: 48 },
			{ x: -30, y: 48 },
			{ x: -30, y: 252 },
			{ x: -48, y: 252 },
			{ x: -48, y: 250 },
		]);
		expect(routeWith({ left: 0.5 })).toEqual([
			{ x: -30, y: 50 },
			{ x: -30, y: 250 },
		]);
	});

	it("finds the same route, for as much work counted, on the lines its first search reaches over as on all of them", () => {
		// The arrowheads put the stubs' tips past the window of the first search.
		const arrowhead = { length: 190, halfWidth: 9 };
		const tie = { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5 };
		const { prepared, createRouter } = prepareScene(
			[
				box("a", 0, 0, 100, 100),
				box("b", 60, 240, 100, 100),
				box("far", -340, 220, 20, 20),
			],
			[
				edge("e", "a", "b", {
					sourceTie: tie,
					targetTie: tie,
					sourceArrowhead: arrowhead,
					targetArrowhead: arrowhead,
				}),
			],
		);
		const toRoute = prepared.get("e") as PreparedEdge;
		const onItsLines = createRouter();
		const onAllLines = createRouter([]);

		expect(onItsLines.route(toRoute)).toEqual(onAllLines.route(toRoute));
		expect(onItsLines.workCount).toBe(onAllLines.workCount);
	});

	describe("with more graphs than it may keep", () => {
		afterEach(() => {
			kept.stateLimit = undefined;
		});

		it("keeps as many as fit by the lines each reaches over, and counts the work as if each reached over all", () => {
			// Two pairs far apart both ways, so either graph reaches over a quarter of the
			// whole; the box over c is an obstacle to "near" alone.
			const { prepared, createRouter } = prepareScene(
				[
					box("a", 0, 0),
					box("b", 200, 0),
					box("c", 3000, 3000),
					box("over c", 3020, 3010, 20, 20),
					box("d", 3200, 3000),
				],
				[edge("near", "a", "b"), edge("far", "c", "d")],
			);
			const near = prepared.get("near") as PreparedEdge;
			const far = prepared.get("far") as PreparedEdge;
			const countBuilt = (router: EdgeRouter): number =>
				router.workCount - router.searchedStateCount;
			const roomy = createRouter();
			roomy.route(near);
			const nearCount = countBuilt(roomy);
			roomy.route(far);
			const farCount = countBuilt(roomy) - nearCount;

			kept.stateLimit = Math.max(nearCount, farCount);
			const tight = createRouter();
			vi.mocked(buildRouteGraph).mockClear();
			tight.route(near);
			tight.route(far);
			tight.reroute(near);

			expect(buildRouteGraph).toHaveBeenCalledTimes(2);
			expect(countBuilt(tight)).toBe(nearCount + farCount + nearCount);
		});
	});

	describe("once building its graphs has come to the limit", () => {
		// "around" goes round m above or below, across the way of "down" when above; the
		// box over m is an obstacle to "around" alone.
		const { prepared, createRouter } = prepareScene(
			[
				box("a", 0, 0),
				box("b", 300, 0),
				box("u", 150, -180),
				box("m", 150, 0),
				box("over m", 170, 10, 20, 20),
				box("p", -150, 0),
			],
			[
				edge("around", "a", "b"),
				edge("down", "u", "m"),
				edge("detour", "p", "m"),
			],
		);
		const around = prepared.get("around") as PreparedEdge;
		const down = prepared.get("down") as PreparedEdge;
		const detour = prepared.get("detour") as PreparedEdge;

		afterEach(() => {
			kept.stateLimit = undefined;
		});

		it("routes the edges whose graph is at hand, and none that needs another", () => {
			const limited = createRouter(undefined, 1);
			const unlimited = createRouter();

			expect(limited.route(down)).toEqual(unlimited.route(down));
			expect(limited.route(around)).toBeUndefined();
			expect(limited.route(detour)).toEqual(unlimited.route(detour));
		});

		it("leaves an edge the route it has where its graph is no longer at hand", () => {
			// Each graph is dropped for the next one.
			kept.stateLimit = 1;
			const routeBoth = (buildWorkLimit: number) => {
				const router = createRouter(undefined, buildWorkLimit);
				return { router, routed: [router.route(around), router.route(down)] };
			};
			// Just enough for the two graphs.
			let buildWorkLimit = 1;
			while (routeBoth(buildWorkLimit).routed[1] === undefined) {
				buildWorkLimit += 100;
			}
			const { router: limited, routed } = routeBoth(buildWorkLimit);
			const { router: unlimited } = routeBoth(Infinity);

			expect(routeBoth(Infinity).router.reroute(around)).not.toEqual(routed[0]);
			expect(limited.reroute(around)).toBeUndefined();
			// It is still drawn where it was, in the way of "detour".
			expect(limited.route(detour)).toEqual(unlimited.route(detour));
		});
	});

	describe("reroute", () => {
		// m stands between a and b, u straight above it: "around" goes round m above or
		// below, "down" runs straight from u into m, and "detour" comes from p, left of a,
		// over a into m's top.
		const nodes = [
			box("a", 0, 0),
			box("b", 300, 0),
			// Far enough above m that m's top stub, which "detour" ends on, stays one
			// margin long and so on the line "around" first ran along.
			box("u", 150, -180),
			box("m", 150, 0),
			box("p", -150, 0),
		];
		const { prepared, createRouter } = prepareScene(nodes, [
			edge("around", "a", "b"),
			edge("down", "u", "m"),
			edge("detour", "p", "m"),
		]);
		const around = prepared.get("around") as PreparedEdge;
		const down = prepared.get("down") as PreparedEdge;
		const detour = prepared.get("detour") as PreparedEdge;

		it("finds against the routes after it what routing it after them finds", () => {
			const rerouting = createRouter();
			const before = rerouting.route(around);
			const downAfter = rerouting.route(down);
			const rerouted = rerouting.reroute(around);
			const ordered = createRouter();
			const downFirst = ordered.route(down);
			const aroundAfter = ordered.route(around);

			expect(downAfter).toEqual(downFirst);
			expect(rerouted).toEqual(aroundAfter);
			// Routed first, it went over m, where "down" then crossed it.
			expect(rerouted).not.toEqual(before);
		});

		it("routes an edge that has no route yet as route does", () => {
			expect(createRouter().reroute(around)).toEqual(
				createRouter().route(around),
			);
		});

		it("leaves nothing of the route taken back on the lines", () => {
			const rerouting = createRouter();
			const before = rerouting.route(around) as RoutedEdge;
			rerouting.route(down);
			rerouting.reroute(around);
			const ordered = createRouter();
			ordered.route(down);
			ordered.route(around);

			const detourAfter = ordered.route(detour) as RoutedEdge;
			expect(rerouting.route(detour)).toEqual(detourAfter);
			// It runs where "around" first ran, over a.
			expect(detourAfter.points.map(({ y }) => y)).toContain(
				before.points[0].y,
			);
		});
	});

	describe("isOvertaken", () => {
		// As above: "around" routed first goes over m, where "down" then crosses it.
		const nodes = [
			box("a", 0, 0),
			box("b", 300, 0),
			box("u", 150, -120),
			box("m", 150, 0),
			box("far", 0, 400),
			box("off", 300, 400),
		];
		const { prepared, createRouter } = prepareScene(nodes, [
			edge("around", "a", "b"),
			edge("down", "u", "m"),
			edge("apart", "far", "off"),
		]);
		const around = prepared.get("around") as PreparedEdge;
		const down = prepared.get("down") as PreparedEdge;
		const apart = prepared.get("apart") as PreparedEdge;

		it("holds for an edge a later route crosses, not for the later one nor one apart", () => {
			const router = createRouter();
			router.route(around);
			router.route(apart);

			expect(router.isOvertaken(around.edge)).toBe(false);

			router.route(down);

			expect(router.isOvertaken(around.edge)).toBe(true);
			expect(router.isOvertaken(down.edge)).toBe(false);
			expect(router.isOvertaken(apart.edge)).toBe(false);
		});

		it("holds no longer once the edge is routed again, clear of the other", () => {
			const router = createRouter();
			router.route(around);
			router.route(down);
			router.reroute(around);

			expect(router.isOvertaken(around.edge)).toBe(false);
			expect(router.isOvertaken(down.edge)).toBe(false);
		});

		it("is not raised by a route found again where it was", () => {
			// "across" runs straight from a to b and "through" straight down from u to
			// d, crossing it; any way round u or d costs more than the crossing, so
			// "across" routed again comes out where it was, still crossing "through".
			const crossing = prepareScene(
				[
					box("a", 0, 0),
					box("b", 300, 0),
					box("u", 150, -150),
					box("d", 150, 150),
				],
				[edge("across", "a", "b"), edge("through", "u", "d")],
			);
			const across = crossing.prepared.get("across") as PreparedEdge;
			const through = crossing.prepared.get("through") as PreparedEdge;
			const router = crossing.createRouter();
			const before = router.route(across);
			router.route(through);

			expect(router.isOvertaken(across.edge)).toBe(true);
			expect(router.reroute(across)).toEqual(before);
			expect(router.isOvertaken(across.edge)).toBe(false);
			expect(router.isOvertaken(through.edge)).toBe(false);
		});

		it("is false for an edge with no route", () => {
			expect(createRouter().isOvertaken(around.edge)).toBe(false);
		});
	});
});
