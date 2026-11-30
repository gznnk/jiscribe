import {
	calcBoundingBox,
	convertBoundingBoxToRect,
	type Rect,
} from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	docOps,
	emptyDoc,
	expectValid,
	readObject,
	unknownObjectFields,
} from "./support/docFixtures";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { roundDocCoordinate } from "../../model/objects/utils/roundDocNumbers";
import { resolveDocDefinitions } from "../../plugin/resolveDocDefinitions";
import { settleFlows } from "../flow";
import { collectDocImageSources } from "../query";
import type { ObjectRecord } from "../utils/objectAccess";
import { calcObjectRotatedBounds } from "../utils/objectRotatedBounds";

const definitions = resolveDocDefinitions(undefined);

/** The ids a flow stacks, top first. */
const flowChildIds = (doc: CanvasDoc, flowId: string): string[] =>
	(readObject(doc, flowId).children as ObjectDoc[]).map(({ id }) => id);

/** Box an object is stacked by, failing the test when it has none. */
const boxOf = (doc: CanvasDoc, id: string): Rect => {
	const box = calcObjectRotatedBounds(
		readObject(doc, id) as ObjectDoc,
		definitions,
	);
	expect(box, `${id} should have a box`).not.toBeNull();
	return box as Rect;
};

/**
 * `flow-1` at (80, 80), 400 wide with padding 20 and gap 10, stacking `text-1`, `rect-1`
 * (100x40) and `text-2`, in that order.
 */
const flowDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	docOps.addObject(doc, "flow", {
		x: 80,
		y: 80,
		width: 400,
		extraProps: { padding: 20, gap: 10 },
	});
	docOps.addObjects(doc, [
		{ type: "text", text: "first", flow: { id: "flow-1" } },
		{
			type: "rect",
			width: 100,
			height: 40,
			flow: { id: "flow-1" },
		},
		{ type: "text", text: "last", flow: { id: "flow-1" } },
	]);
	return doc;
};

/**
 * `flow-1` stacking a rect turned 30 degrees, a group of two rects and one more rect,
 * none of them placed yet.
 */
const turnedChildDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				x: 80,
				y: 80,
				width: 400,
				children: [
					{
						id: "rect-1",
						type: "rect",
						x: 0,
						y: 0,
						width: 100,
						height: 40,
						rotation: 30,
					},
					{
						id: "group-1",
						type: "group",
						children: [
							{ id: "rect-2", type: "rect", x: 0, y: 0, width: 30, height: 30 },
							{
								id: "rect-3",
								type: "rect",
								x: 0,
								y: 50,
								width: 30,
								height: 30,
							},
						],
					},
					{ id: "rect-4", type: "rect", x: 0, y: 0, width: 50, height: 50 },
				],
			},
		],
	}) as unknown as CanvasDoc;

/** Every x, y and height stored at any depth of the document. */
const readStoredNumbers = (doc: CanvasDoc): number[] => {
	const numbers: number[] = [];
	const visit = (objects: readonly ObjectDoc[]): void => {
		for (const object of objects as readonly ObjectRecord[]) {
			for (const key of ["x", "y", "height"]) {
				if (typeof object[key] === "number") {
					numbers.push(object[key]);
				}
			}
			if (Array.isArray(object.children)) {
				visit(object.children as ObjectDoc[]);
			}
		}
	};
	visit(doc.root);
	return numbers;
};

/** Whether a number carries more decimals than a document stores. */
const isOffGrid = (value: number): boolean =>
	roundDocCoordinate(value) !== value;

