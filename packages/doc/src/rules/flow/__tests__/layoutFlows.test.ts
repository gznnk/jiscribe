import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import {
	readObject,
	unknownObjectFields,
} from "../../../ops/__tests__/support/docFixtures";
import { calcObjectRotatedBounds } from "../../geometry/calcObjectRotatedBounds";
import { roundDocCoordinate } from "../../rounding/roundDocNumbers";
import { layoutFlows } from "../layoutFlows";

const definitions = resolveDocDefinitions(undefined);

// Room inside the default padding (24): x from 64 to 416, 352 wide; content from y 54.
const INNER_LEFT = 64;
const INNER_WIDTH = 352;
const CONTENT_TOP = 54;
const GAP = 16;

/** A flow at (40, 30), 400 wide, holding one of each kind of child, placed as given. */
const flowDoc = (
	place: (index: number) => { x: number; y: number },
): CanvasDoc => {
	const at = (index: number) => place(index);
	return {
		version: 1,
		root: [
			{ id: "before", type: "rect", x: 0, y: 0, width: 10, height: 10 },
			{
				id: "flow-1",
				type: "flow",
				x: 40,
				y: 30,
				width: 400,
				children: [
					{
						id: "para",
						type: "text",
						...at(0),
						text: "A paragraph long enough to wrap at the width the flow gives it.",
						rotation: 30,
					},
					{ id: "box", type: "rect", ...at(1), width: 100, height: 60 },
					{
						id: "figure",
						type: "group",
						children: [
							{ id: "a", type: "rect", ...at(2), width: 20, height: 20 },
							{
								id: "b",
								type: "rect",
								x: at(2).x + 30,
								y: at(2).y + 10,
								width: 20,
								height: 20,
							},
						],
					},
					{
						id: "line",
						type: "polyline",
						points: [at(3), { x: at(3).x + 100, y: at(3).y + 20 }],
					},
					{
						id: "dot",
						type: "ellipse",
						cx: at(4).x + 20,
						cy: at(4).y + 10,
						rx: 20,
						ry: 10,
					},
				],
			},
		] as unknown as ObjectDoc[],
	};
};

const CHILD_IDS = ["para", "box", "figure", "line", "dot"];

const boxOf = (doc: CanvasDoc, id: string) =>
	calcObjectRotatedBounds(readObject(doc, id) as ObjectDoc, definitions);

