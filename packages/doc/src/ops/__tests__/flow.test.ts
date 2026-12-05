import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { DocOperationError, FlowOrderKeptError } from "../errors";
import {
	docOps,
	expectValid,
	readObject,
	rootIds,
} from "./support/docFixtures";

// Room inside the default padding (24): x from 124 to 476; content from y 74.
const INNER_LEFT = 124;
const INNER_WIDTH = 352;
const CONTENT_TOP = 74;

/**
 * A rect at the root, and a flow at (100, 50) holding a text, a figure 120 high (a
 * rect and a group of two rects) and a text, laid out. A connector joins the root rect
 * to the figure's rect, and another the root rect to the first text.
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
					{
						id: "fig",
						type: "figure",
						x: 0,
						y: 0,
						width: 10,
						height: 120,
						children: [
							{ id: "box", type: "rect", x: 200, y: 0, width: 100, height: 60 },
							{
								id: "pair",
								type: "group",
								children: [
									{
										id: "a",
										type: "rect",
										x: 150,
										y: 70,
										width: 20,
										height: 20,
									},
									{
										id: "b",
										type: "rect",
										x: 180,
										y: 80,
										width: 20,
										height: 20,
									},
								],
							},
						],
					},
					{ id: "tail", type: "text", x: 0, y: 0, text: "Last." },
				],
			},
			{
				id: "link",
				type: "connector",
				points: [],
				source: { owner: { id: "outside" }, anchor: { kind: "center" } },
				target: { owner: { id: "box" }, anchor: { kind: "center" } },
			},
			{
				id: "text-link",
				type: "connector",
				points: [],
				source: { owner: { id: "outside" }, anchor: { kind: "center" } },
				target: { owner: { id: "para" }, anchor: { kind: "center" } },
			},
		] as unknown as ObjectDoc[],
	});

const expectRefused = (run: () => unknown, message: RegExp): void => {
	expect(run).toThrow(DocOperationError);
	expect(run).toThrow(message);
};

describe("a flow under the existing ops", () => {
	it("moves what it holds with it, a figure's shapes included", () => {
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

	it("keeps neither the x nor the y written to a text or a figure", () => {
		const doc = flowDoc();
		const fig = { ...readObject(doc, "fig") };
		const box = { ...readObject(doc, "box") };

		docOps.setPositions(doc, [
			{ id: "para", x: 300, y: 999 },
			{ id: "fig", x: 300, y: 999 },
		]);
		const laidOut = docOps.layoutFlows(doc);

		expect(readObject(laidOut, "para")).toMatchObject({
			x: INNER_LEFT,
			y: CONTENT_TOP,
		});
		expect(readObject(laidOut, "fig")).toMatchObject({ x: fig.x, y: fig.y });
		expect(readObject(laidOut, "box")).toMatchObject({ x: box.x, y: box.y });
	});

	it("moves a figure and what it holds down once the text above grows", () => {
		const doc = flowDoc();
		const figY = readObject(doc, "fig").y as number;
		const boxY = readObject(doc, "box").y as number;

		docOps.setTexts(doc, [
			{
				id: "para",
				text: "A paragraph long enough to wrap onto several lines at the width the flow gives it.",
			},
		]);
		const laidOut = docOps.layoutFlows(doc);

		const shift = (readObject(laidOut, "fig").y as number) - figY;
		expect(shift).toBeGreaterThan(0);
		expect(readObject(laidOut, "box").y).toBe(boxY + shift);
		expectValid(laidOut);
	});

	it("resizes a flow by width alone, its texts and figures taking the new width", () => {
		const doc = flowDoc();

		docOps.resizeObjects(doc, [{ id: "flow-1", width: 600 }]);
		const laidOut = docOps.layoutFlows(doc);

		expect(readObject(laidOut, "flow-1").width).toBe(600);
		expect(readObject(laidOut, "para").width).toBe(600 - 48);
		expect(readObject(laidOut, "fig")).toMatchObject({
			width: 600 - 48,
			height: 120,
		});
		expect(readObject(laidOut, "box")).toMatchObject({
			width: 100,
			height: 60,
		});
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

	it("skips a flow named among others, turning the others", () => {
		const doc = flowDoc();

		expect(docOps.setRotation(doc, ["flow-1", "outside"], 30)).toEqual({
			rotatedIds: ["outside"],
			ignoredIds: ["flow-1"],
		});
		expect(readObject(doc, "flow-1")).not.toHaveProperty("rotation");
		expect(readObject(doc, "outside")).toMatchObject({ rotation: 30 });
	});

	it("refuses to turn a text or a figure it holds, and turns what a figure holds", () => {
		const doc = flowDoc();

		expectRefused(
			() => docOps.setRotation(doc, ["para", "fig"], 30),
			/para, fig: is a text or a figure a flow holds/,
		);
		expect(docOps.setRotation(doc, ["box", "pair"], 30).rotatedIds).toEqual([
			"box",
			"pair",
		]);
	});

	it("refuses to align, distribute, lay out or restack a flow's own children", () => {
		const doc = flowDoc();
		const json = JSON.stringify(doc);

		expectRefused(
			() => docOps.alignObjects(doc, ["para", "outside"], "left"),
			/^para: sits in a flow/,
		);
		expectRefused(
			() =>
				docOps.distributeObjects(
					doc,
					["outside", "para", "tail"],
					"vertical",
					0,
				),
			/^para, tail: sits in a flow/,
		);
		expectRefused(
			() => docOps.layoutObjects(doc, ["outside", "fig"]),
			/^fig: is a figure, which its flow places; name the shapes it holds instead$/,
		);
		expect(() => docOps.reorderObjects(doc, ["fig"], "front")).toThrow(
			FlowOrderKeptError,
		);
		expectRefused(
			() => docOps.reorderObjects(doc, ["para"], "front"),
			/^para: sits directly in a flow, whose order is the order it stacks its children in/,
		);
		expect(JSON.stringify(doc)).toBe(json);
	});

	it("lays out a flow at the top level as the one box it is, carrying what it holds", () => {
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

	it("refuses to route by a flow's own child, and keeps a connector ending on its text", () => {
		const doc = flowDoc();

		expectRefused(
			() => docOps.routeConnectors(doc, ["fig"]),
			/^fig: is a figure, which its flow places; name the shapes it holds instead$/,
		);
		expectRefused(
			() => docOps.routeConnectors(doc, ["para"]),
			/^para: sits in a flow/,
		);
		const result = docOps.routeConnectors(doc, undefined);
		expect(result.keptConnectorIdsByReason).toEqual({
			flowEnd: ["text-link"],
		});
		expect(result.connectorIds).toEqual(["link"]);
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
		expectRefused(
			() => docOps.setExtraProps(doc, "fig", { width: 100 }),
			/^fig \("figure"\) sits in a flow, which sets its width itself/,
		);
		expect(JSON.stringify(doc)).toBe(json);

		expect(docOps.setExtraProps(doc, "flow-1", { padding: 10 })).toEqual([
			"padding",
		]);
	});

	it("refuses a replacement moving a flow's text, and keeps one changing the rest", () => {
		const doc = flowDoc();
		const para = docOps.getObject(doc, "para") as ObjectDoc & {
			x: number;
			y: number;
		};

		expectRefused(
			() =>
				docOps.replaceObject(doc, "para", {
					...para,
					x: para.x + 10,
				} as ObjectDoc),
			/^para \("text"\) sits in a flow, which sets its x itself/,
		);
		docOps.replaceObject(doc, "para", {
			...para,
			fontColor: "#ff0000",
		} as ObjectDoc);

		expect(readObject(doc, "para")).toMatchObject({
			x: para.x,
			y: para.y,
			fontColor: "#ff0000",
		});
	});

	it("deletes what a flow holds with it, and the connectors ending on what it held", () => {
		const doc = flowDoc();

		const result = docOps.deleteObjects(doc, ["flow-1"]);

		expect(result.cascadedIds).toEqual(["link", "text-link"]);
		expect(doc.root.map(({ id }) => id)).toEqual(["outside"]);
	});
});

/**
 * Two flows, laid out. At the root: a rect, a text, and a group of two texts.
 * `flow-1` at (100, 50) holds a text, a figure (a rect and a text) and a text;
 * `flow-2` at (100, 600) holds a text and a figure holding a rect.
 */
