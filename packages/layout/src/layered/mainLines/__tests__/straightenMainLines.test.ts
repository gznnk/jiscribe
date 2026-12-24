import type { Point, Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createLayoutAxis } from "../../../shared/LayoutAxis";
import type { LayoutDirection } from "../../../shared/LayoutDirection";
import { type DagreResult, runDagre } from "../../runDagre";
import type {
	LayoutGraphContainer,
	LayoutGraphEdge,
	LayoutGraphNode,
} from "../../types";
import { straightenMainLines } from "../straightenMainLines";

type Graph = {
	nodes: LayoutGraphNode[];
	edges: LayoutGraphEdge[];
	containers?: LayoutGraphContainer[];
};

const box = (id: string, rest: Partial<LayoutGraphNode> = {}) => ({
	id,
	width: 160,
	height: 80,
	...rest,
});

/** Edges written "a>b", which is also their id. */
const link = (edges: string): LayoutGraphEdge[] =>
	edges.split(" ").map((id) => {
		const [sourceId, targetId] = id.split(">");
		return { id, sourceId, targetId };
	});

/** A graph of equal boxes, each drawn where the edges first name it. */
const graphOf = (edges: string): Graph => {
	const links = link(edges);
	const ids = new Set(
		links.flatMap(({ sourceId, targetId }) => [sourceId, targetId]),
	);
	return { nodes: [...ids].map((id) => box(id)), edges: links };
};

/** A graph as dagre places it and as its main lines are then straightened. */
const straighten = (
	{ nodes, edges, containers = [] }: Graph,
	direction: LayoutDirection = "TB",
	nodeSpacing = 80,
) => {
	const axis = createLayoutAxis(direction);
	const placed = runDagre(
		nodes,
		edges,
		{ direction, nodeSpacing, rankSpacing: 80 },
		containers,
	);
	const straightened = straightenMainLines(placed, nodes, nodeSpacing, axis);
	/** Each box's centre across the ranks. */
	const readCentres = (result: DagreResult): Record<string, number> =>
		Object.fromEntries(
			result.nodes.map(({ id, bounds }) => [id, axis.acrossCentre(bounds)]),
		);
	return {
		axis,
		placed,
		straightened,
		placedCentres: readCentres(placed),
		centres: readCentres(straightened),
	};
};

const isInside = (inner: Rect, outer: Rect): boolean =>
	inner.x >= outer.x &&
	inner.y >= outer.y &&
	inner.x + inner.width <= outer.x + outer.width &&
	inner.y + inner.height <= outer.y + outer.height;

const isOverlapping = (a: Rect, b: Rect): boolean =>
	a.x < b.x + b.width &&
	b.x < a.x + a.width &&
	a.y < b.y + b.height &&
	b.y < a.y + a.height;

