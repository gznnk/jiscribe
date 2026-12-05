import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import { docOps, expectValid, readObject } from "./support/docFixtures";
import { sourceBodyDefinition } from "./support/pluginFixtures";

// Room inside the default padding (24) of a flow at (100, 50) 400 wide: x from 124,
// 352 wide.
const INNER_LEFT = 124;
const INNER_WIDTH = 352;

/**
 * A flow at (100, 50) holding a text, a figure 200 high (a rect and a group of two
 * rects), and a rect below it; and a second, empty flow at (700, 50). Laid out.
 */
const figureDoc = (): CanvasDoc =>
	docOps.layoutFlows({
		version: 1,
		root: [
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
						height: 200,
						children: [
							{ id: "r", type: "rect", x: 150, y: 120, width: 40, height: 40 },
							{
								id: "g",
								type: "group",
								children: [
									{
										id: "a",
										type: "rect",
										x: 200,
										y: 140,
										width: 20,
										height: 20,
									},
									{
										id: "b",
										type: "rect",
										x: 240,
										y: 140,
										width: 20,
										height: 20,
									},
								],
							},
						],
					},
					{ id: "below", type: "rect", x: 0, y: 0, width: 100, height: 60 },
				],
			},
			{ id: "flow-2", type: "flow", x: 700, y: 50, width: 300, children: [] },
			{ id: "loose", type: "rect", x: 0, y: 600, width: 30, height: 30 },
		] as unknown as ObjectDoc[],
	});

const childIdsOf = (doc: CanvasDoc, id: string): string[] =>
	(readObject(doc, id).children as ObjectDoc[]).map((child) => child.id);

/** Run `run` expecting a refusal, and check the document was left exactly as it was. */
const expectRefusedUnchanged = (
	doc: CanvasDoc,
	run: () => unknown,
	message: RegExp,
): void => {
	const json = JSON.stringify(doc);
	expect(run).toThrow(DocOperationError);
	expect(run).toThrow(message);
	expect(JSON.stringify(doc)).toBe(json);
};

