import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import {
	docOps,
	expectValid,
	readObject,
	rootIds,
} from "./support/docFixtures";
import { sourceBodyDefinition } from "./support/pluginFixtures";

// Room inside the default padding (24) of a flow at (100, 50) 400 wide: x from 124,
// 352 wide.
const INNER_LEFT = 124;
const INNER_WIDTH = 352;

/**
 * A flow at (100, 50) holding a text, a figure 200 high (a rect and a group of two
 * rects), and a text below it; and a second, empty flow at (700, 50). Laid out.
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
					{ id: "below", type: "text", x: 0, y: 0, text: "Below." },
				],
			},
			{ id: "flow-2", type: "flow", x: 700, y: 50, width: 300, children: [] },
			{ id: "loose", type: "rect", x: 0, y: 600, width: 30, height: 30 },
		] as unknown as ObjectDoc[],
	});

const rootIdsOfType = (doc: CanvasDoc, type: string): string[] =>
	doc.root.filter((object) => object.type === type).map(({ id }) => id);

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

	it("keeps what it holds out of a flow and out of the groups outside it", () => {
		const doc = figureDoc();

		expectRefusedUnchanged(
			doc,
			() => docOps.placeInFlow(doc, "flow-2", ["r"], undefined),
			/^r: is neither a text nor a figure/,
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
			/^r, a: sits in a figure and goes into no group outside it: take it out with remove_from_figure, or move it to another figure with place_in_figure, first$/,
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

	it("takes a body drawn from source, and moves to another flow holding one", () => {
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

describe("what a figure holds, under the arranging ops", () => {
	/** {@link figureDoc} with a connector from `r` to `a`. */
	const connectedDoc = (): CanvasDoc => {
		const doc = figureDoc();
		docOps.connect(doc, { sourceId: "r", targetId: "a" });
		return doc;
	};

	it("aligns, distributes and restacks shapes in a figure as anywhere", () => {
		const doc = figureDoc();

		docOps.alignObjects(doc, ["r", "g"], "top");
		expect(readObject(doc, "r").y).toBe(readObject(doc, "a").y);

		docOps.distributeObjects(doc, ["r", "g"], "horizontal", 10);
		expect(readObject(doc, "a").x).toBe(
			(readObject(doc, "r").x as number) + 50,
		);

		docOps.reorderObjects(doc, ["r"], "front");
		expect(childIdsOf(doc, "fig")).toEqual(["g", "r"]);
		expect(childIdsOf(doc, "flow-1")).toEqual(["para", "fig", "below"]);
	});

	it("lays out shapes in a figure, keeping them in it", () => {
		const doc = connectedDoc();

		const result = docOps.layoutObjects(doc, ["r", "g"]);

		expect(result.nodeIds).toEqual(["r", "a", "b"]);
		expect(readObject(doc, "a").y as number).toBeGreaterThan(
			(readObject(doc, "r").y as number) + 40,
		);
		expect(childIdsOf(doc, "fig")).toEqual(["r", "g"]);
		expect(docOps.layoutFlows(doc), "the flow lays out the same").toBe(doc);
	});

	it("routes connectors between shapes in a figure, around the shapes in between", () => {
		const doc = figureDoc();
		docOps.connect(doc, { sourceId: "r", targetId: "b" });
		const [connectorId] = rootIdsOfType(doc, "connector");

		const result = docOps.routeConnectors(doc, ["r", "g"]);

		expect(result.connectorIds).toEqual([connectorId]);
		expect(result.keptConnectorIdsByReason).toEqual({});
		// a sits between r and b, level with both: the route runs beneath it, end to end.
		const a = readObject(doc, "a") as { [key: string]: number };
		const points = readObject(doc, connectorId).points as {
			x: number;
			y: number;
		}[];
		expect(points.length).toBeGreaterThan(0);
		for (const point of points) {
			expect(point.y).toBeGreaterThan(a.y + a.height);
		}
		expect(points[0].x).toBeLessThan(a.x);
		expect(points[points.length - 1].x).toBeGreaterThan(a.x + a.width);
	});

	it("routes across a flow and its figure, which hold what is routed around and are not in the way", () => {
		const doc = figureDoc();
		// Level with the figure and above everything it holds, on either side of the flow.
		const [westId, eastId] = docOps.addObjects(doc, [
			{ type: "rect", x: 20, y: 200, width: 40, height: 40 },
			{ type: "rect", x: 560, y: 200, width: 40, height: 40 },
		]);
		docOps.connect(doc, { sourceId: westId, targetId: eastId });
		const [connectorId] = rootIdsOfType(doc, "connector");

		docOps.routeConnectors(doc, [westId, eastId]);

		expect(readObject(doc, connectorId)).toMatchObject({
			source: { anchor: { kind: "edge", side: "right", t: 0.5 } },
			target: { anchor: { kind: "edge", side: "left", t: 0.5 } },
			points: [],
		});
	});
});

