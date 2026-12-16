import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { DocOperationError } from "../errors";
import { docOps, emptyDoc, readObject } from "./support/docFixtures";

const rectDoc = (
	id: string,
	x: number,
	y: number,
	width: number,
	height = width,
	transform: Record<string, unknown> = {},
): Record<string, unknown> => ({
	id,
	type: "rect",
	x,
	y,
	width,
	height,
	...transform,
});

/** A doc holding `root` as written, so a case states the boxes the canvas tests state. */
const docOf = (...root: Record<string, unknown>[]): CanvasDoc => ({
	version: 1,
	root: root as unknown as ObjectDoc[],
});

/** `g1` holding r1 (x 0..40) and r2 (x 100..140), and r3 ending at x 220 beside it. */
const groupBesideRectDoc = (
	groupFields: Record<string, unknown> = {},
): CanvasDoc =>
	docOf(
		{
			id: "g1",
			type: "group",
			children: [rectDoc("r1", 0, 0, 40), rectDoc("r2", 100, 0, 40)],
			...groupFields,
		},
		rectDoc("r3", 200, 100, 20),
	);

describe("alignObjects / distributeObjects", () => {
	const threeRects = (): CanvasDoc => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "rect", { x: 130, y: 40, width: 100, height: 60 });
		docOps.addObject(doc, "rect", { x: 400, y: 10, width: 100, height: 100 });
		return doc;
	};

	it("lines objects up on one edge without touching the other axis", () => {
		const doc = threeRects();

		docOps.alignObjects(doc, ["rect-1", "rect-2", "rect-3"], "top");

		expect(readObject(doc, "rect-2")).toMatchObject({ x: 130, y: 0 });
		expect(readObject(doc, "rect-3")).toMatchObject({ x: 400, y: 0 });
	});

	it("centers objects on the selection's own midline", () => {
		const doc = threeRects();

		docOps.alignObjects(doc, ["rect-1", "rect-3"], "centerY");

		// The union spans y 0..110, so both centres land on 55.
		expect(readObject(doc, "rect-1")).toMatchObject({ y: 5 });
		expect(readObject(doc, "rect-3")).toMatchObject({ y: 5 });
	});

	it("spreads objects evenly between the first and the last", () => {
		const doc = threeRects();

		docOps.distributeObjects(doc, ["rect-1", "rect-2", "rect-3"], "horizontal");

		// 0..500 span, 300px of shapes, so each of the two gaps is 100.
		expect(readObject(doc, "rect-2")).toMatchObject({ x: 200 });
		expect(readObject(doc, "rect-3")).toMatchObject({ x: 400 });
	});

	it("uses a fixed gap when one is given, keeping the first object in place", () => {
		const doc = threeRects();

		docOps.distributeObjects(
			doc,
			["rect-1", "rect-2", "rect-3"],
			"horizontal",
			20,
		);

		expect(readObject(doc, "rect-2")).toMatchObject({ x: 120 });
		expect(readObject(doc, "rect-3")).toMatchObject({ x: 240 });
	});

	it("needs three objects to spread without a gap, and two with one", () => {
		const doc = threeRects();

		expect(() =>
			docOps.distributeObjects(doc, ["rect-1", "rect-2"], "horizontal"),
		).toThrow(DocOperationError);
		expect(() =>
			docOps.distributeObjects(doc, ["rect-1", "rect-2"], "horizontal", 40),
		).not.toThrow();
	});

	describe("which ids move", () => {
		it("moves an id inside another listed one only with that one", () => {
			const doc = groupBesideRectDoc();

			docOps.alignObjects(doc, ["g1", "r1", "r3"], "right");

			// g1 and r1 move by the same 80, not r1 a second time onto r3's edge.
			expect(readObject(doc, "r1")).toMatchObject({ x: 80 });
			expect(readObject(doc, "r2")).toMatchObject({ x: 180 });
			expect(readObject(doc, "r3")).toMatchObject({ x: 200 });
		});

		it("counts only the ids that move on their own, naming the ones set aside", () => {
			const doc = groupBesideRectDoc();
			const before = JSON.stringify(doc);

			expect(() => docOps.alignObjects(doc, ["g1", "r1"], "left")).toThrow(
				"align needs at least 2 objects that move on their own, got 1: r1 is inside g1, which is listed too",
			);
			expect(() =>
				docOps.distributeObjects(doc, ["r1", "g1", "r2"], "horizontal"),
			).toThrow(
				"distribute needs at least 3 objects that move on their own, got 1: r1 is inside g1, which is listed too; r2 is inside g1, which is listed too",
			);
			expect(JSON.stringify(doc)).toBe(before);
		});

		it("rejects a repeated id before moving anything", () => {
			const doc = threeRects();
			const before = JSON.stringify(doc);

			expect(() =>
				docOps.alignObjects(doc, ["rect-1", "rect-2", "rect-1"], "left"),
			).toThrow("rect-1: given more than once");
			expect(() =>
				docOps.distributeObjects(
					doc,
					["rect-1", "rect-2", "rect-3", "rect-2"],
					"horizontal",
				),
			).toThrow("rect-2: given more than once");
			expect(JSON.stringify(doc)).toBe(before);
		});

		it("checks the count of the ids given before looking them up", () => {
			const doc = threeRects();

			expect(() => docOps.alignObjects(doc, [], "left")).toThrow(
				"align needs at least 2 objects, got 0",
			);
			expect(() => docOps.alignObjects(doc, ["nope"], "left")).toThrow(
				"align needs at least 2 objects, got 1",
			);
			expect(() =>
				docOps.alignObjects(doc, ["rect-1", "nope"], "left"),
			).toThrow("object not found: nope");
		});

		it("leaves the doc untouched when one id in the middle cannot be moved", () => {
			const doc = threeRects();
			const connectorId = docOps.connect(doc, {
				sourceId: "rect-1",
				targetId: "rect-3",
			});
			const before = JSON.stringify(doc);

			expect(() =>
				docOps.alignObjects(doc, ["rect-2", connectorId, "rect-3"], "top"),
			).toThrow(`${connectorId} is a connector`);
			expect(JSON.stringify(doc)).toBe(before);
		});
	});

	describe("measuring by the box an object occupies", () => {
		it("aligns a rotated shape by the axis-aligned box it occupies", () => {
			// A 40 x 20 rect turned a quarter occupies x 110..130, so it moves by -110.
			const doc = docOf(
				rectDoc("rotated", 100, 0, 40, 20, { rotation: 90 }),
				rectDoc("plain", 0, 50, 10),
			);

			docOps.alignObjects(doc, ["rotated", "plain"], "left");

			expect(readObject(doc, "rotated")).toMatchObject({ x: -10, y: 0 });
			expect(readObject(doc, "plain")).toMatchObject({ x: 0 });
		});

		it("moves a group whole, measured by the box around its children", () => {
			const doc = groupBesideRectDoc();

			docOps.alignObjects(doc, ["g1", "r3"], "right");

			expect(readObject(doc, "r1")).toMatchObject({ x: 80 });
			expect(readObject(doc, "r2")).toMatchObject({ x: 180 });
			expect(readObject(doc, "r3")).toMatchObject({ x: 200 });
		});

		it("measures a group by what its rotated child occupies", () => {
			// The child occupies x 110..130, so g1 spans 0..130 and moves by 180.
			const doc = docOf(
				{
					id: "g1",
					type: "group",
					children: [
						rectDoc("rotated", 100, 0, 40, 20, { rotation: 90 }),
						rectDoc("plain", 0, 0, 10),
					],
				},
				rectDoc("r3", 300, 50, 10),
			);

			docOps.alignObjects(doc, ["g1", "r3"], "right");

			expect(readObject(doc, "rotated")).toMatchObject({ x: 280 });
			expect(readObject(doc, "plain")).toMatchObject({ x: 180 });
		});

		it("leaves a group's own rotation out of its box", () => {
			const doc = groupBesideRectDoc({ rotation: 90 });

			docOps.alignObjects(doc, ["g1", "r3"], "right");

			expect(readObject(doc, "r1")).toMatchObject({ x: 80 });
			expect(readObject(doc, "r2")).toMatchObject({ x: 180 });
		});

		it("measures a group by its shapes, leaving out a connector bending past them", () => {
			// The connector between r1 and r2 runs up to y -100; the shapes span y 0..40.
			const doc = docOf(
				{
					id: "g1",
					type: "group",
					children: [
						rectDoc("r1", 0, 0, 40),
						rectDoc("r2", 100, 0, 40),
						{
							id: "conn-1",
							type: "connector",
							points: [
								{ x: 20, y: -100 },
								{ x: 120, y: -100 },
							],
							source: { owner: { id: "r1" }, anchor: { kind: "center" } },
							target: { owner: { id: "r2" }, anchor: { kind: "center" } },
						},
					],
				},
				rectDoc("r3", 200, 100, 20),
			);

			docOps.alignObjects(doc, ["g1", "r3"], "top");

			expect(readObject(doc, "r1")).toMatchObject({ y: 0 });
			expect(readObject(doc, "r3")).toMatchObject({ y: 0 });
		});

		it("measures a flipped shape by the same box as an unflipped one", () => {
			const doc = docOf(
				rectDoc("flipped", 100, 0, 40, 20, { flipX: true }),
				rectDoc("plain", 0, 50, 10),
			);

			docOps.alignObjects(doc, ["flipped", "plain"], "left");

			expect(readObject(doc, "flipped")).toMatchObject({ x: 0 });
		});

		it("aligns a rotated text by the box it occupies", () => {
			const doc = docOf(
				{ id: "label", type: "text", x: 100, y: 200, text: "hello" },
				rectDoc("plain", 0, 0, 10),
			);
			const { height } = docOps.getObjectBounds(doc, "label")!;
			(doc.root[0] as unknown as Record<string, unknown>).rotation = 90;

			docOps.alignObjects(doc, ["label", "plain"], "left");

			// Turned a quarter about its centre, the text's drawn corner sits one
			// height right of the box it occupies, which now starts at 0.
			expect(readObject(doc, "label").x).toBeCloseTo(height, 1);
		});

		it("spreads objects by the box a rotated one occupies", () => {
			// rotated occupies x 110..130, 20 wide where its own box is 40.
			const doc = docOf(
				rectDoc("left", 0, 0, 10),
				rectDoc("rotated", 100, 0, 40, 20, { rotation: 90 }),
				rectDoc("right", 200, 0, 10),
			);

			docOps.distributeObjects(
				doc,
				["left", "rotated", "right"],
				"horizontal",
				10,
			);

			// It occupies 20..40 after the move, its own x 10 left of that.
			expect(readObject(doc, "rotated")).toMatchObject({ x: 10 });
			expect(readObject(doc, "right")).toMatchObject({ x: 50 });
		});

		it("orders the objects by their leading edge, not their centre", () => {
			// "narrow" starts inside "wide" (x 0..100) but centres before it, on 15.
			const doc = docOf(
				rectDoc("wide", 0, 0, 100),
				rectDoc("narrow", 10, 120, 10),
				rectDoc("end", 200, 0, 10),
			);

			docOps.distributeObjects(doc, ["narrow", "wide", "end"], "horizontal");

			// wide, narrow, end: gap (210 - 120) / 2 = 45, so narrow goes to 145.
			expect(readObject(doc, "wide")).toMatchObject({ x: 0 });
			expect(readObject(doc, "narrow")).toMatchObject({ x: 145 });
			expect(readObject(doc, "end")).toMatchObject({ x: 200 });
		});
	});
});