describe("layoutFlows", () => {
	it("stacks every child a gap apart from the content top, the flow's height hugging them", () => {
		const laidOut = layoutFlows(
			flowDoc((index) => ({ x: 100, y: 1000 - index * 200 })),
			definitions,
		);

		let expectedTop = CONTENT_TOP;
		for (const id of CHILD_IDS) {
			const box = boxOf(laidOut, id);
			expect(box?.y, id).toBeCloseTo(expectedTop, 3);
			expectedTop = (box?.y ?? 0) + (box?.height ?? 0) + GAP;
		}
		expect(readObject(laidOut, "flow-1").height).toBeCloseTo(
			expectedTop - GAP + 24 - 30,
			3,
		);
	});

	it("fits a text child to the inner width in the block layout, unturned, at the inner left", () => {
		const laidOut = layoutFlows(
			flowDoc(() => ({ x: 300, y: 0 })),
			definitions,
		);

		const para = readObject(laidOut, "para");
		expect(para).toMatchObject({
			x: INNER_LEFT,
			y: CONTENT_TOP,
			width: INNER_WIDTH,
			textLayout: "block",
		});
		expect(para).not.toHaveProperty("rotation");
	});

	it("keeps a child's x inside the padding and brings one past a side to the nearer one", () => {
		const laidOut = layoutFlows(
			flowDoc((index) =>
				index === 1 ? { x: 200, y: 0 } : { x: index === 3 ? 5000 : -500, y: 0 },
			),
			definitions,
		);

		expect(readObject(laidOut, "box").x).toBe(200);
		expect(boxOf(laidOut, "figure")?.x).toBe(INNER_LEFT);
		expect(boxOf(laidOut, "line")?.x).toBe(INNER_LEFT + INNER_WIDTH - 100);
		expect(boxOf(laidOut, "dot")?.x).toBe(INNER_LEFT);
	});

	it("moves a group's members and a polyline's vertices together, keeping their shape", () => {
		const laidOut = layoutFlows(
			flowDoc(() => ({ x: 100, y: 500 })),
			definitions,
		);

		const memberA = readObject(laidOut, "a");
		const memberB = readObject(laidOut, "b");
		expect(memberB.x as number).toBe((memberA.x as number) + 30);
		expect(memberB.y as number).toBe((memberA.y as number) + 10);
		const [first, second] = readObject(laidOut, "line").points as {
			x: number;
			y: number;
		}[];
		expect(second.x - first.x).toBe(100);
		expect(second.y - first.y).toBe(20);
	});

	it("lays out a document whose children all sit at 0 the same way down as one placed at random", () => {
		const fromZero = layoutFlows(
			flowDoc(() => ({ x: 0, y: 0 })),
			definitions,
		);
		const fromRandom = layoutFlows(
			flowDoc((index) => ({ x: 0, y: [713.2, -40.57, 9, 0.0003, 88][index] })),
			definitions,
		);

		expect(CHILD_IDS.map((id) => boxOf(fromRandom, id)?.y)).toEqual(
			CHILD_IDS.map((id) => boxOf(fromZero, id)?.y),
		);
		expect(readObject(fromRandom, "flow-1").height).toBe(
			readObject(fromZero, "flow-1").height,
		);
	});

	it("puts every place it writes on the document's grid", () => {
		const laidOut = layoutFlows(
			flowDoc((index) => ({ x: 100.123456, y: index * 0.987654321 })),
			definitions,
		);

		const box = readObject(laidOut, "box");
		expect(roundDocCoordinate(box.x as number)).toBe(box.x);
		expect(roundDocCoordinate(box.y as number)).toBe(box.y);
		for (const point of readObject(laidOut, "line").points as {
			x: number;
			y: number;
		}[]) {
			expect(roundDocCoordinate(point.y)).toBe(point.y);
		}
	});

	it("puts on the grid a child already stacked where it belongs but off the grid", () => {
		const doc = flowDoc(() => ({ x: 0, y: 0 }));
		readObject(doc, "flow-1").children = [
			{
				id: "box",
				type: "rect",
				x: 100.123456,
				y: CONTENT_TOP,
				width: 100,
				height: 60,
			},
		];

		const laidOut = layoutFlows(doc, definitions);

		expect(readObject(laidOut, "box")).toMatchObject({
			x: roundDocCoordinate(100.123456),
			y: CONTENT_TOP,
		});
	});

	it("leaves no float's tail on a child moved by a distance on the grid", () => {
		// -2047.99 + 2101.99 comes to 53.99999999999977 in floating point
		const doc = flowDoc(() => ({ x: 0, y: 0 }));
		readObject(doc, "flow-1").children = [
			{ id: "box", type: "rect", x: 100, y: -2047.99, width: 100, height: 60 },
		];

		const laidOut = layoutFlows(doc, definitions);

		expect(readObject(laidOut, "box").y).toBe(CONTENT_TOP);
	});

	it("moves every vertex of a child by one distance on the grid, keeping its shape where the stack lands off the grid", () => {
		// The polyline lands at 54 + 10.00025 + 16: rounding each vertex after an unrounded
		// move takes 80.00025 down and 1080.00035 up, widening the gap between them a step
		const doc = flowDoc(() => ({ x: 0, y: 0 }));
		readObject(doc, "flow-1").children = [
			{ id: "box", type: "rect", x: 100, y: 0, width: 100, height: 10.00025 },
			{
				id: "line",
				type: "polyline",
				points: [
					{ x: 100, y: 0 },
					{ x: 200, y: 1000.0001 },
				],
			},
		];

		const laidOut = layoutFlows(doc, definitions);

		const [first, second] = readObject(laidOut, "line").points as {
			y: number;
		}[];
		expect(roundDocCoordinate(second.y - first.y)).toBe(1000.0001);
	});

	it("changes nothing on a second run, handing the same document back", () => {
		const laidOut = layoutFlows(
			flowDoc((index) => ({ x: 33.3333333, y: index * 17.77777 })),
			definitions,
		);
		const json = JSON.stringify(laidOut);

		const again = layoutFlows(laidOut, definitions);

		expect(again).toBe(laidOut);
		expect(JSON.stringify(again)).toBe(json);
	});

	it("leaves a turned child where it is on a second run, its box off the grid by less than a step", () => {
		const doc = flowDoc(() => ({ x: 0, y: 0 }));
		readObject(doc, "flow-1").children = [
			{
				id: "turned",
				type: "rect",
				x: 100,
				y: 0,
				width: 100,
				height: 60,
				rotation: 45,
			},
		];
		const laidOut = layoutFlows(doc, definitions);
		const turnedBox = boxOf(laidOut, "turned");
		expect(roundDocCoordinate(turnedBox?.y as number)).not.toBe(turnedBox?.y);

		expect(layoutFlows(laidOut, definitions)).toBe(laidOut);
	});

	it("leaves the document handed in as it was and shares what did not change", () => {
		const doc = flowDoc(() => ({ x: 0, y: 0 }));
		const json = JSON.stringify(doc);

		const laidOut = layoutFlows(doc, definitions);

		expect(JSON.stringify(doc)).toBe(json);
		expect(laidOut).not.toBe(doc);
		expect(laidOut.root[0]).toBe(doc.root[0]);
	});

	it("gives the same output, field order included, for the same input", () => {
		const doc = flowDoc((index) => ({ x: index * 7, y: index * 3 }));

		expect(JSON.stringify(layoutFlows(doc, definitions))).toBe(
			JSON.stringify(layoutFlows(structuredClone(doc), definitions)),
		);
	});

	it("hands back a document holding no flow untouched", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				{
					id: "group-1",
					type: "group",
					children: [
						{ id: "r1", type: "rect", x: 0.123456, y: 0, width: 1, height: 1 },
						{ id: "r2", type: "rect", x: 5, y: 5, width: 1, height: 1 },
					],
				} as unknown as ObjectDoc,
			],
		};

		expect(layoutFlows(doc, definitions)).toBe(doc);
	});

	it("gives an empty flow the height of one holding nothing", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				{
					id: "flow-1",
					type: "flow",
					x: 0,
					y: 0,
					width: 200,
					padding: 10,
					children: [],
				} as unknown as ObjectDoc,
			],
		};

		expect(readObject(layoutFlows(doc, definitions), "flow-1").height).toBe(
			2 * 10 + 40,
		);
	});

	it("leaves a flow alone where the definitions do not register its type", () => {
		const withoutFlow = new Map(definitions);
		withoutFlow.delete("flow");
		const doc = flowDoc(() => ({ x: 0, y: 0 }));

		expect(layoutFlows(doc, withoutFlow)).toBe(doc);
	});

	it("stacks a child of a type the definitions do not know as if absent, where it lies", () => {
		const unknown = {
			...unknownObjectFields("hexagram-1"),
			x: 900,
			y: 900,
		} as unknown as ObjectDoc;
		const doc: CanvasDoc = {
			version: 1,
			root: [
				{
					id: "flow-1",
					type: "flow",
					x: 0,
					y: 0,
					width: 200,
					padding: 10,
					gap: 5,
					children: [
						unknown,
						{ id: "box", type: "rect", x: 10, y: 0, width: 50, height: 20 },
					],
				} as unknown as ObjectDoc,
			],
		};

		const laidOut = layoutFlows(doc, definitions);

		expect(readObject(laidOut, "hexagram-1")).toEqual(unknown);
		expect(readObject(laidOut, "box").y).toBe(10);
		expect(readObject(laidOut, "flow-1").height).toBe(10 + 20 + 10);
	});
});