describe("settleFlows", () => {
	it("gives an empty flow the placeholder height inside its padding", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "flow", { x: 0, y: 0 });

		expect(readObject(doc, "flow-1")).toMatchObject({
			width: 720,
			height: 2 * 24 + 40,
		});
	});

	it("stacks the children a gap apart inside the padding, the flow hugging them", () => {
		const doc = flowDoc();
		const first = boxOf(doc, "text-1");
		const rect = boxOf(doc, "rect-1");
		const last = boxOf(doc, "text-2");

		expect({ x: first.x, y: first.y }).toEqual({ x: 100, y: 100 });
		expect({ x: rect.x, y: rect.y }).toEqual({
			x: 100,
			y: first.y + first.height + 10,
		});
		expect(last.y).toBeCloseTo(rect.y + rect.height + 10, 9);
		expect(readObject(doc, "flow-1").height).toBeCloseTo(
			last.y + last.height + 20 - 80,
			9,
		);
		expectValid(doc);
	});

	it("lays a text out in the block layout at the flow's inner width", () => {
		const doc = flowDoc();

		expect(readObject(doc, "text-1")).toMatchObject({
			textLayout: "block",
			width: 360,
		});
	});

	it("pushes the children below down when a text above grows", () => {
		const doc = flowDoc();
		const rectTop = boxOf(doc, "rect-1").y;
		const flowHeight = readObject(doc, "flow-1").height as number;

		docOps.setText(doc, "text-1", "first\nsecond\nthird");

		expect(boxOf(doc, "rect-1").y).toBeGreaterThan(rectTop);
		expect(readObject(doc, "flow-1").height as number).toBeGreaterThan(
			flowHeight,
		);
	});

	it("moves a group with everything it holds", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "flow", { x: 0, y: 0, width: 400 });
		docOps.addObjects(doc, [
			{ type: "rect", x: 300, y: 300, width: 50, height: 50 },
			{ type: "rect", x: 400, y: 320, width: 50, height: 50 },
		]);
		const groupId = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		docOps.placeInFlow(doc, { flowId: "flow-1", ids: [groupId] });

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 24, y: 24 });
		expect(readObject(doc, "rect-2")).toMatchObject({ x: 124, y: 44 });
	});

	it("stacks a turned child by the box it fills once turned", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "flow", {
			x: 0,
			y: 0,
			width: 400,
			extraProps: { padding: 10, gap: 5 },
		});
		docOps.addObjects(doc, [
			{
				type: "rect",
				width: 100,
				height: 20,
				rotation: 90,
				flow: { id: "flow-1" },
			},
			{ type: "rect", width: 10, height: 10, flow: { id: "flow-1" } },
		]);

		const turned = boxOf(doc, "rect-1");
		expect(turned.x).toBeCloseTo(10, 9);
		expect(turned.y).toBeCloseTo(10, 9);
		expect(turned.width).toBeCloseTo(20, 9);
		expect(turned.height).toBeCloseTo(100, 9);
		expect(boxOf(doc, "rect-2").y).toBeCloseTo(10 + 100 + 5, 9);
	});

	it("writes nothing on a second pass", () => {
		const doc = flowDoc();
		docOps.setRotation(doc, ["rect-1"], 30);
		const settled = structuredClone(doc);

		settleFlows(doc, definitions);

		expect(doc).toEqual(settled);
	});

	it("writes a turned child, what follows it and the height at the precision a document stores", () => {
		const doc = turnedChildDoc();

		settleFlows(doc, definitions);

		expect(readStoredNumbers(doc).filter(isOffGrid)).toEqual([]);
		// The turned box is as tall as trigonometry makes it, which is not on the grid.
		expect(Number.isInteger(readObject(doc, "flow-1").height)).toBe(false);
	});

	it("brings a flow written with float tails onto the grid in one pass", () => {
		const doc = turnedChildDoc();
		settleFlows(doc, definitions);
		const flow = readObject(doc, "flow-1");
		flow.height = (flow.height as number) + 1.6e-12;
		const [turned, group] = flow.children as ObjectRecord[];
		turned.y = (turned.y as number) + 3.1e-12;
		const [first, second] = group.children as ObjectRecord[];
		first.y = (first.y as number) + 0.00004;
		second.y = (second.y as number) - 0.00004;

		settleFlows(doc, definitions);
		const settledOnce = structuredClone(doc);
		settleFlows(doc, definitions);

		expect(readStoredNumbers(settledOnce).filter(isOffGrid)).toEqual([]);
		expect(doc).toEqual(settledOnce);
	});

	it("puts an ellipse's centre and a polygon's points on the grid with the rest", () => {
		const doc = {
			version: 1,
			root: [
				{
					id: "flow-1",
					type: "flow",
					x: 80,
					y: 80,
					width: 400,
					children: [
						{
							id: "ellipse-1",
							type: "ellipse",
							cx: 10.123456,
							cy: 20.654321,
							rx: 30,
							ry: 20,
						},
						{
							id: "polygon-1",
							type: "polygon",
							points: [
								{ x: 0.111111, y: 0.222222 },
								{ x: 40.111111, y: 0.222222 },
								{ x: 20.111111, y: 30.222222 },
							],
						},
					],
				},
			],
		} as unknown as CanvasDoc;

		settleFlows(doc, definitions);

		const ellipse = readObject(doc, "ellipse-1");
		const polygon = readObject(doc, "polygon-1");
		const stored = [
			ellipse.cx,
			ellipse.cy,
			...(polygon.points as { x: number; y: number }[]).flatMap((point) => [
				point.x,
				point.y,
			]),
		] as number[];
		expect(stored.filter(isOffGrid)).toEqual([]);
		expect(boxOf(doc, "ellipse-1").x).toBeCloseTo(boxOf(doc, "polygon-1").x, 3);
	});

	it("leaves a settled flow as it is when an op writes somewhere else", () => {
		const doc = turnedChildDoc();
		settleFlows(doc, definitions);
		const settledFlow = structuredClone(readObject(doc, "flow-1"));

		docOps.addObject(doc, "rect", { x: 900, y: 0, width: 10, height: 10 });

		expect(readObject(doc, "flow-1")).toEqual(settledFlow);
	});

	it("keeps an unknown-type child in place, taking no room", () => {
		const doc = flowDoc();
		const unknown = unknownObjectFields("hexagram-1");
		(readObject(doc, "flow-1").children as ObjectDoc[]).splice(
			1,
			0,
			unknown as ObjectDoc,
		);
		const rectTopBefore = boxOf(doc, "rect-1").y;

		settleFlows(doc, definitions);

		expect(unknown).toMatchObject({ x: 500, y: 40 });
		expect(boxOf(doc, "rect-1").y).toBe(rectTopBefore);
	});

	it("leaves a flow alone where the definitions do not register it", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "flow-1",
			type: "flow",
			x: 0,
			y: 0,
			width: 400,
			children: [],
		} as unknown as ObjectDoc);
		const withoutFlow = resolveDocDefinitions({
			presetDefinitions: Object.fromEntries(
				[...definitions].filter(([type]) => type !== "flow"),
			),
		});

		settleFlows(doc, withoutFlow);

		expect(readObject(doc, "flow-1").height).toBeUndefined();
	});

	it("is not run by an op that only reads", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
		]);
		const groupId = docOps.groupObjects(doc, ["rect-2", "rect-3"]);
		// Left unsettled, so a read that settled would show as a write.
		readObject(doc, "flow-1").height = 1;
		readObject(doc, "rect-1").x = 999;
		const unsettled = structuredClone(doc);

		docOps.getZOrder(doc, "rect-1");
		docOps.getText(doc, "text-1");
		docOps.getConnectors(doc, "rect-1");
		docOps.getConnectedObjects(doc, "rect-1");
		docOps.getParent(doc, "rect-1");
		docOps.getParentGroup(doc, "rect-1");
		docOps.getGroupMembers(doc, groupId);
		docOps.getFlowOutline(doc, "flow-1");
		docOps.getCombinedBounds(doc);
		docOps.getObject(doc, "rect-1");
		docOps.getObjectBounds(doc, "rect-1");
		docOps.listObjects(doc);
		docOps.findObjects(doc, {});
		docOps.listTypes();

		expect(doc).toEqual(unsettled);
	});

	it("takes the children along when the flow itself is moved", () => {
		const doc = flowDoc();
		const rect = boxOf(doc, "rect-1");

		docOps.translateObjects(doc, ["flow-1"], 30, -20);

		expect(boxOf(doc, "rect-1")).toEqual({
			...rect,
			x: rect.x + 30,
			y: rect.y - 20,
		});
	});
});