describe("a figure under the existing ops", () => {
	it("is laid out across the flow's inner width, and resized by height, restacking what is below", () => {
		const doc = figureDoc();
		expect(readObject(doc, "fig")).toMatchObject({
			x: INNER_LEFT,
			width: INNER_WIDTH,
			height: 200,
		});
		const belowY = readObject(doc, "below").y as number;

		docOps.resizeObjects(doc, [{ id: "fig", height: 300 }]);
		const laidOut = docOps.layoutFlows(doc);

		expect(readObject(laidOut, "fig")).toMatchObject({
			width: INNER_WIDTH,
			height: 300,
		});
		expect(readObject(laidOut, "below").y).toBe(belowY + 100);
		expectValid(laidOut);
	});

	it("refuses a width, a height under 40, and a turn", () => {
		const doc = figureDoc();

		expectRefusedUnchanged(
			doc,
			() => docOps.resizeObjects(doc, [{ id: "fig", width: 200 }]),
			/fig.*sets its width to the flow's inner width; resize it by height alone, or resize the flow/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.resizeObjects(doc, [{ id: "fig", height: 39 }]),
			/height/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.setRotation(doc, ["fig"], 90),
			/fig: is a text or a figure a flow holds/,
		);
	});

	it("is not taken out of a flow, and moves to another with what it holds", () => {
		const doc = figureDoc();
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFlow(doc, ["fig"]),
			/^fig: is a figure, which sits in nothing but a flow/,
		);
		const rBefore = { ...readObject(doc, "r") };
		const figBefore = { ...readObject(doc, "fig") };

		docOps.placeInFlow(doc, "flow-2", ["fig"], undefined);
		const laidOut = docOps.layoutFlows(doc);

		expect(childIdsOf(laidOut, "flow-2")).toEqual(["fig"]);
		const fig = readObject(laidOut, "fig");
		expect(fig).toMatchObject({ x: 724, width: 300 - 48, height: 200 });
		expect(readObject(laidOut, "r")).toMatchObject({
			x: (rBefore.x as number) + (fig.x as number) - (figBefore.x as number),
			y: (rBefore.y as number) + (fig.y as number) - (figBefore.y as number),
		});
		expectValid(laidOut);
	});

	it("keeps what it holds in it: neither placed in a flow nor grouped out", () => {
		const doc = figureDoc();

		expectRefusedUnchanged(
			doc,
			() => docOps.placeInFlow(doc, "flow-2", ["r"], undefined),
			/^r: sits in a figure, whose shapes stay in it/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.addObjectsToGroup(doc, "fig", ["loose"]),
			/^fig is "figure", not a group$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.addObjectsToGroup(doc, "g", ["below"]),
			/^below: sits directly in a flow/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeObjectsFromGroup(doc, ["r"]),
			/^r: is not inside a group/,
		);
		const [besideId] = docOps.addObjects(doc, [
			{ type: "rect", x: 100, y: 600, width: 30, height: 30 },
		]);
		const { groupId } = docOps.groupObjects(doc, ["loose", besideId]);
		expectRefusedUnchanged(
			doc,
			() => docOps.addObjectsToGroup(doc, groupId, ["r", "a"]),
			/^r, a: sits in a figure, and goes into no group but one inside that same figure; nothing takes it out of the figure yet$/,
		);
	});

	it("groups, regroups and ungroups inside it, leaving the flow's order alone", () => {
		const doc = figureDoc();

		// A group in it takes an object from the top level, where it lies, and one
		// taken out of that group stays in the figure.
		const loose = { ...readObject(doc, "loose") };
		docOps.addObjectsToGroup(doc, "g", ["loose"]);
		expect(childIdsOf(doc, "g")).toEqual(["a", "b", "loose"]);
		expect(readObject(doc, "loose")).toEqual(loose);
		docOps.removeObjectsFromGroup(doc, ["loose"]);
		expect(childIdsOf(doc, "fig")).toEqual(["r", "g", "loose"]);
		docOps.deleteObjects(doc, ["loose"]);

		docOps.addObjectsToGroup(doc, "g", ["r"]);
		expect(childIdsOf(doc, "g")).toEqual(["a", "b", "r"]);
		docOps.dissolveGroup(doc, "g");
		expect(childIdsOf(doc, "fig")).toEqual(["a", "b", "r"]);
		const { groupId } = docOps.groupObjects(doc, ["a", "r"]);
		expect(childIdsOf(doc, "fig")).toEqual([groupId, "b"]);
		expect(childIdsOf(doc, "flow-1")).toEqual(["para", "fig", "below"]);
		expectValid(docOps.layoutFlows(doc));
	});

	it("takes a body drawn from source, which a group in a flow refuses", () => {
		const sourceOps = createDocOps({
			plugins: [
				{
					id: "source-plugin",
					objects: { "source-card": sourceBodyDefinition },
				},
			],
		});
		const doc = figureDoc();
		const [cardId] = sourceOps.addObjects(doc, [
			{ type: "source-card", x: 150, y: 200 },
		]);
		// Into the figure's group, and with the figure into another flow.
		sourceOps.addObjectsToGroup(doc, "g", [cardId]);
		sourceOps.placeInFlow(doc, "flow-2", ["fig"], undefined);

		expect(childIdsOf(doc, "g")).toContain(cardId);
		expect(childIdsOf(doc, "flow-2")).toEqual(["fig"]);
	});

	it("keeps an object taken out of a group inside it in the figure", () => {
		const doc = figureDoc();

		docOps.removeObjectsFromGroup(doc, ["a"]);

		// The group left with one member is dissolved too.
		expect(childIdsOf(doc, "fig")).toEqual(["r", "b", "a"]);
		expectValid(docOps.layoutFlows(doc));
	});

	it("is deleted with what it holds", () => {
		const doc = figureDoc();

		docOps.deleteObjects(doc, ["fig"]);

		expect(childIdsOf(doc, "flow-1")).toEqual(["para", "below"]);
		expect(JSON.stringify(doc)).not.toMatch(/"id":"(r|g|a|b)"/);
	});
});

describe("adding a figure", () => {
	it("takes a height and refuses a width", () => {
		const doc = figureDoc();

		const [figureId] = docOps.addObjects(doc, [
			{ type: "figure", x: 0, y: 0, height: 120 },
		]);
		expect(readObject(doc, figureId)).toMatchObject({
			type: "figure",
			height: 120,
			children: [],
		});
		docOps.placeInFlow(doc, "flow-2", [figureId], undefined);
		expectValid(docOps.layoutFlows(doc));

		expectRefusedUnchanged(
			doc,
			() =>
				docOps.addObjects(doc, [{ type: "figure", x: 0, y: 0, width: 200 }]),
			/object type "figure" takes no width: the flow it is put in sets its width/,
		);
	});
});