describe("layoutFlows with a figure", () => {
	/** A flow at (40, 30) holding a rect, a figure of two rects placed as given, and a rect below. */
	const figureDoc = (
		figurePlace: { x: number; y: number; width: number },
		flowWidth = 400,
	): CanvasDoc => ({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				x: 40,
				y: 30,
				width: flowWidth,
				children: [
					{ id: "top", type: "rect", x: 64, y: 0, width: 100, height: 60 },
					{
						id: "fig",
						type: "figure",
						...figurePlace,
						height: 200,
						children: [
							{
								id: "a",
								type: "rect",
								x: figurePlace.x + 10,
								y: figurePlace.y + 20,
								width: 40,
								height: 40,
							},
							{
								id: "b",
								type: "rect",
								x: figurePlace.x + 500,
								y: figurePlace.y + 300,
								width: 40,
								height: 40,
							},
						],
					},
					{ id: "below", type: "rect", x: 64, y: 0, width: 100, height: 60 },
				],
			},
		] as unknown as ObjectDoc[],
	});

	it("gives a figure the inner width at the inner left, keeps its height, and moves what it holds by its delta", () => {
		const laidOut = layoutFlows(
			figureDoc({ x: 200, y: 900, width: 50 }),
			definitions,
		);
		const figureTop = CONTENT_TOP + 60 + GAP;

		expect(readObject(laidOut, "fig")).toMatchObject({
			x: INNER_LEFT,
			y: figureTop,
			width: INNER_WIDTH,
			height: 200,
		});
		// Moved by the figure's own delta (-136, figureTop - 900), sticking out or not.
		expect(readObject(laidOut, "a")).toMatchObject({
			x: 200 + 10 - 136,
			y: figureTop + 20,
		});
		expect(readObject(laidOut, "b")).toMatchObject({
			x: 200 + 500 - 136,
			y: figureTop + 300,
		});
		expect(readObject(laidOut, "below")).toMatchObject({
			y: figureTop + 200 + GAP,
		});
		expect(readObject(laidOut, "flow-1").height).toBe(
			24 + 60 + GAP + 200 + GAP + 60 + 24,
		);
	});

	it("widens a figure with its flow, what it holds staying where it lies", () => {
		const laidOut = layoutFlows(
			figureDoc({ x: INNER_LEFT, y: CONTENT_TOP + 60 + GAP, width: 100 }, 600),
			definitions,
		);

		expect(readObject(laidOut, "fig")).toMatchObject({
			x: INNER_LEFT,
			width: 600 - 48,
		});
		expect(readObject(laidOut, "a")).toMatchObject({
			x: INNER_LEFT + 10,
			y: CONTENT_TOP + 60 + GAP + 20,
		});
	});

	it("changes nothing on a second run", () => {
		const laidOut = layoutFlows(
			figureDoc({ x: 200, y: 900, width: 50 }),
			definitions,
		);

		expect(layoutFlows(laidOut, definitions)).toBe(laidOut);
	});
});