describe("calcObjectRotatedBounds", () => {
	it("is the box around the turned frame, as calcBoundingBox gives it", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", {
			x: 10,
			y: 20,
			width: 100,
			height: 40,
			rotation: 30,
		});

		expect(boxOf(doc, "rect-1")).toEqual(
			convertBoundingBoxToRect(
				calcBoundingBox({
					cx: 60,
					cy: 40,
					width: 100,
					height: 40,
					rotation: 30,
					scaleX: 1,
					scaleY: 1,
				}),
			),
		);
	});

	it("is the union of what a group holds, each turned, the group's own turn not applied again", () => {
		const doc = emptyDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 0, y: 0, width: 100, height: 40, rotation: 90 },
			{ type: "rect", x: 200, y: 0, width: 10, height: 10 },
		]);
		const groupId = docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		(readObject(doc, groupId) as ObjectRecord).rotation = 45;

		const turned = boxOf(doc, "rect-1");
		expect(boxOf(doc, groupId)).toEqual({
			x: turned.x,
			y: turned.y,
			width: 210 - turned.x,
			height: turned.height,
		});
	});

	it("is null for a type the definitions do not know", () => {
		expect(
			calcObjectRotatedBounds(
				unknownObjectFields("hexagram-1") as ObjectDoc,
				definitions,
			),
		).toBeNull();
	});
});

