import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { createDocOps } from "../createDocOps";
import { DocOperationError, FlowOrderKeptError } from "../errors";
import {
	docOps,
	docWithUnknownObject,
	expectValid,
	readObject,
	rootIds,
} from "./support/docFixtures";
import { sourceBodyDefinition } from "./support/pluginFixtures";

// Room inside the default padding (24): x from 124 to 476; content from y 74.
const INNER_LEFT = 124;
const CONTENT_TOP = 74;

/**
 * A rect at the root, and a flow at (100, 50) holding a text, a rect, and a group of
 * two rects, laid out. A connector joins the root rect to the flow's rect.
 */
const flowDoc = (): CanvasDoc =>
	docOps.layoutFlows({
		version: 1,
		root: [
			{ id: "outside", type: "rect", x: 600, y: 0, width: 50, height: 50 },
			{
				id: "flow-1",
				type: "flow",
				x: 100,
				y: 50,
				width: 400,
				children: [
					{ id: "para", type: "text", x: 0, y: 0, text: "Short." },
					{ id: "box", type: "rect", x: 200, y: 0, width: 100, height: 60 },
					{
						id: "figure",
						type: "group",
						children: [
							{ id: "a", type: "rect", x: 150, y: 0, width: 20, height: 20 },
							{ id: "b", type: "rect", x: 180, y: 10, width: 20, height: 20 },
						],
					},
				],
			},
			{
				id: "link",
				type: "connector",
				points: [],
				source: { owner: { id: "outside" }, anchor: { kind: "center" } },
				target: { owner: { id: "box" }, anchor: { kind: "center" } },
			},
		] as unknown as ObjectDoc[],
	});

const expectRefused = (run: () => unknown, message: RegExp): void => {
	expect(run).toThrow(DocOperationError);
	expect(run).toThrow(message);
};

