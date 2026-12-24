import { describe, expect, it } from "vitest";

import { emptyDoc, readObject } from "./support/docFixtures";
import { addRowCard, onPoint, rowCardDocOps } from "./support/rowCardFixtures";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ConnectParams } from "../connectors";

/** `row-card-1` at the origin and `row-card-2` with its top-left corner at the spot given. */
const twoCards = (x: number, y: number): CanvasDoc => {
	const doc = emptyDoc();
	addRowCard(doc, 0, 0);
	addRowCard(doc, x, y);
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

describe("routeConnectors with ends on places their owner's type declares", () => {
	it.each([
		["to the right", 300, 0, "row:0:right", "row:3:left", [130, 20], [130, 80]],
		["below", 40, 300, "row:0:left", "row:3:left", [-30, 20], [-30, 380]],
		["to the left", -300, 0, "row:0:left", "row:3:right", [-30, 20], [-30, 80]],
	] as const)(
		"keeps each end on its row, with a card %s, at the side the route comes out best from, and writes the route",
		(_, x, y, sourceAnchor, targetAnchor, firstCorner, lastCorner) => {
			const doc = twoCards(x, y);
			connectRows(doc);

			const result = rowCardDocOps.routeConnectors(doc, undefined);

			expect(result).toEqual({
				connectorIds: ["connector-1"],
				keptConnectorIdsByReason: {},
				restackedConnectorIds: [],
			});
			expect(readObject(doc, "connector-1")).toMatchObject({
				source: onPoint("row-card-1", sourceAnchor),
				target: onPoint("row-card-2", targetAnchor),
				points: [firstCorner, lastCorner].map(([cornerX, cornerY]) => ({
					x: cornerX,
					y: cornerY,
				})),
			});
		},
	);

	it("runs one from a row straight onto a container shape's side", () => {
		const doc = emptyDoc();
		const region = { x: 0, y: 0, width: 200, height: 200 };
		rowCardDocOps.addObject(doc, "region", region);
		addRowCard(doc, 300, 60);
		rowCardDocOps.connect(doc, {
			sourceId: "row-card-1",
			targetId: "region-1",
			sourceAnchor: "row:3:right",
		});

		rowCardDocOps.routeConnectors(doc, undefined);

		const connector = readObject(doc, "connector-1");
		expect(connector).toMatchObject({
			source: onPoint("row-card-1", "row:3:left"),
			target: { anchor: { kind: "edge", side: "right", t: 0.7 } },
		});
		expect(connector).not.toHaveProperty("points");
	});

	it("turns the ends of a curved line, no route written", () => {
		const doc = twoCards(300, 0);
		connectRows(doc, { routing: "curved" });

		rowCardDocOps.routeConnectors(doc, undefined);

		const connector = readObject(doc, "connector-1");
		expect(connector).toMatchObject({
			source: onPoint("row-card-1", "row:0:right"),
			target: onPoint("row-card-2", "row:3:left"),
			routing: "curved",
		});
		expect(connector).not.toHaveProperty("points");
	});

	it.each([
		["on a point in no place", {}, "tip", "declaredConnectPoint"],
		[
			"on a row past the card's bottom",
			{ rows: [1.2, 0.5] },
			"row:0:left",
			"declaredConnectPoint",
		],
		["on a turned card", { rotation: 30 }, "row:0:left", "transformedEnd"],
		["on a flipped card", { flipX: true }, "row:0:left", "transformedEnd"],
	] as const)(
		"leaves a connector with an end %s as it was",
		(_, fields, sourceAnchor, reason) => {
			const doc = twoCards(300, 0);
			Object.assign(readObject(doc, "row-card-1"), fields);
			connectRows(doc, { sourceAnchor });
			const before = structuredClone(doc);

			const result = rowCardDocOps.routeConnectors(doc, undefined);

			expect(result.keptConnectorIdsByReason).toEqual({
				[reason]: ["connector-1"],
			});
			expect(doc).toEqual(before);
		},
	);

	describe("beside a self loop out of a row", () => {
		/** Reroute a line that would pass the card 30 off its side, at x 130, but for the loop. */
		const passLoop = (
			fields: Record<string, unknown>,
			ids?: readonly string[],
		): {
			result: ReturnType<typeof rowCardDocOps.routeConnectors>;
			x: number;
		} => {
			const doc = emptyDoc();
			addRowCard(doc, 0, 0);
			Object.assign(readObject(doc, "row-card-1"), fields);
			for (const y of [300, -300]) {
				const box = { x: 80, y, width: 100, height: 60 };
				rowCardDocOps.addObject(doc, "rect", box);
			}
			connectRows(doc, {
				targetId: "row-card-1",
				sourceAnchor: "row:1:right",
				targetAnchor: "row:2:right",
				startArrow: "CrowFootZeroMany",
			});
			rowCardDocOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" });
			const loop = structuredClone(readObject(doc, "connector-1"));

			const result = rowCardDocOps.routeConnectors(doc, ids);

			expect(readObject(doc, "connector-1")).toEqual(loop);
			const passing = readObject(doc, "connector-2");
			expect(passing).toMatchObject({ source: { anchor: { side: "top" } } });
			expect(passing).not.toHaveProperty("points");
			const { source } = passing as { source: { anchor: { t: number } } };
			return { result, x: 80 + source.anchor.t * 100 };
		};

		it("runs a line past the loop's arrowhead, the loop left as it was", () => {
			const { result, x } = passLoop({});

			expect(result).toEqual({
				connectorIds: ["connector-2"],
				keptConnectorIdsByReason: { selfLoop: ["connector-1"] },
				restackedConnectorIds: [],
			});
			expect(x).toBeGreaterThan(100 + 18.45 * 2);
		});

		it("heeds no loop on a turned card, nor one that is not asked for", () => {
			expect(passLoop({ rotation: 180 }).x).toBe(130);
			expect(passLoop({}, ["connector-2"]).x).toBe(130);
		});
	});
});