describe("addObject / addObjects with flow", () => {
	it("stacks the new object at the index given, ignoring x / y", () => {
		const doc = flowDoc();

		docOps.addObject(doc, "rect", {
			x: 9999,
			y: 9999,
			width: 50,
			height: 10,
			flow: { id: "flow-1", index: 1 },
		});

		expect(flowChildIds(doc, "flow-1")).toEqual([
			"text-1",
			"rect-2",
			"rect-1",
			"text-2",
		]);
		expect(boxOf(doc, "rect-2").x).toBe(100);
	});

	it("reads each index against the flow as the entries before it left it", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "flow", { x: 0, y: 0 });

		docOps.addObjects(doc, [
			{ type: "text", text: "a", flow: { id: "flow-1" } },
			{ type: "text", text: "b", flow: { id: "flow-1", index: 0 } },
			{ type: "text", text: "c", flow: { id: "flow-1", index: 2 } },
		]);

		expect(flowChildIds(doc, "flow-1")).toEqual(["text-2", "text-1", "text-3"]);
	});

	it("refuses an index outside the flow, having added nothing", () => {
		const doc = flowDoc();
		const before = structuredClone(doc);

		expect(() =>
			docOps.addObjects(doc, [
				{ type: "text", text: "a", flow: { id: "flow-1" } },
				{ type: "text", text: "b", flow: { id: "flow-1", index: 6 } },
			]),
		).toThrow(
			"entries[1] (text): index must be a whole number from 0 to 4, got 6",
		);
		expect(doc).toEqual(before);
	});

	it("refuses a flow to stack in, and a flow to stack in a flow", () => {
		const doc = flowDoc();

		expect(() =>
			docOps.addObject(doc, "text", { text: "a", flow: { id: "rect-1" } }),
		).toThrow('rect-1 is "rect", not a flow');
		expect(() =>
			docOps.addObject(doc, "flow", { flow: { id: "flow-1" } }),
		).toThrow(
			'a flow sits at the root only and cannot be stacked in flow "flow-1"',
		);
	});

	it("refuses a height for a flow", () => {
		expect(() =>
			docOps.addObject(emptyDoc(), "flow", { x: 0, y: 0, height: 100 }),
		).toThrow(
			'object type "flow" takes no height: its height is derived from the children it stacks',
		);
	});
});