describe("a flow under the existing ops", () => {
	it("moves what it holds with it, each child keeping its place across", () => {
		const doc = flowDoc();
		const boxBefore = { ...readObject(doc, "box") };

		docOps.translateObjects(doc, ["flow-1"], 30, 200);
		const laidOut = docOps.layoutFlows(doc);

		expect(readObject(laidOut, "flow-1")).toMatchObject({ x: 130, y: 250 });
		expect(readObject(laidOut, "box")).toMatchObject({
			x: (boxBefore.x as number) + 30,
			y: (boxBefore.y as number) + 200,
		});
		expect(readObject(laidOut, "para")).toMatchObject({
			x: INNER_LEFT + 30,
			y: CONTENT_TOP + 200,
		});
		expect(laidOut).toBe(doc);
	});

	it("keeps a child's new x and puts its y back where the flow stacks it", () => {
		const doc = flowDoc();
		const boxY = readObject(doc, "box").y;

		docOps.setPositions(doc, [{ id: "box", x: 250, y: 999 }]);
		const laidOut = docOps.layoutFlows(doc);

		expect(readObject(laidOut, "box")).toMatchObject({ x: 250, y: boxY });
	});

	it("keeps neither the x nor the y written to a text child", () => {
		const doc = flowDoc();

		docOps.setPositions(doc, [{ id: "para", x: 300, y: 999 }]);
		const laidOut = docOps.layoutFlows(doc);

		expect(readObject(laidOut, "para")).toMatchObject({
			x: INNER_LEFT,
			y: CONTENT_TOP,
		});
	});

	it("moves the children below a text down once the text grows", () => {
		const doc = flowDoc();
		const boxY = readObject(doc, "box").y as number;
		const figureTop = readObject(doc, "a").y as number;

		docOps.setTexts(doc, [
			{
				id: "para",
				text: "A paragraph long enough to wrap onto several lines at the width the flow gives it.",
			},
		]);
		const laidOut = docOps.layoutFlows(doc);

		const shift = (readObject(laidOut, "box").y as number) - boxY;
		expect(shift).toBeGreaterThan(0);
		expect(readObject(laidOut, "a").y).toBe(figureTop + shift);
		expectValid(laidOut);
	});

	it("resizes a flow by width alone, its children keeping their sizes", () => {
		const doc = flowDoc();

		docOps.resizeObjects(doc, [{ id: "flow-1", width: 600 }]);
		const laidOut = docOps.layoutFlows(doc);

		expect(readObject(laidOut, "flow-1").width).toBe(600);
		expect(readObject(laidOut, "box")).toMatchObject({
			width: 100,
			height: 60,
		});
		expect(readObject(laidOut, "para").width).toBe(600 - 48);
	});

	it("refuses a flow's height, a width its type refuses, and a text child's size", () => {
		const doc = flowDoc();

		expectRefused(
			() => docOps.resizeObject(doc, "flow-1", { height: 300 }),
			/flow-1 \("flow"\) has no height of its own to set/,
		);
		expectRefused(
			() => docOps.resizeObject(doc, "flow-1", { width: 79 }),
			/flow-1 cannot be resized to width 79: flow-1.width must be >= 80/,
		);
		expectRefused(
			() => docOps.resizeObjects(doc, [{ id: "para", width: 100 }]),
			/para \("text"\) sits in a flow, which sets its width/,
		);
	});

	it("resizes a child other than a text", () => {
		const doc = flowDoc();

		docOps.resizeObject(doc, "box", { width: 50, height: 30 });

		expect(readObject(doc, "box")).toMatchObject({ width: 50, height: 30 });
	});

	it("skips a flow named among others, turning the others", () => {
		const doc = flowDoc();

		expect(docOps.setRotation(doc, ["flow-1", "outside"], 30)).toEqual({
			rotatedIds: ["outside"],
			ignoredIds: ["flow-1"],
		});
		expect(readObject(doc, "flow-1")).not.toHaveProperty("rotation");
		expect(readObject(doc, "outside")).toMatchObject({ rotation: 30 });
	});

	it("refuses to turn a text child, and turns any other child", () => {
		const doc = flowDoc();

		expectRefused(
			() => docOps.setRotation(doc, ["para"], 30),
			/para: is a text or a figure a flow holds/,
		);
		expect(docOps.setRotation(doc, ["box", "figure"], 30).rotatedIds).toEqual([
			"box",
			"figure",
		]);
	});

	it("refuses to align, distribute, lay out or restack a flow's children", () => {
		const doc = flowDoc();
		const json = JSON.stringify(doc);

		expectRefused(
			() => docOps.alignObjects(doc, ["box", "outside"], "left"),
			/^box: sits in a flow/,
		);
		expectRefused(
			() =>
				docOps.distributeObjects(
					doc,
					["outside", "box", "figure"],
					"vertical",
					0,
				),
			/^box, figure: sits in a flow/,
		);
		expectRefused(
			() => docOps.layoutObjects(doc, ["outside", "a"]),
			/^a: sits in a flow/,
		);
		expect(() => docOps.reorderObjects(doc, ["box"], "front")).toThrow(
			FlowOrderKeptError,
		);
		expectRefused(
			() => docOps.reorderObjects(doc, ["box"], "front"),
			/^box: sits directly in a flow, whose order is the order it stacks its children in/,
		);
		expect(JSON.stringify(doc)).toBe(json);
	});

	it("lays out a flow as the one box it is, carrying what it holds", () => {
		const doc = flowDoc();
		const offset =
			(readObject(doc, "box").x as number) -
			(readObject(doc, "flow-1").x as number);

		const result = docOps.layoutObjects(doc, undefined);

		expect(result.nodeIds).toEqual(["outside", "flow-1"]);
		expect(
			(readObject(doc, "box").x as number) -
				(readObject(doc, "flow-1").x as number),
		).toBe(offset);
	});

	it("refuses to route by a flow's child, and keeps a connector ending on one", () => {
		const doc = flowDoc();

		expectRefused(
			() => docOps.routeConnectors(doc, ["box"]),
			/^box: sits in a flow/,
		);
		expect(
			docOps.routeConnectors(doc, undefined).keptConnectorIdsByReason,
		).toEqual({ flowEnd: ["link"] });
	});

	it("refuses to set through extra props what a flow works out, and sets the rest", () => {
		const doc = flowDoc();
		const json = JSON.stringify(doc);

		expectRefused(
			() => docOps.setExtraProps(doc, "flow-1", { height: 500 }),
			/^flow-1 \("flow"\) has no height of its own to set/,
		);
		expectRefused(
			() => docOps.setExtraProps(doc, "para", { width: 100 }),
			/^para \("text"\) sits in a flow, which sets its width itself/,
		);
		expectRefused(
			() =>
				docOps.setExtraProps(doc, "para", {
					textLayout: "label",
					width: undefined,
				}),
			/^para \("text"\) sits in a flow, which sets its textLayout itself/,
		);
		expect(JSON.stringify(doc)).toBe(json);

		expect(docOps.setExtraProps(doc, "flow-1", { padding: 10 })).toEqual([
			"padding",
		]);
	});

	it("refuses a replacement moving a flow's child off where it is stacked, and keeps one moving it across", () => {
		const doc = flowDoc();
		const box = docOps.getObject(doc, "box") as ObjectDoc & {
			x: number;
			y: number;
		};

		expectRefused(
			() =>
				docOps.replaceObject(doc, "box", {
					...box,
					y: box.y + 40,
				} as ObjectDoc),
			/^box \("rect"\) sits in a flow, which sets its y itself/,
		);
		docOps.replaceObject(doc, "box", {
			...box,
			x: box.x + 10,
			width: 80,
		} as ObjectDoc);

		expect(readObject(doc, "box")).toMatchObject({
			x: box.x + 10,
			y: box.y,
			width: 80,
		});
	});

	it("deletes what a flow holds with it, and the connectors ending on what it held", () => {
		const doc = flowDoc();

		const result = docOps.deleteObjects(doc, ["flow-1"]);

		expect(result.cascadedIds).toEqual(["link"]);
		expect(doc.root.map(({ id }) => id)).toEqual(["outside"]);
	});
});