describe("straightenMainLines", () => {
	it.each(["TB", "BT", "LR", "RL"] as const)(
		"puts a main line's boxes and the points of its edges on one column, %s",
		(direction) => {
			const { axis, straightened, placedCentres, centres } = straighten(
				graphOf("a>b b>x b>c c>y c>d d>e"),
				direction,
			);

			expect(placedCentres.c).not.toBeCloseTo(placedCentres.b);
			for (const id of ["b", "c", "d", "e"]) {
				expect(centres[id]).toBeCloseTo(centres.a);
			}
			const mainLineEdges = straightened.edges.filter(
				({ isOnMainLine }) => isOnMainLine === true,
			);
			expect(mainLineEdges.map(({ edge }) => edge.id)).toEqual([
				"a>b",
				"b>c",
				"c>d",
				"d>e",
			]);
			for (const { points } of mainLineEdges) {
				// The first and the last lie on the boxes' borders, as dagre has them.
				const passingPoints = points.slice(1, -1);
				expect(passingPoints.length).toBeGreaterThan(0);
				for (const point of passingPoints) {
					expect(axis.across(point)).toBeCloseTo(centres.a);
				}
			}
		},
	);

	it("hands a drawing back as it is when nothing in it has a main line", () => {
		const { placed, straightened } = straighten(graphOf("a>b a>c d>e"));

		expect(straightened).toBe(placed);
	});

	it.each([
		["a>b b>c b>x c>d c>y", "alone"],
		["a>b b>c b>x c>d c>y d>e d>f y>z", "going on, one to more boxes"],
	])(
		"centres a box between the two ways the flow ends at, %s, those %s",
		(edges) => {
			const { centres } = straighten(graphOf(edges));

			expect(centres.b).toBeCloseTo(centres.a);
			expect(centres.c).toBeCloseTo(centres.a);
			expect(centres.c).toBeCloseTo((centres.d + centres.y) / 2);
		},
	);

	it.each([
		["one dagre has straight", "a>b b>c b>d c>e c>f c>d", "cf"],
		["one passing no box on its way", "a>b a>c b>d b>e c>f d>g c>d", "cf"],
		[
			"one beside a box that is moved again for it",
			"a>b a>c c>d d>e c>f d>g f>g",
			"de",
		],
		[
			"one beside lines with points of their own",
			"a>b a>c b>d c>e c>f e>g e>h c>g e>f",
			"eh",
		],
	])("keeps a side line straight: %s", (_, edges, [source, target]) => {
		const { centres } = straighten(graphOf(edges));

		expect(centres[target]).toBeCloseTo(centres[source]);
	});

	it("lines a side branch up with itself", () => {
		const { placedCentres, centres } = straighten(
			graphOf("a>b b>x b>c x>y c>z c>d d>e"),
		);

		expect(centres.d).toBeCloseTo(centres.b);
		expect(placedCentres.x).not.toBeCloseTo(centres.b);
		expect(centres.y).toBeCloseTo(centres.x);
	});

	it("keeps the shape of a part that has no main line beside one that has", () => {
		const { placedCentres, centres } = straighten(
			graphOf("p>q p>r q>s q>t r>u a>b b>x b>c c>y c>d d>e"),
		);

		expect(centres.c).toBeCloseTo(centres.b);
		for (const id of ["q", "r", "s", "t", "u"]) {
			expect(centres[id] - centres.p).toBeCloseTo(
				placedCentres[id] - placedCentres.p,
			);
		}
	});

	it("lines a part with no main line up anew when making room pushes it out of shape", () => {
		const graph = graphOf("a>b b>c c>d p>q p>r s>t s>u");
		const { placedCentres, centres } = straighten(
			{
				...graph,
				nodes: graph.nodes.map((node) =>
					"abcd".includes(node.id)
						? node
						: {
								...node,
								parentId: "pqr".includes(node.id) ? "first" : "second",
							},
				),
				// Across the ranks here, so making room for the title bands moves the parts.
				containers: [
					{ id: "first", titleHeight: 30 },
					{ id: "second", titleHeight: 30 },
				],
			},
			"LR",
		);

		for (const { p, q, r, s, t, u } of [placedCentres, centres]) {
			expect(p).toBeCloseTo((q + r) / 2);
			expect(s).toBeCloseTo((t + u) / 2);
		}
	});

	it.each(["TB", "BT", "LR", "RL"] as const)(
		"closes unconnected flows and boxes up to a flow its main line made narrower, %s",
		(direction) => {
			const graph = graphOf("a>b b>c c>d d>e a>v b>w c>x p>q q>r");
			const { axis, straightened, placedCentres, centres } = straighten(
				{ ...graph, nodes: [...graph.nodes, box("alone")] },
				direction,
			);
			const boxExtent = axis.acrossExtent(straightened.nodes[0].bounds);

			// Without closing up, dagre's place would stay, further than the gap from c.
			expect(placedCentres.p - centres.c).toBeGreaterThan(boxExtent + 80 + 1);
			expect(centres.r - centres.c).toBeCloseTo(boxExtent + 80);
			expect(centres.alone - centres.p).toBeCloseTo(boxExtent + 80);
			for (const id of ["b", "c", "d", "e"]) {
				expect(centres[id]).toBeCloseTo(centres.a);
			}
			for (const id of ["q", "r"]) {
				expect(centres[id]).toBeCloseTo(centres.p);
			}
		},
	);

	it.each([
		{ held: "abcdevwxpqr", previous: "c", next: "p", gap: 80 },
		{ held: "abcdevwx", previous: "frame", next: "p", gap: 50 },
		{ held: "pqr", previous: "frame", next: "v", gap: 50 },
	])(
		"closes $next up to $previous where a container holds $held",
		({ held, previous, next, gap }) => {
			const { nodes, edges } = graphOf("a>b b>c c>d d>e a>v b>w c>x p>q q>r");
			const { straightened } = straighten({
				nodes: nodes.map((node) =>
					held.includes(node.id) ? { ...node, parentId: "frame" } : node,
				),
				edges,
				containers: [{ id: "frame", titleHeight: 30 }],
			});
			const boundsOf = (searchedId: string): Rect =>
				[...straightened.nodes, ...straightened.containers].find(
					({ id }) => id === searchedId,
				)?.bounds as Rect;

			const { x, width } = boundsOf(previous);
			expect(boundsOf(next).x - x - width).toBeCloseTo(gap);
		},
	);

	it("takes a drawing to start where a container stands once closed in", () => {
		const { nodes, edges } = graphOf("a>b a>c c>d b>e e>f e>g");
		const { straightened } = straighten({
			nodes: [
				box("alone"),
				...nodes.map((node) =>
					"cde".includes(node.id) ? { ...node, parentId: "frame" } : node,
				),
			],
			edges,
			containers: [{ id: "frame", titleHeight: 0 }],
		});

		// Both stand at the start already, so nothing is moved away from the box alone.
		expect(straightened.nodes[0].bounds.x).toBeCloseTo(
			straightened.containers[0].bounds.x,
		);
	});

	it("puts boxes on one column by their own centres, whatever margins they carry", () => {
		const { straightened, centres } = straighten({
			nodes: [
				box("a"),
				box("b", { visualMargin: { right: 60 } }),
				box("x"),
				box("w"),
				box("c", { visualMargin: { left: 40 } }),
				box("d"),
			],
			edges: link("a>x a>b b>c b>w c>d"),
		});

		for (const id of ["b", "c", "d"]) {
			expect(centres[id]).toBeCloseTo(centres.a);
		}
		const [, b, x, w, c] = straightened.nodes.map(({ bounds }) => bounds);
		expect(x.x - (b.x + b.width)).toBeCloseTo(60 + 80);
		expect(c.x - (w.x + w.width)).toBeCloseTo(40 + 80);
	});

	it("keeps a label clear of the box it passes", () => {
		const graph = graphOf("a>b b>c c>d a>c b>x");
		const { straightened, centres } = straighten({
			...graph,
			edges: graph.edges.map((edge) =>
				edge.id === "a>c"
					? { ...edge, label: { width: 120, height: 20 } }
					: edge,
			),
		});

		const { points, labelIndex } = straightened.edges[3];
		const labelCentre = points[labelIndex as number].x;
		expect(centres.b).toBeCloseTo(centres.a);
		// Half of the box and of the label, and the mean of 80 and 20 between the two.
		expect(Math.abs(labelCentre - centres.b)).toBeCloseTo(80 + 60 + 50);
	});

	it.each([
		["before", "a>x a>b b>c c>d d>y d>e e>f"],
		["after", "a>b a>x b>c c>d d>e d>y e>f"],
	])(
		"runs a main line through containers and closes them in on what they hold, the other branches %s it",
		(_, edges) => {
			const graph = graphOf(edges);
			const { straightened, placedCentres, centres } = straighten({
				...graph,
				nodes: graph.nodes.map((node) =>
					["b", "c"].includes(node.id) ? { ...node, parentId: "inner" } : node,
				),
				// Along the ranks, so the title bands take nothing across them.
				containers: [
					{ id: "outer", titleHeight: 30 },
					{ id: "inner", titleHeight: 30, parentId: "outer" },
				],
			});

			expect(placedCentres.b).not.toBeCloseTo(placedCentres.a);
			for (const id of ["b", "c", "d", "e", "f"]) {
				expect(centres[id]).toBeCloseTo(centres.a);
			}
			const [outer, inner] = straightened.containers.map(
				({ bounds }) => bounds,
			);
			// The mean of 80 and 20 is left on either side of the boxes, and 20 between the frames.
			expect(inner.x).toBeCloseTo(centres.a - 80 - 50);
			expect(inner.width).toBeCloseTo(160 + 2 * 50);
			expect(outer.x).toBeCloseTo(inner.x - 20);
			expect(outer.width).toBeCloseTo(inner.width + 2 * 20);
		},
	);

	it("tells only the edges it got onto one column to be on a main line", () => {
		const graph = graphOf("a>b b>c b>d c>e");
		const { straightened, centres } = straighten({
			...graph,
			// The frame goes on beside c, so the line has to step out of it.
			nodes: graph.nodes.map((node) =>
				["b", "d"].includes(node.id) ? { ...node, parentId: "frame" } : node,
			),
			containers: [{ id: "frame" }],
		});

		expect(centres.b).toBeCloseTo(centres.a);
		expect(centres.c).not.toBeCloseTo(centres.b);
		expect(centres.e).toBeCloseTo(centres.c);
		expect(
			straightened.edges
				.filter(({ isOnMainLine }) => isOnMainLine === true)
				.map(({ edge }) => edge.id),
		).toEqual(["a>b", "c>e"]);
	});

	it.each(["LR", "RL"] as const)(
		"keeps a title band clear above a main line running past a taller box, %s",
		(direction) => {
			const { straightened, centres } = straighten(
				{
					nodes: [
						box("a", { height: 300 }),
						box("b", { parentId: "inner" }),
						box("c", { parentId: "outer" }),
						box("d"),
					],
					edges: link("a>b b>c c>d"),
					containers: [
						{ id: "outer", titleHeight: 30 },
						{ id: "inner", titleHeight: 40, parentId: "outer" },
					],
				},
				direction,
			);

			for (const id of ["b", "c", "d"]) {
				expect(centres[id]).toBeCloseTo(centres.a);
			}
			const [outer, inner] = straightened.containers;
			const topOf = (id: string): number => centres[id] - 80 / 2;
			expect(topOf("b") - inner.bounds.y).toBeCloseTo(40 + 50);
			expect(inner.bounds.y - outer.bounds.y).toBeGreaterThanOrEqual(30);
			expect(topOf("c") - outer.bounds.y).toBeGreaterThanOrEqual(30);
			// The room is made, so no later stage has to make it.
			expect(
				straightened.containers.map(({ titleHeight }) => titleHeight),
			).toEqual([0, 0]);
		},
	);

	it.each([
		["one flow", makeRandomGraph],
		["several, in shared containers", makeRandomFlows],
	])(
		"keeps dagre's ranks, their order and gaps, and what containers hold, whatever the graph, %s",
		(_, makeGraph) => {
			for (let seed = 1; seed <= 100; seed += 1) {
				const { direction, nodeSpacing, ...graph } = makeGraph(seed);
				const { axis, placed, straightened } = straighten(
					graph,
					direction,
					nodeSpacing,
				);
				const boundsById = new Map(
					[...straightened.nodes, ...straightened.containers].map(
						({ id, bounds }) => [id, bounds] as const,
					),
				);
				const boundsOf = (id: string): Rect => boundsById.get(id) as Rect;
				const pointsByEdge = new Map(
					straightened.edges.map(({ edge, points }) => [edge, points] as const),
				);

				const problems: string[] = [];
				for (const { id, bounds } of [...placed.nodes, ...placed.containers]) {
					if (axis.alongStart(boundsOf(id)) !== axis.alongStart(bounds)) {
						problems.push(`${id} is off its rank`);
					}
				}
				for (const items of placed.ranks) {
					const ids = items.flatMap((item) =>
						item.kind === "node" ? [item.id] : [],
					);
					ids.slice(1).forEach((id, index) => {
						const previous = boundsOf(ids[index]);
						const gap =
							axis.acrossStart(boundsOf(id)) -
							axis.acrossStart(previous) -
							axis.acrossExtent(previous);
						if (gap < nodeSpacing - 0.001) {
							problems.push(`${id} is ${gap}px after ${ids[index]}`);
						}
					});
					const spans = items.flatMap((item) => {
						if (item.kind === "node") {
							const bounds = boundsOf(item.id);
							const start = axis.acrossStart(bounds);
							return [
								{
									name: item.id,
									start,
									end: start + axis.acrossExtent(bounds),
								},
							];
						}
						if (item.kind === "route") {
							const across = axis.across(
								pointsByEdge.get(item.edge)?.[item.pointIndex] as Point,
							);
							return [{ name: item.edge.id, start: across, end: across }];
						}
						return [];
					});
					spans.slice(1).forEach(({ name, start }, index) => {
						if (start < spans[index].end - 0.001) {
							problems.push(`${name} runs over ${spans[index].name}`);
						}
					});
				}
				const parentById = new Map(
					[...graph.nodes, ...graph.containers].map(
						({ id, parentId }) => [id, parentId] as const,
					),
				);
				const isUnder = (id: string, containerId: string): boolean => {
					const parentId = parentById.get(id);
					return (
						parentId !== undefined &&
						(parentId === containerId || isUnder(parentId, containerId))
					);
				};
				for (const { id: containerId } of graph.containers) {
					for (const id of parentById.keys()) {
						if (isUnder(id, containerId)) {
							if (!isInside(boundsOf(id), boundsOf(containerId))) {
								problems.push(`${id} sticks out of ${containerId}`);
							}
						} else if (
							id !== containerId &&
							!isUnder(containerId, id) &&
							isOverlapping(boundsOf(id), boundsOf(containerId))
						) {
							problems.push(`${id} lies on ${containerId}`);
						}
					}
				}
				expect({ seed, problems }).toEqual({ seed, problems: [] });
			}
		},
	);
});