describe("ops on a flow's children and on a flow", () => {
	it("refuses to put a flow's child somewhere, saying to move it within the flow or take it out", () => {
		const doc = flowDoc();
		const reason =
			"rect-1: is stacked in a flow, which decides where it sits: move it to another place in that flow, or take it out of the flow first";

		expect(() => docOps.setPosition(doc, "rect-1", { x: 0 })).toThrow(reason);
		expect(() => docOps.setPositions(doc, [{ id: "rect-1", x: 0 }])).toThrow(
			reason,
		);
		expect(() => docOps.translateObjects(doc, ["rect-1"], 1, 1)).toThrow(
			reason,
		);
		expect(() => docOps.reorderObjects(doc, ["rect-1"], "front")).toThrow(
			reason,
		);
		docOps.addObject(doc, "rect", { x: 600, y: 0, width: 10, height: 10 });
		expect(() =>
			docOps.alignObjects(doc, ["rect-1", "rect-2"], "left"),
		).toThrow(reason);
		expect(() =>
			docOps.distributeObjects(doc, ["rect-1", "rect-2"], "vertical", 10),
		).toThrow(reason);
	});

	it("aligns, restacks and positions a flow as one box", () => {
		const doc = flowDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 10, height: 10 });
		const rect = boxOf(doc, "rect-1");

		docOps.alignObjects(doc, ["flow-1", "rect-2"], "left");
		docOps.reorderObjects(doc, ["flow-1"], "front");
		docOps.setPosition(doc, "flow-1", { y: 0 });

		expect(readObject(doc, "flow-1")).toMatchObject({ x: 0, y: 0 });
		expect(boxOf(doc, "rect-1")).toEqual({
			...rect,
			x: rect.x - 80,
			y: rect.y - 80,
		});
		expect(doc.root.at(-1)?.id).toBe("flow-1");
	});

	it("refuses to resize a text a flow stacks, and resizes any other child", () => {
		const doc = flowDoc();

		expect(() => docOps.resizeObject(doc, "text-1", { width: 100 })).toThrow(
			"text-1 is a text stacked in a flow, which lays it out at the flow's inner width",
		);
		const lastTop = boxOf(doc, "text-2").y;
		docOps.resizeObject(doc, "rect-1", { height: 80 });
		expect(boxOf(doc, "text-2").y).toBeCloseTo(lastTop + 40, 9);
	});

	it("resizes a flow by width alone, restacking its texts in the new width", () => {
		const doc = flowDoc();

		docOps.resizeObject(doc, "flow-1", { width: 200 });

		expect(readObject(doc, "text-1").width).toBe(160);
		expect(() => docOps.resizeObject(doc, "flow-1", { height: 100 })).toThrow(
			"its height is derived from the children it stacks",
		);
		expect(() => docOps.resizeObject(doc, "flow-1", { width: 79 })).toThrow(
			"the width must be 80 or more",
		);
		// Padding 20 leaves 40 inside a width of 80, the least a flow keeps.
		expect(() =>
			docOps.resizeObject(doc, "flow-1", { width: 80 }),
		).not.toThrow();
		docOps.resizeObject(doc, "flow-1", { width: 200 });
		docOps.setExtraProps(doc, "flow-1", { padding: 30 });
		expect(() => docOps.resizeObject(doc, "flow-1", { width: 99 })).toThrow(
			"the width must be 100 or more",
		);
	});

	it("resizes a flow and a child of it named in one call", () => {
		const doc = flowDoc();

		docOps.resizeObjects(doc, [
			{ id: "flow-1", width: 300 },
			{ id: "rect-1", width: 50 },
		]);

		expect(readObject(doc, "flow-1").width).toBe(300);
		expect(boxOf(doc, "rect-1").width).toBe(50);
		expect(readObject(doc, "text-1").width).toBe(260);
	});

	it("refuses a padding or gap out of range through setExtraProps", () => {
		const doc = flowDoc();

		expect(() => docOps.setExtraProps(doc, "flow-1", { padding: 181 })).toThrow(
			"flow-1.padding must be <= 180",
		);
		expect(() => docOps.setExtraProps(doc, "flow-1", { gap: -1 })).toThrow(
			"flow-1.gap must be >= 0",
		);
		expect(() => docOps.setExtraProps(doc, "flow-1", { children: [] })).toThrow(
			'extraProps on "flow-1" must not carry "children": this type\'s own properties are "padding", "gap"',
		);
	});

	it("turns a flow's shape, refusing a flow and a group the flow stacks", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
		]);
		const groupId = docOps.groupObjects(doc, ["rect-2", "rect-3"]);
		docOps.placeInFlow(doc, { flowId: "flow-1", ids: [groupId] });

		expect(docOps.setRotation(doc, ["rect-1"], 45).rotatedIds).toEqual([
			"rect-1",
		]);
		expect(() => docOps.setRotation(doc, ["flow-1"], 0)).toThrow(
			"flow-1: a flow stacks its children on axis-aligned boxes and is never rotated",
		);
		expect(() => docOps.setRotation(doc, [groupId], 30)).toThrow(
			`${groupId}: is a group stacked in a flow, which stacks unturned groups only`,
		);
		expect(docOps.setRotation(doc, ["rect-2"], 30).rotatedIds).toEqual([
			"rect-2",
		]);
	});

	it("lays a flow out as one node, leaving out a child named with it", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
		]);

		const result = docOps.layoutObjects(doc, [
			"flow-1",
			"rect-1",
			"rect-2",
			"rect-3",
		]);

		expect(result.nodeIds.sort()).toEqual(["flow-1", "rect-2", "rect-3"]);
		const flow = readObject(doc, "flow-1");
		expect(boxOf(doc, "text-1")).toMatchObject({
			x: (flow.x as number) + 20,
			y: (flow.y as number) + 20,
		});
	});

	it("keeps a connector ending on a flow's child as it is when redrawing", () => {
		const doc = flowDoc();
		docOps.addObject(doc, "rect", { x: 600, y: 0, width: 10, height: 10 });
		docOps.connect(doc, { sourceId: "rect-2", targetId: "rect-1" });

		expect(
			docOps.routeConnectors(doc, undefined).keptConnectorIdsByReason,
		).toEqual({ unmeasurableEnd: ["connector-1"] });
	});

	it("groups children of one flow in the flow, in place of the first", () => {
		const doc = flowDoc();

		const groupId = docOps.groupObjects(doc, ["text-2", "rect-1"]);

		expect(flowChildIds(doc, "flow-1")).toEqual(["text-1", groupId]);
		expect(docOps.getGroupMembers(doc, groupId)).toEqual(["rect-1", "text-2"]);
		expectValid(doc);
	});

	it("refuses to group across the flow's edge, and a flow itself", () => {
		const doc = flowDoc();
		docOps.addObject(doc, "rect", { x: 600, y: 0, width: 10, height: 10 });

		expect(() => docOps.groupObjects(doc, ["rect-1", "rect-2"])).toThrow(
			"every object to group must sit next to the others",
		);
		expect(() => docOps.groupObjects(doc, ["flow-1", "rect-2"])).toThrow(
			"flow-1: a flow sits at the root only and cannot be grouped",
		);
	});

	it("dissolves a group the flow stacks into the flow where it stood", () => {
		const doc = flowDoc();
		const groupId = docOps.groupObjects(doc, ["rect-1", "text-2"]);

		docOps.dissolveGroup(doc, groupId);

		expect(flowChildIds(doc, "flow-1")).toEqual(["text-1", "rect-1", "text-2"]);
	});

	it("refuses to dissolve a group the flow stacks into a rotated group standing in the flow", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 800, y: 0, width: 10, height: 10 },
		]);
		const innerId = docOps.groupObjects(doc, ["rect-2", "rect-3"]);
		docOps.setRotation(doc, [innerId], 30);
		const outerId = docOps.groupObjects(doc, [innerId, "rect-4"]);
		docOps.placeInFlow(doc, { flowId: "flow-1", ids: [outerId] });

		expect(() => docOps.dissolveGroup(doc, outerId)).toThrow(
			`${outerId} is stacked in a flow and holds the rotated group ${innerId}`,
		);
		expect(() => docOps.dissolveGroups(doc, [outerId])).toThrow(
			`${outerId} is stacked in a flow and holds the rotated group ${innerId}`,
		);
		expect(docOps.getGroupMembers(doc, outerId)).toEqual([innerId, "rect-4"]);
		expectValid(doc);
	});

	it("refuses to take a rotated group out of a group the flow stacks, into the flow", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 800, y: 0, width: 10, height: 10 },
		]);
		const innerId = docOps.groupObjects(doc, ["rect-2", "rect-3"]);
		docOps.setRotation(doc, [innerId], 30);
		const outerId = docOps.groupObjects(doc, [innerId, "rect-4"]);
		docOps.placeInFlow(doc, { flowId: "flow-1", ids: [outerId] });

		expect(() => docOps.removeObjectsFromGroup(doc, [innerId])).toThrow(
			`${innerId}: is a rotated group, which the flow holding ${outerId} cannot stack`,
		);
		expect(docOps.getGroupMembers(doc, outerId)).toEqual([innerId, "rect-4"]);
		// An upright member leaves into the flow as before.
		docOps.removeObjectsFromGroup(doc, ["rect-4"]);
		expect(flowChildIds(doc, "flow-1")).toContain("rect-4");
		expectValid(doc);
	});

	it("dissolves a group holding a rotated group at the root, the rotated group standing on its own", () => {
		const doc = emptyDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 800, y: 0, width: 10, height: 10 },
		]);
		const innerId = docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		docOps.setRotation(doc, [innerId], 30);
		const outerId = docOps.groupObjects(doc, [innerId, "rect-3"]);

		expect(docOps.dissolveGroup(doc, outerId)).toEqual([innerId, "rect-3"]);
	});

	it("moves only the flow's other children into a group it stacks, out to just after it", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
		]);
		const flowGroupId = docOps.groupObjects(doc, ["text-1", "rect-1"]);
		const rootGroupId = docOps.groupObjects(doc, ["rect-2", "rect-3"]);

		expect(() =>
			docOps.addObjectsToGroup(doc, flowGroupId, ["rect-2"]),
		).toThrow(
			`rect-2: cannot go into ${flowGroupId}: it is stacked in flow flow-1`,
		);
		expect(() =>
			docOps.addObjectsToGroup(doc, rootGroupId, ["text-2"]),
		).toThrow(
			"text-2: is stacked in a flow, so it can only join a group the same flow stacks",
		);

		docOps.addObjectsToGroup(doc, flowGroupId, ["text-2"]);
		expect(flowChildIds(doc, "flow-1")).toEqual([flowGroupId]);

		docOps.removeObjectsFromGroup(doc, ["text-1"]);
		expect(flowChildIds(doc, "flow-1")).toEqual([flowGroupId, "text-1"]);
	});

	it("refuses to take a flow's child out of a group it is not in", () => {
		expect(() => docOps.removeObjectsFromGroup(flowDoc(), ["rect-1"])).toThrow(
			"rect-1: is not inside a group, so there is nothing to take it out of",
		);
	});

	it("names the flow as what holds its child, which is not a group", () => {
		expect(docOps.getParent(flowDoc(), "rect-1")).toEqual({
			id: "flow-1",
			childrenKind: "flow",
		});
		expect(docOps.getParentGroup(flowDoc(), "rect-1")).toBeNull();
	});

	it("pulls the children below up when one is deleted", () => {
		const doc = flowDoc();
		const rectTop = boxOf(doc, "rect-1").y;

		docOps.deleteObjects(doc, ["rect-1"]);

		expect(boxOf(doc, "text-2").y).toBeCloseTo(rectTop, 9);
	});

	it("drops a group emptied in a flow from the flow, and keeps the emptied flow", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "flow", { x: 0, y: 0 });
		docOps.addObjects(doc, [
			{ type: "rect", width: 10, height: 10, flow: { id: "flow-1" } },
			{ type: "rect", width: 10, height: 10, flow: { id: "flow-1" } },
		]);
		const groupId = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		const { cascadedIds } = docOps.deleteObjects(doc, ["rect-1", "rect-2"]);

		expect(cascadedIds).toEqual([groupId]);
		expect(flowChildIds(doc, "flow-1")).toEqual([]);
		expect(readObject(doc, "flow-1").height).toBe(2 * 24 + 40);
		expectValid(doc);
	});

	it("takes a deleted flow's children and their connectors with it", () => {
		const doc = flowDoc();
		docOps.addObject(doc, "rect", { x: 600, y: 0, width: 10, height: 10 });
		docOps.connect(doc, { sourceId: "rect-2", targetId: "rect-1" });

		const { deletedIds } = docOps.deleteObjects(doc, ["flow-1"]);

		expect(deletedIds.sort()).toEqual(
			["connector-1", "flow-1", "rect-1", "text-1", "text-2"].sort(),
		);
		expect(doc.root.map(({ id }) => id)).toEqual(["rect-2"]);
	});

	it("refuses to replace a flow wholesale", () => {
		const doc = flowDoc();

		expect(() =>
			docOps.replaceObject(
				doc,
				"flow-1",
				readObject(doc, "flow-1") as ObjectDoc,
			),
		).toThrow('cannot replace flow "flow-1" wholesale');
	});
});