const twoFlowsDoc = (): CanvasDoc =>
	docOps.layoutFlows({
		version: 1,
		root: [
			{ id: "outside", type: "rect", x: 600, y: 0, width: 50, height: 50 },
			{ id: "note", type: "text", x: 600, y: 100, text: "A note." },
			{
				id: "loose",
				type: "group",
				children: [
					{ id: "la", type: "text", x: 700, y: 0, text: "One." },
					{ id: "lb", type: "text", x: 760, y: 0, text: "Two." },
				],
			},
			{
				id: "flow-1",
				type: "flow",
				x: 100,
				y: 50,
				width: 400,
				children: [
					{ id: "para", type: "text", x: 0, y: 0, text: "Short." },
					{
						id: "fig",
						type: "figure",
						x: 0,
						y: 0,
						width: 10,
						height: 100,
						children: [
							{ id: "box", type: "rect", x: 200, y: 0, width: 100, height: 60 },
							{ id: "caption", type: "text", x: 200, y: 70, text: "Fig." },
						],
					},
					{ id: "tail", type: "text", x: 0, y: 0, text: "Last." },
				],
			},
			{
				id: "flow-2",
				type: "flow",
				x: 100,
				y: 600,
				width: 400,
				children: [
					{ id: "other", type: "text", x: 0, y: 0, text: "Other." },
					{
						id: "fig-2",
						type: "figure",
						x: 0,
						y: 0,
						width: 10,
						height: 80,
						children: [
							{ id: "e", type: "rect", x: 130, y: 0, width: 20, height: 20 },
						],
					},
				],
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
	it("puts a root text in at the index, leaving its place to the flow", () => {
		const doc = twoFlowsDoc();
		const note = { ...readObject(doc, "note") };

		docOps.placeInFlow(doc, "flow-1", ["note"], 1);

		expect(childIdsOf(doc, "flow-1")).toEqual(["para", "note", "fig", "tail"]);
		expect(readObject(doc, "note")).toEqual(note);
		const laidOut = docOps.layoutFlows(doc);
		expect(readObject(laidOut, "note")).toMatchObject({
			x: INNER_LEFT,
			width: INNER_WIDTH,
		});
		expect(readObject(laidOut, "note").y).toBeGreaterThan(CONTENT_TOP);
		expectValid(laidOut);
	});

	it("counts the index among the children left once the named ones are out", () => {
		const forward = twoFlowsDoc();
		docOps.placeInFlow(forward, "flow-1", ["para"], 1);
		expect(childIdsOf(forward, "flow-1")).toEqual(["fig", "para", "tail"]);

		const back = twoFlowsDoc();
		docOps.placeInFlow(back, "flow-1", ["tail"], 0);
		expect(childIdsOf(back, "flow-1")).toEqual(["tail", "para", "fig"]);

		const several = twoFlowsDoc();
		docOps.placeInFlow(several, "flow-1", ["tail", "para"], 1);
		expect(childIdsOf(several, "flow-1")).toEqual(["fig", "tail", "para"]);

		expectRefusedUnchanged(
			several,
			() => docOps.placeInFlow(several, "flow-1", ["para"], 3),
			/^index must be a whole number from 0 to 2, got 3$/,
		);
	});

	it("moves a text and a figure of another flow across, what the figure holds following it", () => {
		const doc = twoFlowsDoc();
		const e = { ...readObject(doc, "e") };
		const figBefore = { ...readObject(doc, "fig-2") };

		docOps.placeInFlow(doc, "flow-1", ["other", "fig-2"], undefined);
		const laidOut = docOps.layoutFlows(doc);

		expect(childIdsOf(laidOut, "flow-2")).toEqual([]);
		expect(childIdsOf(laidOut, "flow-1").slice(-2)).toEqual(["other", "fig-2"]);
		const fig = readObject(laidOut, "fig-2");
		expect(readObject(laidOut, "e")).toMatchObject({
			x: (e.x as number) + (fig.x as number) - (figBefore.x as number),
			y: (e.y as number) + (fig.y as number) - (figBefore.y as number),
		});
		expectValid(laidOut);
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

	it("refuses what a flow cannot hold, before anything moves", () => {
		const doc = twoFlowsDoc();
		const place = (ids: string[], index?: number) => () =>
			docOps.placeInFlow(doc, "flow-1", ids, index);

		expectRefusedUnchanged(
			doc,
			() => docOps.placeInFlow(doc, "fig", ["note"], undefined),
			/^fig is "figure", not a flow$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["note", "other", "note"]),
			/^note: given more than once$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["note", "nope"]),
			/^object not found: nope$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["flow-2"]),
			/^flow-2: is a flow, which sits at the root and cannot be stacked in a flow$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["note", "outside", "loose", "box"]),
			/^outside, loose, box: is neither a text nor a figure, and a flow holds nothing else directly: put it in a figure \(place_in_figure, or an add_objects entry's figureId\)$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["note", "caption"]),
			/^caption: sits in a figure: take it out with remove_from_figure first$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["note", "la"]),
			/^la: sits in a group: take it out of the group first$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["note"], 4),
			/^index must be a whole number from 0 to 3, got 4$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["note"], 1.5),
			/^index must be a whole number from 0 to 3, got 1.5$/,
		);
	});
});