/**
 * Two flows, laid out. At the root: a rect, a group of two rects, a polyline, a rect
 * turned a quarter, and a connector from the root rect to `box`. `flow-1` at (100, 50)
 * holds a text, a rect, and a figure: a group of two rects and a group of two more.
 * `flow-2` at (100, 600) holds a rect and a group of two rects.
 */
const twoFlowsDoc = (): CanvasDoc =>
	docOps.layoutFlows({
		version: 1,
		root: [
			{ id: "outside", type: "rect", x: 600, y: 0, width: 50, height: 50 },
			{
				id: "loose",
				type: "group",
				children: [
					{ id: "la", type: "rect", x: 700, y: 0, width: 20, height: 20 },
					{ id: "lb", type: "rect", x: 730, y: 0, width: 20, height: 20 },
				],
			},
			{
				id: "line",
				type: "polyline",
				points: [
					{ x: 300, y: 500 },
					{ x: 400, y: 520 },
				],
			},
			{
				id: "tilted",
				type: "rect",
				x: 800,
				y: 0,
				width: 100,
				height: 40,
				rotation: 90,
			},
			{
				id: "flow-1",
				type: "flow",
				x: 100,
				y: 50,
				width: 400,
				children: [
					{ id: "para", type: "text", x: 0, y: 0, text: "Short." },
					{ id: "box", type: "rect", x: 200, y: 0, width: 100, height: 60 },
					{
						id: "figure",
						type: "group",
						children: [
							{ id: "a", type: "rect", x: 150, y: 0, width: 20, height: 20 },
							{ id: "b", type: "rect", x: 180, y: 0, width: 20, height: 20 },
							{
								id: "inner",
								type: "group",
								children: [
									{
										id: "c",
										type: "rect",
										x: 150,
										y: 30,
										width: 20,
										height: 20,
									},
									{
										id: "d",
										type: "rect",
										x: 180,
										y: 30,
										width: 20,
										height: 20,
									},
								],
							},
						],
					},
				],
			},
			{
				id: "flow-2",
				type: "flow",
				x: 100,
				y: 600,
				width: 400,
				children: [
					{ id: "other", type: "rect", x: 130, y: 0, width: 50, height: 50 },
					{
						id: "figure-2",
						type: "group",
						children: [
							{ id: "e", type: "rect", x: 130, y: 0, width: 20, height: 20 },
							{ id: "f", type: "rect", x: 160, y: 0, width: 20, height: 20 },
						],
					},
				],
			},
			{
				id: "link",
				type: "connector",
				points: [],
				source: { owner: { id: "outside" }, anchor: { kind: "center" } },
				target: { owner: { id: "box" }, anchor: { kind: "center" } },
			},
		] as unknown as ObjectDoc[],
	});

