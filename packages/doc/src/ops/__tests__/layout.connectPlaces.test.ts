import { describe, expect, it } from "vitest";

import { emptyDoc, readObject } from "./support/docFixtures";
import { rowCardDefinition } from "./support/pluginFixtures";
import { addRowCard, onPoint, rowCardDocOps } from "./support/rowCardFixtures";
import { createFrameObjectFactory } from "../../definitions/factories/createFrameObjectFactory";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ConnectorDoc } from "../../model/objects/connector/ConnectorDoc";
import type { ConnectParams } from "../connectors";
import { createDocOps } from "../createDocOps";

/** `row-card-1` and `row-card-2`, on one spot. */
const twoCards = (): CanvasDoc => {
	const doc = emptyDoc();
	addRowCard(doc, 0, 0);
	addRowCard(doc, 0, 0);
	return doc;
};

/**
 * Join the first card's top row to the second's bottom one, out of the far side of
 * either when they stand left to right, by a route to be replaced.
 */
const connectRows = (
	doc: CanvasDoc,
	params: Partial<ConnectParams> = {},
): void => {
	rowCardDocOps.connect(doc, {
		sourceId: "row-card-1",
		targetId: "row-card-2",
		sourceAnchor: "row:0:left",
		targetAnchor: "row:3:right",
		points: [{ x: 5, y: 5 }],
		...params,
	});
};