describe("removeFromFlow", () => {
	it("takes texts out to the end of the root, each keeping its place", () => {
		const doc = twoFlowsDoc();
		const para = { ...readObject(doc, "para") };

		docOps.removeFromFlow(doc, ["para", "other"]);

		expect(rootIds(doc).slice(-2)).toEqual(["para", "other"]);
		expect(childIdsOf(doc, "flow-1")).toEqual(["fig", "tail"]);
		expect(childIdsOf(doc, "flow-2")).toEqual(["fig-2"]);
		expect(readObject(doc, "para")).toEqual(para);
		expect(para).toMatchObject({ textLayout: "block", width: INNER_WIDTH });

		const laidOut = docOps.layoutFlows(doc);
		expect(readObject(laidOut, "para")).toEqual(para);
		expect(readObject(laidOut, "fig").y).toBe(CONTENT_TOP);
		expectValid(laidOut);
	});

	it("refuses a figure and what no flow holds directly, before anything moves", () => {
		const doc = twoFlowsDoc();

		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["para", "box", "outside"]),
			/^box, outside: is not a flow's own child, so there is no flow to take it out of; what a figure holds leaves it with remove_from_figure, and what a group holds with remove_from_group$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["para", "fig"]),
			/^fig: is a figure, which sits in nothing but a flow/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["para", "para"]),
			/^para: given more than once$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["para", "nope"]),
			/^object not found: nope$/,
		);
	});
});

