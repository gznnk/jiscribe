import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createLayoutAxis } from "../../../shared/LayoutAxis";
import type { LayoutDirection } from "../../../shared/LayoutDirection";
import type { DagreRankItem, DagreResult } from "../../runDagre";
import type { LayoutGraphEdge } from "../../types";
import { alignTiedColumns } from "../alignTiedColumns";

type Box = { rank: number; at: number; size?: number };

const TIE = { left: 0.5, right: 0.5 };

/** Edges written "a>b", which is also their id; an end written "a." is tied. */
const linksOf = (links: string): LayoutGraphEdge[] =>
	links.split(" ").map((id) => {
		const [source, target] = id.split(">");
		return {
			id,
			sourceId: source[0],
			targetId: target[0],
			...(source.endsWith(".") ? { sourceTie: TIE } : {}),
			...(target.endsWith(".") ? { targetTie: TIE } : {}),
		};
	});

const RANK_PITCH = 200;

/**
 * Boxes as dagre leaves them: each on a rank with its centre `at` across it and `size`
 * across, 100 unless given. An edge joins neighbouring ranks, so none has a point between.
 */
const placedOf = (
	boxes: Record<string, Box>,
	links: string,
	direction: LayoutDirection = "TB",
): DagreResult => {
	const axis = createLayoutAxis(direction);
	const nodes = Object.entries(boxes).map(([id, { rank, at, size = 100 }]) => {
		const { x: width, y: height } = axis.make(size, 50);
		return {
			id,
			bounds: {
				...axis.make(at - size / 2, rank * RANK_PITCH),
				width,
				height,
			},
		};
	});
	const centreOf = (id: string) => {
		const { x, y, width, height } = nodes.find((node) => node.id === id)
			?.bounds as Rect;
		return { x: x + width / 2, y: y + height / 2 };
	};
	const rankCount =
		Math.max(...Object.values(boxes).map(({ rank }) => rank)) + 1;
	return {
		nodes,
		containers: [],
		edges: linksOf(links).map((edge) => ({
			edge,
			points: [centreOf(edge.sourceId), centreOf(edge.targetId)],
		})),
		ranks: Array.from({ length: rankCount }, (_, rank): DagreRankItem[] =>
			Object.entries(boxes)
				.filter(([, box]) => box.rank === rank)
				.sort(([, a], [, b]) => a.at - b.at)
				.map(([id]) => ({ kind: "node", id })),
		),
	};
};

const edgesOf = ({ edges }: DagreResult): LayoutGraphEdge[] =>
	edges.map(({ edge }) => edge);

/** Where the centre of every box stands across the ranks once aligned, 80 kept in a rank. */
const alignCentres = (
	placed: DagreResult,
	direction: LayoutDirection = "TB",
	selfLoops: readonly LayoutGraphEdge[] = [],
): Record<string, number> => {
	const axis = createLayoutAxis(direction);
	return Object.fromEntries(
		alignTiedColumns(
			placed,
			placed.nodes.map(({ id, bounds }) => ({ id, ...bounds })),
			[...edgesOf(placed), ...selfLoops],
			80,
			axis,
		).nodes.map(({ id, bounds }) => [id, axis.acrossCentre(bounds)]),
	);
};