describe("layoutObjects with ends on places their owner's type declares", () => {
	it.each([
		["LR", "row:0:right", "row:3:left", [140, 20], [140, 80]],
		["RL", "row:0:left", "row:3:right", [140, 20], [140, 80]],
		["TB", "row:0:left", "row:3:left", [-30, 20], [-30, 260]],
		["BT", "row:0:left", "row:3:left", [-30, 200], [-30, 80]],
	] as const)(
		"keeps each end on its row in %s, at the side the route comes out best from, and writes the route",
		(direction, sourceAnchor, targetAnchor, ...corners) => {
			const doc = twoCards();
			connectRows(doc);

			const result = rowCardDocOps.layoutObjects(doc, undefined, { direction });

			expect(result.connectorIds).toEqual(["connector-1"]);
			expect(readObject(doc, "connector-1")).toMatchObject({
				source: onPoint("row-card-1", sourceAnchor),
				target: onPoint("row-card-2", targetAnchor),
				points: corners.map(([x, y]) => ({ x, y })),
			});
		},
	);

	it("puts the other end of the line on a side as any other's", () => {
		const doc = emptyDoc();
		addRowCard(doc, 0, 0);
		const box = { x: 0, y: 0, width: 100, height: 50 };
		rowCardDocOps.addObject(doc, "rect", box);
		connectRows(doc, { targetId: "rect-1", targetAnchor: "topCenter" });

		rowCardDocOps.layoutObjects(doc, undefined, { direction: "LR" });

		expect(readObject(doc, "connector-1")).toMatchObject({
			source: onPoint("row-card-1", "row:0:right"),
			target: { anchor: { kind: "edge", side: "left", t: 0.5 } },
			points: [
				{ x: 140, y: 20 },
				{ x: 140, y: 50 },
			],
		});
	});

	it("leaves an end on a point in no place, turns the other, and leaves the route to the engine", () => {
		const doc = twoCards();
		connectRows(doc, { targetAnchor: "tip" });

		rowCardDocOps.layoutObjects(doc, undefined, { direction: "LR" });

		const connector = readObject(doc, "connector-1");
		expect(connector).toMatchObject({
			source: onPoint("row-card-1", "row:0:right"),
			target: onPoint("row-card-2", "tip"),
		});
		expect(connector).not.toHaveProperty("points");
	});

	it.each([
		["is turned", { rotation: 30 }],
		["is flipped", { flipX: true }],
		["has the row past its bottom", { rows: [1.2, 0.5] }],
	])(
		"leaves an end on a card that %s, and the route to the engine",
		(_, fields) => {
			const doc = twoCards();
			Object.assign(readObject(doc, "row-card-1"), fields);
			connectRows(doc);

			rowCardDocOps.layoutObjects(doc, undefined, { direction: "LR" });

			const connector = readObject(doc, "connector-1");
			expect(connector).toMatchObject({
				source: onPoint("row-card-1", "row:0:left"),
				target: onPoint("row-card-2", "row:3:left"),
			});
			expect(connector).not.toHaveProperty("points");
		},
	);

	it("turns the ends of a curved line, its label left and no route written", () => {
		const doc = twoCards();
		connectRows(doc, { routing: "curved" });
		const label = { text: "go", position: 0.2, offset: 12 };
		readObject(doc, "connector-1").label = { ...label };

		rowCardDocOps.layoutObjects(doc, undefined, { direction: "LR" });

		const connector = readObject(doc, "connector-1");
		expect(connector).toMatchObject({
			source: onPoint("row-card-1", "row:0:right"),
			target: onPoint("row-card-2", "row:3:left"),
			routing: "curved",
			label,
		});
		expect(connector).not.toHaveProperty("points");
	});

	it("moves a label onto the route", () => {
		const doc = twoCards();
		connectRows(doc);
		readObject(doc, "connector-1").label = {
			text: "go",
			position: 0.2,
			offset: 12,
		};

		rowCardDocOps.layoutObjects(doc, undefined);

		expect(readObject(doc, "connector-1").label).toEqual({
			text: "go",
			position: 0.5,
			offset: 0,
		});
	});

	it("runs the route past an arrowhead of the size it is drawn", () => {
		const bendXAt = (
			style: Pick<ConnectorDoc, "strokeWidth" | "arrowScale">,
		): number => {
			const doc = twoCards();
			connectRows(doc, { startArrow: "CrowFootZeroMany" });
			const connector = readObject(doc, "connector-1");
			Object.assign(connector, style);
			rowCardDocOps.layoutObjects(doc, undefined, { direction: "LR" });
			return (connector.points as { x: number }[])[0].x;
		};

		// 18.45 long at a stroke width of 1 (2 unless it is set), and 8 to clear it, off the
		// card's side at x 100.
		expect(bendXAt({})).toBe(Math.round(100 + 18.45 * 2 + 8));
		expect(bendXAt({ strokeWidth: 3 })).toBe(Math.round(100 + 18.45 * 3 + 8));
		expect(bendXAt({ arrowScale: 2 })).toBe(Math.round(100 + 18.45 * 4 + 8));
	});

	it("empties a self loop's route, its ends kept, and runs the others past its arrowheads", () => {
		const doc = twoCards();
		connectRows(doc);
		connectRows(doc, {
			targetId: "row-card-1",
			sourceAnchor: "row:1:right",
			targetAnchor: "row:2:right",
			startArrow: "CrowFootZeroMany",
		});

		const result = rowCardDocOps.layoutObjects(doc, undefined, {
			direction: "LR",
		});

		expect(result).toMatchObject({
			connectorIds: ["connector-1", "connector-2"],
			unroutableConnectorIds: [],
		});
		// At x 140 without the loop.
		expect(readObject(doc, "connector-1").points).toEqual([
			{ x: 145, y: 20 },
			{ x: 145, y: 80 },
		]);
		const loop = readObject(doc, "connector-2");
		expect(loop).toMatchObject({
			source: onPoint("row-card-1", "row:1:right"),
			target: onPoint("row-card-1", "row:2:right"),
		});
		expect(loop).not.toHaveProperty("points");
	});

	it.each([
		["TB", "row:2:left", "right"],
		// The region stands above the card, whose row has no point on its top.
		["LR", "row:2:right", "bottom"],
	] as const)(
		"turns an end on a line to a container shape in %s to %s, the point its row has on the side facing it if any",
		(direction, sourceAnchor, targetSide) => {
			const doc = emptyDoc();
			const region = { x: 0, y: 0, width: 400, height: 300 };
			rowCardDocOps.addObject(doc, "region", region);
			for (const [x, y] of [
				[50, 60],
				[200, 200],
			]) {
				const box = { x, y, width: 100, height: 50 };
				rowCardDocOps.addObject(doc, "rect", box);
			}
			addRowCard(doc, 700, 0);
			rowCardDocOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" });
			rowCardDocOps.connect(doc, {
				sourceId: "row-card-1",
				targetId: "region-1",
				sourceAnchor: "row:2:right",
				points: [{ x: 5, y: 5 }],
			});

			rowCardDocOps.layoutObjects(doc, undefined, { direction });

			const connector = readObject(doc, "connector-2");
			expect(connector).toMatchObject({
				source: onPoint("row-card-1", sourceAnchor),
				target: { anchor: { kind: "edge", side: targetSide } },
			});
			expect(connector).not.toHaveProperty("points");
		},
	);

	it("runs a line out of a group as close by the cards in it as if there were none", () => {
		const doc = twoCards();
		addRowCard(doc, 0, 0);
		connectRows(doc);
		connectRows(doc, { sourceId: "row-card-2", targetId: "row-card-3" });
		rowCardDocOps.groupObjects(doc, ["row-card-1", "row-card-2"]);

		rowCardDocOps.layoutObjects(doc, undefined);

		// 30 off the cards, 10 inside where a container shape would have its frame.
		expect(readObject(doc, "connector-2").points).toEqual([
			{ x: 130, y: 200 },
			{ x: 130, y: 480 },
		]);
	});

	it("empties the route of a line no way is found for, its ends kept", () => {
		const footedDefinition = {
			...rowCardDefinition,
			features: { ...rowCardDefinition.features, type: "footed" },
			extraConnectPointIds: () => ["foot"],
			layoutConnectPlaces: () => [{ bottom: { id: "foot", t: 0.5 } }],
			factory: createFrameObjectFactory({
				type: "footed",
				width: 100,
				height: 100,
			}),
		};
		const docOps = createDocOps({
			plugins: [
				{
					id: "footed-plugin",
					objects: { footed: footedDefinition, "row-card": rowCardDefinition },
				},
			],
		});
		const doc = emptyDoc();
		docOps.addObject(doc, "footed", { x: 0, y: 0 });
		docOps.addObject(doc, "row-card", { x: 0, y: 300 });
		docOps.connect(doc, {
			sourceId: "footed-1",
			targetId: "row-card-1",
			sourceAnchor: "foot",
			targetAnchor: "row:0:right",
			points: [{ x: 5, y: 5 }],
		});

		// The card touches the foot from below.
		const result = docOps.layoutObjects(doc, undefined, { rankSpacing: 0 });

		expect(result.connectorIds).toEqual([]);
		expect(result.unroutableConnectorIds).toEqual(["connector-1"]);
		const connector = readObject(doc, "connector-1");
		expect(connector).toMatchObject({
			source: onPoint("footed-1", "foot"),
			target: onPoint("row-card-1", "row:0:right"),
		});
		expect(connector).not.toHaveProperty("points");
	});
});
