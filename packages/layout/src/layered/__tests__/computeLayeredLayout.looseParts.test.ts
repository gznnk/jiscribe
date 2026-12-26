import { doRectsOverlap, type Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createPick } from "../../shared/__tests__/support/createPick";
import { LayoutDirections } from "../../shared/LayoutDirection";
import { computeLayeredLayout } from "../computeLayeredLayout";
import type {
	LayeredLayoutOptions,
	LayoutGraphContainer,
	LayoutGraphEdge,
	LayoutGraphNode,
} from "../types";

const boxOf = (
	id: string,
	width: number,
	height: number,
	more: Partial<LayoutGraphNode> = {},
): LayoutGraphNode => ({ id, width, height, ...more });

const linksOf = (links: string): LayoutGraphEdge[] =>
	links.split(" ").map((id) => ({ id, sourceId: id[0], targetId: id[2] }));

/** Every box and container as [x, y, width, height], by id. */
const layOut = (
	nodes: readonly LayoutGraphNode[],
	edges: readonly LayoutGraphEdge[],
	options: LayeredLayoutOptions = {},
	containers: readonly LayoutGraphContainer[] = [],
) => {
	const result = computeLayeredLayout(nodes, edges, options, containers);
	return {
		...result,
		boxes: Object.fromEntries(
			[...result.nodes, ...result.containers].map(({ id, bounds }) => [
				id,
				[bounds.x, bounds.y, bounds.width, bounds.height],
			]),
		),
	};
};

/** a over b over c. */
const FLOW = [boxOf("a", 100, 40), boxOf("b", 100, 40), boxOf("c", 100, 40)];
const FLOW_LINKS = linksOf("a>b b>c");