describe("placeInFlow", () => {
	it("stacks root objects at the index, in the order given", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 600, y: 0, width: 10, height: 10 },
			{ type: "text", x: 600, y: 100, text: "free" },
		]);

		docOps.placeInFlow(doc, {
			flowId: "flow-1",
			ids: ["text-3", "rect-2"],
			index: 1,
		});

		expect(flowChildIds(doc, "flow-1")).toEqual([
			"text-1",
			"text-3",
			"rect-2",
			"rect-1",
			"text-2",
		]);
		expect(doc.root.map(({ id }) => id)).toEqual(["flow-1"]);
		expect(readObject(doc, "text-3")).toMatchObject({
			textLayout: "block",
			width: 360,
		});
	});

	it("moves a child within the flow, the index counted without it", () => {
		const doc = flowDoc();

		docOps.placeInFlow(doc, { flowId: "flow-1", ids: ["text-1"], index: 2 });

		expect(flowChildIds(doc, "flow-1")).toEqual(["rect-1", "text-2", "text-1"]);
		expect(() =>
			docOps.placeInFlow(doc, { flowId: "flow-1", ids: ["text-1"], index: 3 }),
		).toThrow("index must be a whole number from 0 to 2, got 3");
	});

	it("refuses an id given more than once", () => {
		const doc = flowDoc();
		docOps.addObject(doc, "rect", { x: 600, y: 0, width: 10, height: 10 });

		expect(() =>
			docOps.placeInFlow(doc, { flowId: "flow-1", ids: ["rect-2", "rect-2"] }),
		).toThrow("rect-2: given more than once");
	});

	it("refuses what a flow cannot stack, having moved nothing", () => {
		const doc = flowDoc();
		docOps.addObject(doc, "flow", { x: 600, y: 0 });
		docOps.addObjects(doc, [
			{ type: "rect", width: 10, height: 10, flow: { id: "flow-2" } },
			{ type: "rect", x: 900, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 1000, y: 0, width: 10, height: 10 },
		]);
		const groupId = docOps.groupObjects(doc, ["rect-3", "rect-4"]);
		docOps.connect(doc, { sourceId: "rect-3", targetId: "rect-4" });
		const before = structuredClone(doc);
		const place = (ids: string[]) => () =>
			docOps.placeInFlow(doc, { flowId: "flow-1", ids });

		expect(place(["rect-2"])).toThrow(
			"rect-2: is stacked in another flow: take it out of that flow first",
		);
		expect(place(["rect-3"])).toThrow(
			"rect-3: is inside a group: take it out of the group first",
		);
		expect(place(["connector-1"])).toThrow(
			"connector-1: a connector follows the objects it joins",
		);
		expect(place(["flow-2"])).toThrow(
			"flow-2: a flow sits at the root only and cannot be stacked in a flow",
		);
		(readObject(doc, groupId) as ObjectRecord).rotation = 30;
		expect(place([groupId])).toThrow(
			`${groupId}: a rotated group cannot be stacked in a flow`,
		);
		delete (readObject(doc, groupId) as ObjectRecord).rotation;
		expect(() =>
			docOps.placeInFlow(doc, { flowId: "rect-1", ids: [groupId] }),
		).toThrow('rect-1 is "rect", not a flow');
		expect(doc).toEqual(before);
	});
});