describe("alignTiedColumns", () => {
	it.each(["TB", "BT"] as const)(
		"puts the centres of two nearly in line on one line in %s",
		(direction) => {
			const placed = placedOf(
				{ a: { rank: 0, at: 100 }, b: { rank: 1, at: 130, size: 160 } },
				"a.>b.",
				direction,
			);

			expect(alignCentres(placed, direction)).toEqual({ a: 115, b: 115 });
		},
	);

	it.each(["LR", "RL"] as const)(
		"puts the top edges on one line in %s",
		(direction) => {
			// Tops at 50 and 70.
			const placed = placedOf(
				{ a: { rank: 0, at: 100 }, b: { rank: 1, at: 150, size: 160 } },
				"a.>b.",
				direction,
			);

			expect(alignCentres(placed, direction)).toEqual({ a: 110, b: 140 });
		},
	);

	it("lines up two of ranks far apart that no edge joins", () => {
		const placed = placedOf(
			{
				a: { rank: 0, at: 100 },
				b: { rank: 1, at: 400 },
				c: { rank: 2, at: 120 },
			},
			"a.>b. b.>c.",
		);

		expect(alignCentres(placed)).toEqual({ a: 110, b: 400, c: 110 });
	});

	it("takes two as nearly in line up to half the narrower one's extent", () => {
		const centresAt = (at: number) =>
			alignCentres(
				placedOf(
					{ a: { rank: 0, at: 100 }, b: { rank: 1, at, size: 300 } },
					"a.>b.",
				),
			);

		expect(centresAt(150)).toEqual({ a: 125, b: 125 });
		expect(centresAt(151)).toEqual({ a: 100, b: 151 });
		// Likewise with the narrower one on the other side.
		expect(centresAt(50)).toEqual({ a: 75, b: 75 });
		expect(centresAt(49)).toEqual({ a: 100, b: 49 });
	});

	describe("of a row of boxes each nearly in line with the next", () => {
		// All in one line would take a and d further than the 50 they may go.
		const STAGGERED = {
			a: { rank: 0, at: 0 },
			b: { rank: 1, at: 40 },
			c: { rank: 2, at: 90 },
			d: { rank: 3, at: 135 },
			z: { rank: 4, at: 1000 },
		};
		const LINKS = "a.>z. b.>z. c.>z. d.>z.";

		it("lines up the nearest first", () => {
			expect(alignCentres(placedOf(STAGGERED, LINKS))).toEqual({
				a: 20,
				b: 20,
				c: 112.5,
				d: 112.5,
				z: 1000,
			});
		});

		it("lines up two that an edge joins before any nearer ones", () => {
			const { a, b, c, d } = alignCentres(
				placedOf(STAGGERED, `${LINKS} b.>c.`),
			);

			expect(a).toBeCloseTo(b, 9);
			expect(c).toBeCloseTo(b, 9);
			expect(d).toBe(135);
		});
	});

	it("leaves the drawing alone where no edge is tied", () => {
		const placed = placedOf(
			{ a: { rank: 0, at: 100 }, b: { rank: 1, at: 130 } },
			"a>b",
		);

		expect(
			alignTiedColumns(placed, [], edgesOf(placed), 80, createLayoutAxis("TB")),
		).toBe(placed);
	});

	it("lines up a box only a self loop is tied to, which dagre's result leaves out", () => {
		const placed = placedOf(
			{
				a: { rank: 0, at: 100 },
				b: { rank: 1, at: 130 },
			},
			"a>b",
		);

		expect(alignCentres(placed, "TB", linksOf("a.>a. b.>b."))).toEqual({
			a: 115,
			b: 115,
		});
	});

	it("does not line up a box no edge is tied to", () => {
		const placed = placedOf(
			{
				a: { rank: 0, at: 100 },
				b: { rank: 1, at: 130 },
				c: { rank: 2, at: 400 },
			},
			"a>b. b.>c.",
		);

		expect(alignCentres(placed)).toEqual({ a: 100, b: 130, c: 400 });
	});

	it("keeps the gap to a box beside, and moves it no further than half its extent", () => {
		const centresBeside = (size: number) =>
			alignCentres(
				placedOf(
					{
						a: { rank: 0, at: 100, size: 200 },
						// Right up against a.
						s: { rank: 0, at: 280 + size / 2, size },
						b: { rank: 1, at: 180, size: 200 },
						c: { rank: 2, at: 180, size: 200 },
						d: { rank: 1, at: 1000 },
					},
					"a.>b. b.>c. s>d",
				),
			);
		const wide = centresBeside(100);

		expect(wide.a).toBeCloseTo(wide.b, 9);
		expect(wide.s - 50 - (wide.a + 100)).toBeCloseTo(80, 9);
		expect(wide.s - 330).toBeGreaterThan(0);
		// s can give way by 5 alone, so a moves by that at most and b has to come.
		const narrow = centresBeside(10);
		expect(narrow.a).toBeCloseTo(narrow.b, 9);
		expect(narrow.s - 285).toBeCloseTo(5, 9);
	});

	it("moves boxes a straight route joins no further than the narrowest may go", () => {
		const centresWith = (sizeOfN: number) =>
			alignCentres(
				placedOf(
					{
						a: { rank: 0, at: 100 },
						b: { rank: 1, at: 145 },
						// Straight below b.
						n: { rank: 2, at: 145, size: sizeOfN },
						m: { rank: 3, at: 145, size: 300 },
					},
					"a.>b. b>n n>m",
				),
			);
		const wide = centresWith(100);

		expect(wide.a).toBeCloseTo(wide.b, 9);
		expect(wide.n).toBeLessThan(140);
		// 2 is as far as n may go, so a comes the rest of the way.
		const narrow = centresWith(4);
		expect(narrow.n).toBeGreaterThanOrEqual(143 - 1e-6);
		expect(narrow.a).toBeCloseTo(narrow.b, 9);
	});

	it("keeps a route that runs straight and is not tied straight", () => {
		const { a, b, m, n } = alignCentres(
			placedOf(
				{
					a: { rank: 0, at: 100 },
					// Right up against a, and straight above n.
					m: { rank: 0, at: 280 },
					b: { rank: 1, at: 140 },
					n: { rank: 1, at: 280, size: 20 },
				},
				"a.>b. m>n",
			),
		);

		expect(a).toBeCloseTo(b, 9);
		expect(m).toBeGreaterThan(280);
		expect(n - m).toBeCloseTo(0, 9);
	});

	it.each([
		["end", 1],
		["start", -1],
	])(
		"keeps a box beside a container's %s off it where another rank widened it",
		(_, sign) => {
			// Outward, a stands right up against m, m against k's side, and that against z.
			const placed = placedOf(
				{
					a: { rank: 0, at: 0 },
					m: { rank: 0, at: sign * 180 },
					b: { rank: 1, at: sign * 40 },
					z: { rank: 2, at: sign * 380 },
				},
				"a.>b.",
			);
			const isIn = (rank: number) => rank < 2;
			const aligned = alignTiedColumns(
				{
					...placed,
					containers: [
						{
							id: "k",
							bounds: { x: -280, y: -20, width: 560, height: 500 },
							titleHeight: 0,
							hasTitleRoom: false,
						},
					],
					ranks: placed.ranks.map((items, rank): DagreRankItem[] => {
						const inside = isIn(rank) ? items : [];
						const outside = isIn(rank) ? [] : items;
						return [
							...(sign < 0 ? outside : []),
							{ kind: "containerStart", id: "k" },
							...inside,
							{ kind: "containerEnd", id: "k" },
							...(sign > 0 ? outside : []),
						];
					}),
				},
				placed.nodes.map(({ id, bounds }) => ({ id, ...bounds })),
				edgesOf(placed),
				80,
				createLayoutAxis("TB"),
			);
			const [{ bounds: container }] = aligned.containers;
			const { x, width } = aligned.nodes[3].bounds;

			expect(container.width).toBeGreaterThan(560);
			expect(
				sign > 0
					? x - (container.x + container.width)
					: container.x - (x + width),
			).toBeGreaterThanOrEqual(50 - 1e-6);
		},
	);

	it("moves the sides of a container with what stands beside them", () => {
		const placed = placedOf(
			{ a: { rank: 0, at: 100 }, b: { rank: 1, at: 140 } },
			"a.>b.",
		);
		// Right up against a on the right, over both ranks.
		const aligned = alignTiedColumns(
			{
				...placed,
				containers: [
					{
						id: "k",
						bounds: { x: 0, y: -20, width: 200, height: 300 },
						titleHeight: 0,
						hasTitleRoom: false,
					},
				],
				ranks: placed.ranks.map((items) => [
					{ kind: "containerStart", id: "k" },
					...items,
					{ kind: "containerEnd", id: "k" },
				]),
			},
			placed.nodes.map(({ id, bounds }) => ({ id, ...bounds })),
			edgesOf(placed),
			80,
			createLayoutAxis("TB"),
		);
		const [{ bounds }] = aligned.containers;

		// Boxes and sides keep the mean of 80 and the 20 between routes: 50.
		expect(aligned.nodes[0].bounds.x).toBeCloseTo(aligned.nodes[1].bounds.x, 9);
		expect(bounds.x + bounds.width).toBeGreaterThanOrEqual(
			aligned.nodes[0].bounds.x + 150 - 1e-6,
		);
		expect(bounds).toMatchObject({ y: -20, height: 300 });
	});

	describe("in a sideways flow, with a title band atop a container", () => {
		/** The boxes aligned with a container k around those of `heldIds`, its band 40 high. */
		const alignInTitled = (
			boxes: Record<string, Box>,
			heldIds: readonly string[],
			bounds: { y: number; height: number },
			hasTitleRoom: boolean,
		) => {
			const placed = placedOf(boxes, "a.>b.", "LR");
			const isIn = (item: DagreRankItem) =>
				item.kind === "node" && heldIds.includes(item.id);
			const { nodes, containers } = alignTiedColumns(
				{
					...placed,
					containers: [
						{
							id: "k",
							bounds: { x: -20, width: 290, ...bounds },
							titleHeight: 40,
							hasTitleRoom,
						},
					],
					ranks: placed.ranks.map((items): DagreRankItem[] =>
						items.some(isIn)
							? [
									...items.filter((item) => !isIn(item)),
									{ kind: "containerStart", id: "k" },
									...items.filter(isIn),
									{ kind: "containerEnd", id: "k" },
								]
							: [...items],
					),
				},
				placed.nodes.map(({ id, bounds: { width, height } }) => ({
					id,
					width,
					height,
				})),
				edgesOf(placed),
				80,
				createLayoutAxis("LR"),
			);
			return {
				boundsById: new Map(nodes.map((node) => [node.id, node.bounds])),
				container: containers[0],
			};
		};

		it("opens the gaps the band is short of, further than a box could be moved", () => {
			// x ends 50 above k's top, where dagre knows of no band: 40 are missing, and
			// neither box beside may be moved by more than 5 to line up.
			const { boundsById, container } = alignInTitled(
				{
					x: { rank: 0, at: -55, size: 10 },
					a: { rank: 0, at: 55, size: 10 },
					b: { rank: 1, at: 55, size: 10 },
				},
				["a", "b"],
				{ y: 0, height: 110 },
				false,
			);
			const [x, a, b] = ["x", "a", "b"].map((id) => boundsById.get(id) as Rect);

			expect(container.hasTitleRoom).toBe(true);
			expect(container.bounds.y - (x.y + x.height)).toBeCloseTo(50, 9);
			expect(a.y - container.bounds.y).toBeCloseTo(40 + 50, 9);
			expect(b.y).toBeCloseTo(a.y, 9);
		});

		it("keeps a box off the band the container has room for already", () => {
			const { boundsById, container } = alignInTitled(
				// Right below the band, and beside k with its top 40 higher up.
				{
					a: { rank: 0, at: 140 },
					b: { rank: 1, at: 100 },
				},
				["a"],
				{ y: 0, height: 240 },
				true,
			);
			const [a, b] = ["a", "b"].map((id) => boundsById.get(id) as Rect);

			expect(b.y).toBeCloseTo(a.y, 9);
			expect(a.y).toBeLessThan(90);
			expect(a.y - container.bounds.y).toBeCloseTo(40 + 50, 9);
		});
	});
});