describe("computeLayeredLayout with boxes no edge joins", () => {
	it.each([
		[
			"TB",
			{ x: [0, 0], a: [180, 0], b: [180, 120], c: [180, 240], y: [360, 0] },
		],
		[
			"BT",
			{ x: [0, 260], a: [180, 260], b: [180, 140], c: [180, 20], y: [360, 0] },
		],
	] as const)(
		"stands them level with the first rank on either side of the flow, in the order given (%s)",
		(direction, corners) => {
			const { boxes, nodes } = layOut(
				[boxOf("x", 100, 40), ...FLOW, boxOf("y", 100, 300)],
				FLOW_LINKS,
				{ direction },
			);

			expect(
				Object.fromEntries(
					Object.entries(boxes).map(([id, [x, y]]) => [id, [x, y]]),
				),
			).toEqual(corners);
			expect(nodes.map(({ id }) => id)).toEqual(["x", "a", "b", "c", "y"]);
		},
	);

	it.each([
		["LR", { a: [0, 0], b: [180, 0], c: [360, 0], y: [0, 120] }],
		["RL", { a: [400, 0], b: [220, 0], c: [40, 0], y: [0, 120] }],
	] as const)(
		"does so for a wide one where the flow runs sideways (%s)",
		(direction, corners) => {
			const { boxes } = layOut([...FLOW, boxOf("y", 500, 40)], FLOW_LINKS, {
				direction,
			});

			expect(
				Object.fromEntries(
					Object.entries(boxes).map(([id, [x, y]]) => [id, [x, y]]),
				),
			).toEqual(corners);
		},
	);

	it("moves the routes and their labels with the flow", () => {
		const edges = [
			...FLOW_LINKS.map((edge) => ({
				...edge,
				label: { width: 60, height: 20 },
			})),
			{ id: "a>c", sourceId: "a", targetId: "c" },
		];
		const alone = layOut(FLOW, edges);
		const beside = layOut([boxOf("x", 100, 400), ...FLOW], edges);
		const move = beside.boxes.a[0] - alone.boxes.a[0];

		expect(move).toBeGreaterThan(0);
		expect(beside.edges).toEqual(
			alone.edges.map((edge) => ({
				...edge,
				points: edge.points.map(({ x, y }) => ({ x: x + move, y })),
			})),
		);
	});

	it.each([
		["a route running outside its boxes", undefined, 230, 180],
		["the label on such a route", { width: 200, height: 20 }, 350, 280],
	])("stands them 80 clear of %s", (_, label, flowX, turnX) => {
		const { boxes, edges } = layOut(
			[boxOf("y", 100, 400), ...FLOW, boxOf("d", 100, 40)],
			[
				...linksOf("a>b b>c c>d"),
				{ id: "a>d", sourceId: "a", targetId: "d", label },
			],
		);

		expect(boxes.a[0]).toBe(flowX);
		expect(edges.find(({ id }) => id === "a>d")?.points[1].x).toBe(turnX);
	});

	it("stands them clear of what the flow's boxes draw beside themselves", () => {
		const [, b, c] = FLOW;
		const { boxes } = layOut(
			[
				boxOf("a", 100, 40, { visualMargin: { right: 50 } }),
				b,
				c,
				boxOf("y", 100, 400),
			],
			FLOW_LINKS,
		);

		expect(boxes.y).toEqual([230, 0, 100, 400]);
	});

	it("leaves them in the first rank where a route in between makes the drawing larger", () => {
		// Beside the flow y would have to stand 80 off the route of a>d.
		const { boxes } = layOut(
			[boxOf("y", 20, 90), ...FLOW, boxOf("d", 100, 40)],
			linksOf("a>b b>c c>d a>d"),
		);

		expect(boxes.y).toEqual([0, 0, 20, 90]);
		expect(boxes.a).toEqual([100, 25, 100, 40]);
	});

	it.each([
		[
			"leaves them in the first rank where they are half the rank gap longer",
			80,
			20,
		],
		["sets them beside the flow where they are longer than that", 81, 0],
	])("%s", (_, height, flowY) => {
		const { boxes } = layOut([boxOf("x", 100, height), ...FLOW], FLOW_LINKS);

		expect(boxes.a[1]).toBe(flowY);
	});

	it("leaves them in the first rank where none is longer than the flow's boxes there", () => {
		const { boxes } = layOut([boxOf("x", 100, 20), ...FLOW], FLOW_LINKS);

		// Centred on the rank, not level with its top.
		expect(boxes.x).toEqual([0, 10, 100, 20]);
	});

	it("counts the room a caption takes below a box", () => {
		const [, b, c] = FLOW;
		const { boxes } = layOut(
			[
				boxOf("a", 100, 40),
				b,
				c,
				boxOf("y", 100, 40, { visualMargin: { bottom: 200 } }),
			],
			FLOW_LINKS,
		);

		expect(boxes.b[1]).toBe(120);
	});

	it("leaves them in the first rank where the drawing would come out larger beside the flow", () => {
		// The loose boxes fit between a and b, over d and e.
		const loose = Array.from({ length: 4 }, (_, index) =>
			boxOf(`loose ${index}`, 300, 90),
		);
		const { boxes } = layOut(
			[
				boxOf("a", 40, 40),
				...loose,
				boxOf("b", 40, 40),
				boxOf("d", 1000, 40),
				boxOf("e", 1000, 40),
			],
			linksOf("a>d b>e"),
		);

		expect(boxes.d).toEqual([0, 170, 1000, 40]);
		expect(boxes.e).toEqual([1640, 170, 1000, 40]);
	});

	it("sets a loose container beside the flow whole", () => {
		const { boxes } = layOut(
			[
				...FLOW,
				boxOf("p", 60, 40, { parentId: "frame" }),
				boxOf("q", 60, 20, { parentId: "frame" }),
			],
			FLOW_LINKS,
			{},
			[{ id: "frame", titleHeight: 30 }],
		);
		const [x, y, width, height] = boxes.frame;

		expect([x, y]).toEqual([180, 0]);
		expect(boxes.b[1]).toBe(120);
		for (const id of ["p", "q"]) {
			const [memberX, memberY, memberWidth, memberHeight] = boxes[id];
			expect(memberX).toBeGreaterThan(x);
			expect(memberY).toBeGreaterThanOrEqual(y + 30);
			expect(memberX + memberWidth).toBeLessThan(x + width);
			expect(memberY + memberHeight).toBeLessThan(y + height);
		}
	});

	it.each(["a", "y"])(
		"keeps the room for the arrowheads of a self loop on %s between it and the flow",
		(loopId) => {
			const loop: LayoutGraphEdge = {
				id: "loop",
				sourceId: loopId,
				targetId: loopId,
				sourceTie: { left: 0.5, right: 0.5 },
				sourceArrowhead: { length: 37, halfWidth: 9 },
			};
			const { boxes, unroutedEdgeIds } = layOut(
				[...FLOW, boxOf("y", 100, 300)],
				[loop, ...FLOW_LINKS],
				{ nodeSpacing: 20 },
			);

			// 20 and the 35 the arrowhead takes over half of it.
			expect(boxes.y[0] - (boxes.a[0] + 100)).toBe(55);
			expect(unroutedEdgeIds).toEqual(["loop"]);
		},
	);

	it.each(LayoutDirections)(
		"keeps apart whatever the boxes draw (%s)",
		(direction) => {
			const pick = createPick(5);
			for (let round = 0; round < 60; round += 1) {
				const ids = [..."abcdefghij"];
				const nodes = ids.map((id) =>
					boxOf(
						id,
						40 + pick(260),
						40 + pick(360),
						pick(3) === 0 ? { visualMargin: { bottom: 30, right: 20 } } : {},
					),
				);
				const edges = ids.slice(3, 7).map((id, index) => ({
					id: `to ${id}`,
					sourceId: ids[2 + pick(index + 1)],
					targetId: id,
				}));
				const { nodes: placed } = layOut(nodes, edges, { direction });
				const drawn = placed.map(({ bounds }, index): Rect => {
					const { bottom = 0, right = 0 } = nodes[index].visualMargin ?? {};
					return {
						...bounds,
						width: bounds.width + right,
						height: bounds.height + bottom,
					};
				});
				drawn.forEach((box, index) => {
					expect(
						drawn.slice(index + 1).some((other) => doRectsOverlap(box, other)),
					).toBe(false);
				});
			}
		},
	);
});