describe("getFlowOutline", () => {
	it("reads a flow's texts and figures top to bottom, a figure with the ids it holds", () => {
		const doc = twoFlowsDoc();
		docOps.setTexts(doc, [{ id: "tail", text: "x".repeat(81) }]);

		const outline = docOps.getFlowOutline(doc, "flow-1");

		expect(outline.map(({ id, type }) => [id, type])).toEqual([
			["para", "text"],
			["fig", "figure"],
			["tail", "text"],
		]);
		expect(outline[0]).toMatchObject({
			bounds: { x: INNER_LEFT, y: CONTENT_TOP },
			text: "Short.",
		});
		expect(outline[0]).not.toHaveProperty("memberIds");
		expect(outline[1]).toEqual({
			id: "fig",
			type: "figure",
			bounds: docOps.getObjectBounds(doc, "fig"),
			text: null,
			memberIds: ["box", "caption"],
		});
		expect(outline[2].text).toBe(`${"x".repeat(80)}…`);
	});

	it("reads an empty flow as an empty list, and refuses an id that is not a flow", () => {
		const doc = twoFlowsDoc();
		docOps.removeFromFlow(doc, ["other"]);
		docOps.deleteObjects(doc, ["fig-2"]);

		expect(docOps.getFlowOutline(doc, "flow-2")).toEqual([]);
		expectRefused(
			() => docOps.getFlowOutline(doc, "fig"),
			/^fig is "figure", not a flow$/,
		);
		expectRefused(
			() => docOps.getFlowOutline(doc, "nope"),
			/^object not found: nope$/,
		);
	});
});

describe("grouping a flow's own children", () => {
	it("refuses a grouping that would change a flow's order", () => {
		const doc = twoFlowsDoc();

		for (const run of [
			() => docOps.groupObjects(doc, ["para", "fig"]),
			() => docOps.addObjectsToGroup(doc, "loose", ["para"]),
			() => docOps.addObjectsToGroup(doc, "loose", ["fig"]),
		]) {
			expect(run).toThrow(FlowOrderKeptError);
		}
		expectRefusedUnchanged(
			doc,
			() => docOps.groupObjects(doc, ["para", "tail"]),
			/^para, tail: sits directly in a flow, whose order is the order it stacks its children in; restacking, grouping and ungrouping do not change it$/,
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
			() => docOps.removeObjectsFromGroup(doc, ["para"]),
			/^para: is not inside a group/,
		);
	});
});