/** The ids an object holding children holds directly, in order. */
const childIdsOf = (doc: CanvasDoc, id: string): string[] =>
	(readObject(doc, id).children as ObjectDoc[]).map((child) => child.id);

/** Run `run` expecting a refusal, and check the document was left exactly as it was. */
const expectRefusedUnchanged = (
	doc: CanvasDoc,
	run: () => unknown,
	message: RegExp,
): void => {
	const json = JSON.stringify(doc);
	expectRefused(run, message);
	expect(JSON.stringify(doc)).toBe(json);
};

describe("placeInFlow", () => {
	it("puts a root object in at the index, its box at the inner left, leaving y to the flow", () => {
		const doc = twoFlowsDoc();

		docOps.placeInFlow(doc, "flow-1", ["outside"], 1);

		expect(childIdsOf(doc, "flow-1")).toEqual([
			"para",
			"outside",
			"box",
			"figure",
		]);
		expect(readObject(doc, "outside")).toMatchObject({ x: INNER_LEFT, y: 0 });
		const laidOut = docOps.layoutFlows(doc);
		expect(readObject(laidOut, "outside").y).toBeGreaterThan(CONTENT_TOP);
		expectValid(laidOut);
	});

	it("moves a group, a polyline and a turned shape across by the box the flow stacks them by", () => {
		const doc = twoFlowsDoc();

		docOps.placeInFlow(doc, "flow-1", ["loose", "line", "tilted"], undefined);

		expect(childIdsOf(doc, "flow-1").slice(-3)).toEqual([
			"loose",
			"line",
			"tilted",
		]);
		expect(readObject(doc, "la")).toMatchObject({ x: INNER_LEFT, y: 0 });
		expect(readObject(doc, "lb")).toMatchObject({ x: INNER_LEFT + 30, y: 0 });
		expect(readObject(doc, "line").points).toEqual([
			{ x: INNER_LEFT, y: 500 },
			{ x: INNER_LEFT + 100, y: 520 },
		]);
		// Turned a quarter, the 100 x 40 rect fills a box 40 wide, 30 right of its x.
		expect(readObject(doc, "tilted")).toMatchObject({ x: INNER_LEFT - 30 });
		expect(docOps.getFlowOutline(doc, "flow-1").at(-1)?.bounds?.x).toBe(
			INNER_LEFT,
		);
		expectValid(docOps.layoutFlows(doc));
	});

	it("counts the index among the children left once the named ones are out", () => {
		const forward = twoFlowsDoc();
		docOps.placeInFlow(forward, "flow-1", ["para"], 1);
		expect(childIdsOf(forward, "flow-1")).toEqual(["box", "para", "figure"]);

		const back = twoFlowsDoc();
		docOps.placeInFlow(back, "flow-1", ["figure"], 0);
		expect(childIdsOf(back, "flow-1")).toEqual(["figure", "para", "box"]);

		const several = twoFlowsDoc();
		docOps.placeInFlow(several, "flow-1", ["figure", "para"], 1);
		expect(childIdsOf(several, "flow-1")).toEqual(["box", "figure", "para"]);

		expectRefusedUnchanged(
			several,
			() => docOps.placeInFlow(several, "flow-1", ["para"], 3),
			/^index must be a whole number from 0 to 2, got 3$/,
		);
	});

	it("keeps the x of a child moved within its flow", () => {
		const doc = twoFlowsDoc();
		const boxX = readObject(doc, "box").x;
		const aX = readObject(doc, "a").x;

		docOps.placeInFlow(doc, "flow-1", ["figure", "box"], 0);

		expect(readObject(doc, "box").x).toBe(boxX);
		expect(readObject(doc, "a").x).toBe(aX);
	});

	it("moves a child of another flow across, to the inner left of the one it joins", () => {
		const doc = twoFlowsDoc();
		docOps.translateObjects(doc, ["flow-1"], 50, 0);

		docOps.placeInFlow(doc, "flow-1", ["other", "figure-2"], undefined);

		expect(childIdsOf(doc, "flow-2")).toEqual([]);
		expect(childIdsOf(doc, "flow-1").slice(-2)).toEqual(["other", "figure-2"]);
		expect(readObject(doc, "other").x).toBe(INNER_LEFT + 50);
		expect(readObject(doc, "e").x).toBe(INNER_LEFT + 50);
		expectValid(docOps.layoutFlows(doc));
	});

	it("moves nothing for an empty list, and checks the index all the same", () => {
		const doc = twoFlowsDoc();
		const json = JSON.stringify(doc);

		docOps.placeInFlow(doc, "flow-1", [], 3);

		expect(JSON.stringify(doc)).toBe(json);
		expectRefusedUnchanged(
			doc,
			() => docOps.placeInFlow(doc, "flow-1", [], 4),
			/^index must be a whole number from 0 to 3, got 4$/,
		);
	});

	it("refuses what a flow cannot stack, before anything moves", () => {
		const doc = twoFlowsDoc();
		const place = (ids: string[], index?: number) => () =>
			docOps.placeInFlow(doc, "flow-1", ids, index);

		expectRefusedUnchanged(
			doc,
			() => docOps.placeInFlow(doc, "box", ["outside"], undefined),
			/^box is "rect", not a flow$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["outside", "line", "outside"]),
			/^outside: given more than once$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["outside", "nope"]),
			/^object not found: nope$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["link"]),
			/^link: a connector follows the objects it joins and cannot be stacked in a flow$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["flow-2"]),
			/^flow-2: is a flow, which sits at the root and cannot be stacked in a flow$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["outside", "a", "la"]),
			/^a, la: sits in a group: take it out of the group first$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["outside"], 4),
			/^index must be a whole number from 0 to 3, got 4$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["outside"], 1.5),
			/^index must be a whole number from 0 to 3, got 1.5$/,
		);
	});

	it("refuses a body drawn from source at any depth, and an object with no box", () => {
		const sourceOps = createDocOps({
			plugins: [
				{
					id: "source-plugin",
					objects: { "source-card": sourceBodyDefinition },
				},
			],
		});
		const doc = sourceOps.layoutFlows(twoFlowsDoc());
		const [cardId, besideId] = sourceOps.addObjects(doc, [
			{ type: "source-card", x: 0, y: 0 },
			{ type: "rect", x: 300, y: 0, width: 10, height: 10 },
		]);
		const { groupId } = sourceOps.groupObjects(doc, [cardId, besideId]);
		const [soloId] = sourceOps.addObjects(doc, [
			{ type: "source-card", x: 0, y: 200 },
		]);

		expectRefusedUnchanged(
			doc,
			() => sourceOps.placeInFlow(doc, "flow-1", [soloId, groupId], undefined),
			new RegExp(
				`^${soloId}, ${groupId}: holds a body drawn from source, whose height a flow cannot measure to stack it`,
			),
		);

		const unknownDoc = docWithUnknownObject();
		unknownDoc.root.push({
			id: "flow-9",
			type: "flow",
			x: 0,
			y: 0,
			width: 300,
			children: [],
		} as unknown as ObjectDoc);
		expectRefusedUnchanged(
			unknownDoc,
			() => docOps.placeInFlow(unknownDoc, "flow-9", ["hexagram-1"], undefined),
			/^hexagram-1: has no box a flow could stack it by$/,
		);
	});
});