describe("removeFromFlow", () => {
	it("puts the children at the root's front, stacked beside the flow from the first one's top", () => {
		const doc = flowDoc();
		const rect = boxOf(doc, "rect-1");

		docOps.removeFromFlow(doc, { ids: ["rect-1", "text-1"] });

		expect(doc.root.map(({ id }) => id)).toEqual([
			"flow-1",
			"rect-1",
			"text-1",
		]);
		expect(flowChildIds(doc, "flow-1")).toEqual(["text-2"]);
		expect(boxOf(doc, "rect-1")).toEqual({ ...rect, x: 80 + 400 + 40 });
		expect(boxOf(doc, "text-1")).toMatchObject({
			x: 520,
			y: rect.y + rect.height + 10,
		});
		expect(readObject(doc, "text-1")).toMatchObject({
			textLayout: "block",
			width: 360,
		});
		expectValid(doc);
	});

	it("starts the column at the top-left given", () => {
		const doc = flowDoc();

		docOps.removeFromFlow(doc, { ids: ["rect-1"], x: 5, y: 6 });

		expect(boxOf(doc, "rect-1")).toMatchObject({ x: 5, y: 6 });
	});

	it("refuses an id given more than once", () => {
		expect(() =>
			docOps.removeFromFlow(flowDoc(), { ids: ["rect-1", "rect-1"] }),
		).toThrow("rect-1: given more than once");
	});

	it("refuses an x or y that is not finite", () => {
		const doc = flowDoc();

		expect(() =>
			docOps.removeFromFlow(doc, { ids: ["rect-1"], x: Number.NaN }),
		).toThrow("x must be a finite number, got NaN");
		expect(() =>
			docOps.removeFromFlow(doc, {
				ids: ["rect-1"],
				y: Number.POSITIVE_INFINITY,
			}),
		).toThrow("y must be a finite number, got Infinity");
		expect(flowChildIds(doc, "flow-1")).toContain("rect-1");
	});

	it("refuses an object not stacked in a flow", () => {
		const doc = flowDoc();

		expect(() => docOps.removeFromFlow(doc, { ids: ["flow-1"] })).toThrow(
			"flow-1: is not stacked in a flow, so there is nothing to take it out of",
		);
	});
});