/** A function giving a whole number from 0 up to, not including, `count`; the same row of them for a seed every time. */
function createPick(seed: number): (count: number) => number {
	let state = seed;
	return (count) => {
		state = (state * 1664525 + 1013904223) % 2 ** 32;
		return Math.floor((state / 2 ** 32) * count);
	};
}

/** A graph of 8 to 24 boxes, half of them in up to 3 containers, the same for a seed every time. */
function makeRandomGraph(seed: number) {
	const pick = createPick(seed);
	const containers = Array.from(
		{ length: pick(4) },
		(_, index): LayoutGraphContainer => ({
			id: `frame${index}`,
			titleHeight: pick(2) * 30,
			...(index > 0 && pick(2) === 0 ? { parentId: `frame${index - 1}` } : {}),
		}),
	);
	const nodes = [
		// One box in each container, which may not be empty.
		...containers.map(({ id }) => box(`in ${id}`, { parentId: id })),
		...Array.from({ length: 8 + pick(14) }, (_, index) =>
			box(`n${index}`, {
				width: 60 + 10 * pick(16),
				height: 40 + 10 * pick(8),
				...(containers.length > 0 && pick(2) === 0
					? { parentId: containers[pick(containers.length)].id }
					: {}),
			}),
		),
	];
	const edges = nodes.slice(1).map(({ id }, index) => ({
		id: `to ${id}`,
		sourceId: nodes[Math.max(0, index - pick(4))].id,
		targetId: id,
		...(pick(4) === 0 ? { label: { width: 30 + pick(60), height: 20 } } : {}),
	}));
	const backEdge = {
		id: "back",
		sourceId: nodes[nodes.length - 1].id,
		targetId: nodes[0].id,
	};
	return {
		nodes,
		edges: [...edges, backEdge],
		containers,
		direction: (["TB", "BT", "LR", "RL"] as const)[pick(4)],
		nodeSpacing: [0, 10, 80][pick(3)],
	};
}