describe("removeFromFlow", () => {
	it("takes children out to the end of the root, each keeping its place", () => {
		const doc = twoFlowsDoc();
		const box = { ...readObject(doc, "box") };
		const para = { ...readObject(doc, "para") };

		docOps.removeFromFlow(doc, ["box", "para", "other"]);

		expect(rootIds(doc).slice(-3)).toEqual(["box", "para", "other"]);
		expect(childIdsOf(doc, "flow-1")).toEqual(["figure"]);
		expect(childIdsOf(doc, "flow-2")).toEqual(["figure-2"]);
		expect(readObject(doc, "box")).toEqual(box);
		expect(readObject(doc, "para")).toEqual(para);
		expect(para).toMatchObject({ textLayout: "block", width: 352 });

		const laidOut = docOps.layoutFlows(doc);
		expect(readObject(laidOut, "box")).toEqual(box);
		expect(readObject(laidOut, "a").y).toBe(CONTENT_TOP);
		expectValid(laidOut);
	});

	it("refuses what no flow holds directly, before anything moves", () => {
		const doc = twoFlowsDoc();

		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["box", "a", "outside"]),
			/^a, outside: is not a flow's own child, so there is no flow to take it out of; what a group holds leaves its group instead$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["box", "box"]),
			/^box: given more than once$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["box", "nope"]),
			/^object not found: nope$/,
		);
	});
});