describe("getFlowOutline", () => {
	it("lists the children top to bottom with their boxes and the start of their text", () => {
		const doc = flowDoc();
		docOps.setText(doc, "text-2", "x".repeat(100));

		const outline = docOps.getFlowOutline(doc, "flow-1");

		expect(outline.map(({ id, type, index }) => ({ id, type, index }))).toEqual(
			[
				{ id: "text-1", type: "text", index: 0 },
				{ id: "rect-1", type: "rect", index: 1 },
				{ id: "text-2", type: "text", index: 2 },
			],
		);
		expect(outline[1].bounds).toEqual(boxOf(doc, "rect-1"));
		expect(outline[0].text).toBe("first");
		expect(outline[2].text).toBe("x".repeat(80));
	});

	it("refuses an id that is not a flow", () => {
		expect(() => docOps.getFlowOutline(flowDoc(), "rect-1")).toThrow(
			'rect-1 is "rect", not a flow',
		);
	});
});

describe("collectDocImageSources", () => {
	it("finds an image a flow stacks", () => {
		const doc = flowDoc();
		(readObject(doc, "flow-1").children as ObjectDoc[]).push({
			id: "image-1",
			type: "image",
			x: 0,
			y: 0,
			width: 10,
			height: 10,
			src: "figure.png",
		} as unknown as ObjectDoc);

		expect(collectDocImageSources(doc)).toEqual(["figure.png"]);
	});
});
