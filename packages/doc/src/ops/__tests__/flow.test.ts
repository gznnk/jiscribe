import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { DocOperationError } from "../errors";
import { docOps, expectValid, readObject } from "./support/docFixtures";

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
			/para: is a text a flow holds/,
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
		expectRefused(
			() => docOps.reorderObjects(doc, ["box"], "front"),
			/^box: sits in a flow/,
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

	it("refuses every grouping that would take a flow or what it holds", () => {
		const doc = flowDoc();
		const json = JSON.stringify(doc);

		expectRefused(
			() => docOps.groupObjects(doc, ["outside", "flow-1"]),
			/^flow-1: is a flow, which sits at the root/,
		);
		expectRefused(
			() => docOps.groupObjects(doc, ["box", "para"]),
			/^box, para: sits in a flow/,
		);
		expectRefused(
			() => docOps.addObjectsToGroup(doc, "figure", ["outside"]),
			/^figure: sits in a flow/,
		);
		expectRefused(
			() => docOps.addObjectsToGroup(doc, "flow-1", ["outside"]),
			/flow-1 is "flow", not a group/,
		);
		expectRefused(
			() => docOps.removeObjectsFromGroup(doc, ["a"]),
			/^a: sits in a flow/,
		);
		expectRefused(
			() => docOps.dissolveGroup(doc, "figure"),
			/^figure: sits in a flow/,
		);
		expectRefused(
			() => docOps.dissolveGroups(doc, ["figure"]),
			/figure: sits in a flow/,
		);
		expectRefused(
			() => docOps.findObjects(doc, { inGroup: "flow-1" }),
			/flow-1 is "flow", not a group/,
		);
		expect(JSON.stringify(doc)).toBe(json);
	});

	it("refuses to put a flow or what it holds into a group outside it", () => {
		const doc = flowDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 700, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 720, y: 0, width: 10, height: 10 },
		]);
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expectRefused(
			() => docOps.addObjectsToGroup(doc, groupId, ["flow-1"]),
			/^flow-1: is a flow/,
		);
		expectRefused(
			() => docOps.addObjectsToGroup(doc, groupId, ["box"]),
			/^box: sits in a flow/,
		);
		const json = JSON.stringify(doc);
		// Checked before any group is broken up, so the group outside stays whole
		expectRefused(
			() => docOps.dissolveGroups(doc, [groupId, "figure"]),
			/figure: sits in a flow/,
		);
		expect(JSON.stringify(doc)).toBe(json);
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