describe("getFlowOutline", () => {
	it("reads a flow's direct children top to bottom, with their boxes and the start of their text", () => {
		const doc = twoFlowsDoc();
		docOps.setTexts(doc, [{ id: "box", text: "x".repeat(81) }]);

		const outline = docOps.getFlowOutline(doc, "flow-1");

		expect(outline.map(({ id, type }) => [id, type])).toEqual([
			["para", "text"],
			["box", "rect"],
			["figure", "group"],
		]);
		expect(outline[0]).toMatchObject({
			bounds: { x: INNER_LEFT, y: CONTENT_TOP },
			text: "Short.",
		});
		expect(outline[1].text).toBe(`${"x".repeat(80)}…`);
		expect(outline[2]).toMatchObject({
			bounds: docOps.getObjectBounds(doc, "figure"),
			text: null,
		});
	});

	it("reads an empty flow as an empty list, and refuses an id that is not a flow", () => {
		const doc = twoFlowsDoc();
		docOps.removeFromFlow(doc, ["other", "figure-2"]);

		expect(docOps.getFlowOutline(doc, "flow-2")).toEqual([]);
		expectRefused(
			() => docOps.getFlowOutline(doc, "figure"),
			/^figure is "group", not a flow$/,
		);
		expectRefused(
			() => docOps.getFlowOutline(doc, "nope"),
			/^object not found: nope$/,
		);
	});
});