/**
 * A graph of 2 to 4 flows, a flow being 1 to 8 boxes, with up to 3 containers around
 * boxes of any of them, the same for a seed every time.
 */
function makeRandomFlows(seed: number) {
	const pick = createPick(seed);
	const flows = Array.from({ length: 2 + pick(3) }, (_, flow) =>
		Array.from({ length: 1 + pick(8) }, (_, index) =>
			box(`${flow}-${index}`, { width: 60 + 20 * pick(8) }),
		),
	);
	const edges = flows.flatMap((flow) => [
		...flow.slice(1).map(({ id }, index) => ({
			id: `to ${id}`,
			sourceId: flow[Math.max(0, index - pick(3))].id,
			targetId: id,
		})),
		// Past the boxes between the two.
		...(flow.length > 2
			? [
					{
						id: `past ${flow[1].id}`,
						sourceId: flow[0].id,
						targetId: flow[flow.length - 1].id,
					},
				]
			: []),
	]);
	const containers = Array.from(
		{ length: pick(4) },
		(_, index): LayoutGraphContainer => ({
			id: `frame${index}`,
			titleHeight: pick(2) * 30,
		}),
	);
	const nodes = flows.flat().map((node, index): LayoutGraphNode => {
		// The first boxes go to one container each, or one could be empty.
		const container = containers[index] ?? containers[pick(8)];
		return container === undefined ? node : { ...node, parentId: container.id };
	});
	return {
		nodes,
		edges,
		containers: containers.slice(0, nodes.length),
		direction: (["TB", "BT", "LR", "RL"] as const)[pick(4)],
		nodeSpacing: [0, 10, 80][pick(3)],
	};
}