describe("placeInFigure", () => {
	it("appends top-level objects and a top-level group in the order given, each keeping its place", () => {
		const doc = figureDoc();
		const [rectId, otherId] = docOps.addObjects(doc, [
			{ type: "rect", x: 10, y: 700, width: 30, height: 30 },
			{ type: "rect", x: 60, y: 700, width: 30, height: 30 },
		]);
		const { groupId } = docOps.groupObjects(doc, [rectId, otherId]);
		const loose = { ...readObject(doc, "loose") };

		docOps.placeInFigure(doc, "fig", ["loose", groupId]);

		expect(childIdsOf(doc, "fig")).toEqual(["r", "g", "loose", groupId]);
		expect(readObject(doc, "loose")).toEqual(loose);
		expect(rootIds(doc)).toEqual(["flow-1", "flow-2"]);
		expectValid(docOps.layoutFlows(doc));
	});

	it("moves an object from another figure", () => {
		const doc = figureDoc();
		const [otherFigureId] = docOps.addObjects(doc, [
			{ type: "figure", x: 0, y: 0, height: 100 },
		]);
		docOps.placeInFlow(doc, "flow-2", [otherFigureId], undefined);

		docOps.placeInFigure(doc, otherFigureId, ["r", "g"]);

		expect(childIdsOf(doc, "fig")).toEqual([]);
		expect(childIdsOf(doc, otherFigureId)).toEqual(["r", "g"]);
		expectValid(docOps.layoutFlows(doc));
	});

	it("refuses what cannot go into a figure, before anything moves", () => {
		const doc = figureDoc();
		docOps.connect(doc, { sourceId: "loose", targetId: "r" });
		const connectorId = rootIdsOfType(doc, "connector")[0];
		const place = (ids: string[]) => () =>
			docOps.placeInFigure(doc, "fig", ids);

		expectRefusedUnchanged(
			doc,
			() => docOps.placeInFigure(doc, "g", ["loose"]),
			/^g is "group", not a figure$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["loose", "loose"]),
			/^loose: given more than once$/,
		);
		expectRefusedUnchanged(doc, place(["nope"]), /^object not found: nope$/);
		expectRefusedUnchanged(
			doc,
			place([connectorId]),
			/a connector follows the objects it joins and stays at the top level$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["flow-2"]),
			/^flow-2: is a flow, which sits at the top level and cannot go into a figure$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["fig"]),
			/^fig: is a figure, which sits directly in a flow and cannot go into a figure$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["loose", "para"]),
			/^para: sits directly in a flow: take it out with remove_from_flow first$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["loose", "r"]),
			/^r: already sits directly in fig$/,
		);
		expectRefusedUnchanged(
			doc,
			place(["loose", "a"]),
			/^a: sits in a group: take it out with remove_from_group first$/,
		);
	});
});

describe("removeFromFigure", () => {
	it("takes objects a figure holds directly to the end of the root, each keeping its place", () => {
		const doc = figureDoc();
		const r = { ...readObject(doc, "r") };
		const figHeight = readObject(doc, "fig").height;

		docOps.removeFromFigure(doc, ["g", "r"]);

		expect(rootIds(doc).slice(-2)).toEqual(["g", "r"]);
		expect(childIdsOf(doc, "fig")).toEqual([]);
		expect(readObject(doc, "r")).toEqual(r);
		expect(readObject(doc, "fig").height).toBe(figHeight);
		expectValid(docOps.layoutFlows(doc));
	});

	it("refuses what no figure holds directly, before anything moves", () => {
		const doc = figureDoc();

		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFigure(doc, ["r", "loose", "para"]),
			/^loose, para: is in no figure, so there is no figure to take it out of$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFigure(doc, ["r", "a"]),
			/^a: sits in a group inside a figure: remove_from_group takes it out of the group, leaving it in the figure$/,
		);
		expectRefusedUnchanged(
			doc,
			() => docOps.removeFromFigure(doc, ["r", "r"]),
			/^r: given more than once$/,
		);
	});
});