describe("grouping in a flow", () => {
	it("refuses a grouping that would change a flow's order", () => {
		const doc = twoFlowsDoc();

		for (const run of [
			() => docOps.groupObjects(doc, ["box", "para"]),
			() => docOps.groupObjects(doc, ["box", "outside"]),
			() => docOps.dissolveGroup(doc, "figure"),
			() => docOps.addObjectsToGroup(doc, "figure", ["box"]),
			() => docOps.addObjectsToGroup(doc, "figure", ["other"]),
			() => docOps.addObjectsToGroup(doc, "loose", ["box"]),
		]) {
			expect(run).toThrow(FlowOrderKeptError);
		}
		expectRefusedUnchanged(
			doc,
			() => docOps.groupObjects(doc, ["box", "para"]),
			/^box, para: sits directly in a flow, whose order is the order it stacks its children in; restacking, grouping and ungrouping do not change it$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.dissolveGroups(doc, ["inner", "figure"]),
			/^ids\[1\] \(figure\): figure: sits directly in a flow/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.groupObjects(doc, ["outside", "flow-1"]),
			/^flow-1: is a flow, which sits at the root and cannot go into a group$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.addObjectsToGroup(doc, "flow-1", ["outside"]),
			/^flow-1 is "flow", not a group$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeObjectsFromGroup(doc, ["box"]),
			/^box: is not inside a group/,
		);
	});

	it("groups and ungroups inside a flow's group, the flow's order unchanged", () => {
		const doc = twoFlowsDoc();

		const { groupId } = docOps.groupObjects(doc, ["a", "b"]);
		expect(childIdsOf(doc, "figure")).toEqual([groupId, "inner"]);

		docOps.dissolveGroups(doc, ["inner", groupId]);
		expect(childIdsOf(doc, "figure")).toEqual(["a", "b", "c", "d"]);
		expect(childIdsOf(doc, "flow-1")).toEqual(["para", "box", "figure"]);
		expectValid(docOps.layoutFlows(doc));
	});

	it("takes a root object, or one a root group holds, into a flow's group where it lies", () => {
		const doc = twoFlowsDoc();
		const outside = { ...readObject(doc, "outside") };

		docOps.addObjectsToGroup(doc, "figure", ["outside"]);
		const { dissolvedGroupIds } = docOps.addObjectsToGroup(doc, "inner", [
			"la",
		]);

		expect(childIdsOf(doc, "figure")).toEqual(["a", "b", "inner", "outside"]);
		expect(childIdsOf(doc, "inner")).toEqual(["c", "d", "la"]);
		expect(readObject(doc, "outside")).toEqual(outside);
		expect(dissolvedGroupIds).toEqual(["loose"]);
		expectValid(docOps.layoutFlows(doc));
	});

	it("moves between groups inside one flow's group, and nowhere else", () => {
		const doc = twoFlowsDoc();

		docOps.addObjectsToGroup(doc, "inner", ["a"]);
		expect(childIdsOf(doc, "inner")).toEqual(["c", "d", "a"]);

		expectRefusedUnchanged(
			doc,
			() => docOps.addObjectsToGroup(doc, "figure", ["e"]),
			/^e: sits in a group a flow holds, and goes into no group but one inside that same group/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.addObjectsToGroup(doc, "loose", ["c"]),
			/^c: sits in a group a flow holds/,
		);
	});

	it("refuses a body drawn from source going into a flow's group", () => {
		const sourceOps = createDocOps({
			plugins: [
				{
					id: "source-plugin",
					objects: { "source-card": sourceBodyDefinition },
				},
			],
		});
		const doc = twoFlowsDoc();
		const [cardId] = sourceOps.addObjects(doc, [
			{ type: "source-card", x: 0, y: 0 },
		]);

		expectRefusedUnchanged(
			doc,
			() => sourceOps.addObjectsToGroup(doc, "inner", [cardId]),
			new RegExp(`^${cardId}: holds a body drawn from source`),
		);
		sourceOps.addObjectsToGroup(doc, "loose", [cardId]);
		expect(childIdsOf(doc, "loose")).toEqual(["la", "lb", cardId]);
	});

	it("takes what a flow's group holds out to the end of the root, where it lies", () => {
		const doc = twoFlowsDoc();
		const a = { ...readObject(doc, "a") };

		const result = docOps.removeObjectsFromGroup(doc, ["b", "a"]);

		expect(rootIds(doc).slice(-2)).toEqual(["b", "a"]);
		expect(readObject(doc, "a")).toEqual(a);
		// Left holding one group, the figure gives that group its place in the flow.
		expect(result.dissolvedGroupIds).toEqual(["figure"]);
		expect(childIdsOf(doc, "flow-1")).toEqual(["para", "box", "inner"]);
		expectValid(docOps.layoutFlows(doc));
	});

	it("takes what a deeper group holds out to just after that group, inside the flow's group", () => {
		const doc = twoFlowsDoc();

		const result = docOps.removeObjectsFromGroup(doc, ["c"]);

		expect(result.dissolvedGroupIds).toEqual(["inner"]);
		expect(childIdsOf(doc, "figure")).toEqual(["a", "b", "d", "c"]);
	});
});
