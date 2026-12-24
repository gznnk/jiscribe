import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	docOps,
	emptyDoc,
	expectValid,
	readObject,
	twoConnectedRects,
	unknownObjectFields,
} from "./support/docFixtures";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { roundDocCoordinate } from "../../rules/rounding/roundDocNumbers";
import { presetDefinitionsWithColumn } from "../../rules/tree/__tests__/support/columnDefinition";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import { unturnedGridDefinition } from "./support/pluginFixtures";

describe("setRotation", () => {
	it("turns the types that have a rotation and skips the ones that do not", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		docOps.addObject(doc, "polyline", { x: 0, y: 200 });

		const result = docOps.setRotation(doc, ["rect-1", "polyline-1"], 45);

		expect(result).toEqual({
			rotatedIds: ["rect-1"],
			ignoredIds: ["polyline-1"],
		});
		expect(readObject(doc, "rect-1").rotation).toBe(45);
		expect(readObject(doc, "polyline-1")).not.toHaveProperty("rotation");
		expectValid(doc);
	});

	it("normalizes the angle into 0-360, so -90 and 270 are the same turn", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		docOps.setRotation(doc, ["rect-1"], -90);

		expect(readObject(doc, "rect-1").rotation).toBe(270);
		expectValid(doc);
	});

	it("drops the property at 0, an absent rotation being the identity", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, rotation: 30 });

		docOps.setRotation(doc, ["rect-1"], 720);

		expect(readObject(doc, "rect-1")).not.toHaveProperty("rotation");
		expectValid(doc);
	});

	// Rounded as the canvas saves an angle (normalizeDocRotation), so a person's save
	// that leaves the object alone writes back what the op wrote.
	it.each([
		[12.34567, 12.346],
		[359.9999, undefined],
		[-0.0001, undefined],
	])(
		"stores %s as %s, an angle rounding to a whole turn as none",
		(rotation, stored) => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", { x: 0, y: 0, rotation: 30 });

			docOps.setRotation(doc, ["rect-1"], rotation);

			expect(readObject(doc, "rect-1").rotation).toBe(stored);
			expect("rotation" in readObject(doc, "rect-1")).toBe(
				stored !== undefined,
			);
		},
	);

	it("leaves every object untouched when any id is missing", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		expect(() => docOps.setRotation(doc, ["rect-1", "missing"], 45)).toThrow(
			DocOperationError,
		);
		expect(readObject(doc, "rect-1")).not.toHaveProperty("rotation");
	});

	it("refuses an angle that is not a finite number of degrees", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		expect(() => docOps.setRotation(doc, ["rect-1"], Number.NaN)).toThrow(
			/finite number of degrees/,
		);
		expect(() =>
			docOps.setRotation(doc, ["rect-1"], Number.POSITIVE_INFINITY),
		).toThrow(DocOperationError);
		expect(readObject(doc, "rect-1")).not.toHaveProperty("rotation");
	});

	it("keeps a rect's stored corner, which is its box before the turn", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 40, y: 60 });

		docOps.setRotation(doc, ["rect-1"], 90);

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 40, y: 60 });
		expectValid(doc);
	});

	describe("on a point geometry, which stores its drawn top-left", () => {
		const addText = (doc: CanvasDoc, fields: Record<string, unknown> = {}) =>
			docOps.addObject(doc, "text", {
				x: 100,
				y: 200,
				text: "hello world",
				...fields,
			});

		const readCenter = (doc: CanvasDoc, id: string) => {
			const bounds = docOps.getObjectBounds(doc, id)!;
			return {
				x: bounds.x + bounds.width / 2,
				y: bounds.y + bounds.height / 2,
			};
		};

		const expectCenterNear = (
			actual: { x: number; y: number },
			expected: { x: number; y: number },
		) => {
			expect(actual.x).toBeCloseTo(expected.x, 3);
			expect(actual.y).toBeCloseTo(expected.y, 3);
		};

		it("turns a text about its centre rather than its stored corner", () => {
			const doc = emptyDoc();
			const id = addText(doc);
			const centerBefore = readCenter(doc, id);

			docOps.setRotation(doc, [id], 90);

			expect(readObject(doc, id).rotation).toBe(90);
			expect(readObject(doc, id)).not.toMatchObject({ x: 100, y: 200 });
			expectCenterNear(readCenter(doc, id), centerBefore);
			expectValid(doc);
		});

		it("keeps the centre when turning from one non-zero angle to another", () => {
			const doc = emptyDoc();
			const id = addText(doc, { rotation: 30 });
			const centerBefore = readCenter(doc, id);

			docOps.setRotation(doc, [id], 135);

			expectCenterNear(readCenter(doc, id), centerBefore);
			expectValid(doc);
		});

		it("keeps the centre of a flipped text", () => {
			const doc = emptyDoc();
			const id = addText(doc, { rotation: 30 });
			// addObject takes no flip, so it is set on the stored doc directly.
			readObject(doc, id).flipX = true;
			const centerBefore = readCenter(doc, id);

			docOps.setRotation(doc, [id], 60);

			expect(readObject(doc, id).flipX).toBe(true);
			expectCenterNear(readCenter(doc, id), centerBefore);
			expectValid(doc);
		});

		it("restores the original corner when turned back to 0", () => {
			const doc = emptyDoc();
			const id = addText(doc);

			docOps.setRotation(doc, [id], 90);
			docOps.setRotation(doc, [id], 0);

			const text = readObject(doc, id);
			expect(text).not.toHaveProperty("rotation");
			expect(text).toMatchObject({ x: 100, y: 200 });
			expectValid(doc);
		});

		it("leaves the corner where it is when the angle is set again unchanged", () => {
			const doc = emptyDoc();
			const id = addText(doc, { rotation: 45 });
			const { x, y } = readObject(doc, id);

			docOps.setRotation(doc, [id], 45);

			expect(readObject(doc, id)).toMatchObject({ x, y });
			expectValid(doc);
		});

		it("ends up where a single mention would when the id is given twice", () => {
			const once = emptyDoc();
			const twice = emptyDoc();
			const id = addText(once);
			addText(twice);

			docOps.setRotation(once, [id], 90);
			docOps.setRotation(twice, [id, id], 90);

			const { x, y } = readObject(once, id);
			expect(readObject(twice, id)).toMatchObject({ x, y });
			expectValid(twice);
		});
	});
});

describe("setRotation on a group", () => {
	/**
	 * `rect-1` (0, 0) and `rect-2` (200, 0), both 100x100, in `group-1`: the frame
	 * around them spans 300x100, centred on (150, 50).
	 */
	const groupedPair = (): CanvasDoc => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "rect", { x: 200, y: 0, width: 100, height: 100 });
		docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		return doc;
	};

	it("turns its members about its centre, each by the same angle", () => {
		const doc = groupedPair();

		const result = docOps.setRotation(doc, ["group-1"], 90);

		expect(result).toEqual({ rotatedIds: ["group-1"], ignoredIds: [] });
		expect(readObject(doc, "group-1").rotation).toBe(90);
		// Clockwise on screen: the member left of the centre ends up above it.
		expect(readObject(doc, "rect-1")).toMatchObject({
			x: 100,
			y: -100,
			rotation: 90,
		});
		expect(readObject(doc, "rect-2")).toMatchObject({
			x: 100,
			y: 100,
			rotation: 90,
		});
		expectValid(doc);
	});

	it("turns by the difference from the angle it already has", () => {
		const turnedTwice = groupedPair();
		docOps.setRotation(turnedTwice, ["group-1"], 30);
		docOps.setRotation(turnedTwice, ["group-1"], 90);
		const turnedOnce = groupedPair();
		docOps.setRotation(turnedOnce, ["group-1"], 90);

		expect(readObject(turnedTwice, "rect-1")).toEqual(
			readObject(turnedOnce, "rect-1"),
		);
		expect(readObject(turnedTwice, "rect-2")).toEqual(
			readObject(turnedOnce, "rect-2"),
		);
	});

	it("comes back to where it started after four quarter turns", () => {
		const doc = groupedPair();
		const before = JSON.stringify(doc);

		for (const rotation of [90, 180, 270, 0]) {
			docOps.setRotation(doc, ["group-1"], rotation);
		}

		expect(JSON.stringify(doc)).toBe(before);
	});

	it("adds to a member's own angle, dropping it where the sum is a whole turn", () => {
		const doc = groupedPair();
		readObject(doc, "rect-1").rotation = 300;

		docOps.setRotation(doc, ["group-1"], 60);

		expect(readObject(doc, "rect-1")).not.toHaveProperty("rotation");
		expect(readObject(doc, "rect-2").rotation).toBe(60);
	});

	it("rounds the angle and the members' new places as the canvas does", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "ellipse", { x: 200, y: 0, width: 80, height: 60 });
		docOps.addObject(doc, "polyline", { x: 0, y: 200 });
		docOps.groupObjects(doc, ["rect-1", "ellipse-1", "polyline-1"]);

		docOps.setRotation(doc, ["group-1"], 100 / 3);

		expect(readObject(doc, "group-1").rotation).toBe(33.333);
		expect(readObject(doc, "rect-1").rotation).toBe(33.333);
		const coordinates = [
			readObject(doc, "rect-1").x,
			readObject(doc, "rect-1").y,
			readObject(doc, "ellipse-1").cx,
			readObject(doc, "ellipse-1").cy,
			...(readObject(doc, "polyline-1").points as Point[]).flatMap(
				({ x, y }) => [x, y],
			),
		] as number[];
		for (const coordinate of coordinates) {
			expect(coordinate).toBe(roundDocCoordinate(coordinate));
		}
		expectValid(doc);
	});

	it("turns a poly member's vertices, writing no angle on it", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "polyline", { x: 0, y: 0 });
		docOps.setPoints(doc, "polyline-1", [
			{ x: 200, y: 0 },
			{ x: 300, y: 100 },
		]);
		docOps.groupObjects(doc, ["rect-1", "polyline-1"]);

		docOps.setRotation(doc, ["group-1"], 90);

		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 200, y: 100 },
			{ x: 100, y: 200 },
		]);
		expect(readObject(doc, "polyline-1")).not.toHaveProperty("rotation");
		expectValid(doc);
	});

	it("turns a nested group's members about the outer centre and adds to its angle", () => {
		const doc = groupedPair();
		docOps.addObject(doc, "rect", { x: 0, y: 200, width: 100, height: 100 });
		docOps.groupObjects(doc, ["group-1", "rect-3"]);

		docOps.setRotation(doc, ["group-2"], 90);

		// The outer frame spans 300x300, centred on (150, 150).
		expect(readObject(doc, "group-2").rotation).toBe(90);
		expect(readObject(doc, "group-1").rotation).toBe(90);
		expect(readObject(doc, "rect-1")).toMatchObject({
			x: 200,
			y: 0,
			rotation: 90,
		});
		expect(readObject(doc, "rect-3")).toMatchObject({
			x: 0,
			y: 0,
			rotation: 90,
		});
		expectValid(doc);
	});

	it("moves a text member's centre round the group's, its stored corner following", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "text", { x: 300, y: 40, text: "hello" });
		docOps.groupObjects(doc, ["rect-1", "text-1"]);
		const textBefore = docOps.getObjectBounds(doc, "text-1")!;
		const frame = docOps.getCombinedBounds(doc, ["rect-1", "text-1"])!;
		const groupCentre = {
			x: frame.x + frame.width / 2,
			y: frame.y + frame.height / 2,
		};

		docOps.setRotation(doc, ["group-1"], 180);

		const textAfter = docOps.getObjectBounds(doc, "text-1")!;
		expect(readObject(doc, "text-1").rotation).toBe(180);
		expect(textAfter.width).toBe(textBefore.width);
		// Half a turn puts the centre on the far side of the group's centre.
		expect(textAfter.x + textAfter.width / 2).toBeCloseTo(
			2 * groupCentre.x - (textBefore.x + textBefore.width / 2),
			3,
		);
		expect(textAfter.y + textAfter.height / 2).toBeCloseTo(
			2 * groupCentre.y - (textBefore.y + textBefore.height / 2),
			3,
		);
		expectValid(doc);
	});

	describe("holding an object of a type this build does not know", () => {
		const unknownTypeError =
			"a type this build does not know cannot be turned, so neither can a group holding it";

		it("refuses a group holding nothing else", () => {
			const doc = emptyDoc();
			doc.root.push(
				unknownObjectFields("hexagram-1") as ObjectDoc,
				unknownObjectFields("hexagram-2") as ObjectDoc,
			);
			docOps.groupObjects(doc, ["hexagram-1", "hexagram-2"]);
			const before = JSON.stringify(doc);

			expect(() => docOps.setRotation(doc, ["group-1"], 45)).toThrow(
				`group-1 holds hexagram-1 ("hexagram"): ${unknownTypeError}`,
			);
			expect(JSON.stringify(doc)).toBe(before);
		});

		it("refuses a group holding known objects beside it, moving none of them", () => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
			doc.root.push(unknownObjectFields("hexagram-1") as ObjectDoc);
			docOps.addObject(doc, "rect", { x: 400, y: 0, width: 100, height: 100 });
			docOps.groupObjects(doc, ["rect-1", "hexagram-1", "rect-2"]);
			docOps.addObject(doc, "rect", { x: 0, y: 300, width: 100, height: 100 });
			const before = JSON.stringify(doc);

			expect(() => docOps.setRotation(doc, ["rect-3", "group-1"], 45)).toThrow(
				`group-1 holds hexagram-1 ("hexagram"): ${unknownTypeError}`,
			);
			expect(JSON.stringify(doc)).toBe(before);
		});

		it("refuses a group whose nested group holds one two levels down", () => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
			doc.root.push(unknownObjectFields("hexagram-1") as ObjectDoc);
			docOps.groupObjects(doc, ["rect-1", "hexagram-1"]);
			docOps.addObject(doc, "rect", { x: 300, y: 0, width: 100, height: 100 });
			docOps.groupObjects(doc, ["group-1", "rect-2"]);
			const before = JSON.stringify(doc);

			expect(() => docOps.setRotation(doc, ["group-2"], 90)).toThrow(
				`group-2 holds hexagram-1 ("hexagram"): ${unknownTypeError}`,
			);
			expect(JSON.stringify(doc)).toBe(before);
		});
	});

	it("reads a stored angle out of range as the same angle, moving nothing", () => {
		const doc = groupedPair();
		readObject(doc, "group-1").rotation = -30;
		// Left as written only when nothing turns: a turn would store it as 350.
		readObject(doc, "rect-1").rotation = -10;
		const membersBefore = JSON.stringify(readObject(doc, "group-1").children);

		const result = docOps.setRotation(doc, ["group-1"], 330);

		expect(result.rotatedIds).toEqual(["group-1"]);
		expect(readObject(doc, "group-1").rotation).toBe(330);
		expect(JSON.stringify(readObject(doc, "group-1").children)).toBe(
			membersBefore,
		);
	});

	it("moves nothing when set to the angle it has", () => {
		const doc = groupedPair();
		docOps.setRotation(doc, ["group-1"], 45);
		const before = JSON.stringify(doc);

		docOps.setRotation(doc, ["group-1"], 45);

		expect(JSON.stringify(doc)).toBe(before);
	});

	it("leaves the group's and the members' flips as they are", () => {
		const doc = groupedPair();
		readObject(doc, "group-1").flipX = true;
		readObject(doc, "rect-1").flipY = true;

		docOps.setRotation(doc, ["group-1"], 90);

		expect(readObject(doc, "group-1").flipX).toBe(true);
		expect(readObject(doc, "rect-1").flipY).toBe(true);
		expect(readObject(doc, "rect-2")).not.toHaveProperty("flipX");
		expectValid(doc);
	});

	it("leaves a connector joined to a member on its waypoints", () => {
		const doc = groupedPair();
		docOps.addObject(doc, "rect", { x: 0, y: 300, width: 100, height: 100 });
		docOps.connect(doc, {
			sourceId: "rect-1",
			targetId: "rect-3",
			points: [
				{ x: 50, y: 200 },
				{ x: 60, y: 200 },
			],
		});
		const pointsBefore = structuredClone(readObject(doc, "connector-1").points);

		docOps.setRotation(doc, ["group-1"], 90);

		expect(readObject(doc, "connector-1").points).toEqual(pointsBefore);
	});

	it("refuses a group named together with something inside it, writing nothing", () => {
		const doc = groupedPair();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setRotation(doc, ["rect-2", "group-1", "rect-1"], 90),
		).toThrow(
			"rect-2, rect-1: sits inside a group also named, which turns everything it holds: name the group or what it holds, not both",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("refuses a group named together with something nested two levels inside it", () => {
		const doc = groupedPair();
		docOps.addObject(doc, "rect", { x: 0, y: 200, width: 100, height: 100 });
		docOps.groupObjects(doc, ["group-1", "rect-3"]);
		const before = JSON.stringify(doc);

		expect(() => docOps.setRotation(doc, ["group-2", "rect-1"], 90)).toThrow(
			"rect-1: sits inside a group also named",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("stores an angle that rounds up to a whole turn as none, on the group and on a member", () => {
		const doc = groupedPair();
		docOps.setRotation(doc, ["group-1"], 90);
		// After the -90 turn below this is 359.9999, which rounds up to a whole turn.
		readObject(doc, "rect-1").rotation = 89.9999;

		docOps.setRotation(doc, ["group-1"], 359.9999);

		expect(readObject(doc, "group-1")).not.toHaveProperty("rotation");
		expect(readObject(doc, "rect-1")).not.toHaveProperty("rotation");
		expect(readObject(doc, "rect-2")).not.toHaveProperty("rotation");
		expectValid(doc);
	});
});

describe("setPoints", () => {
	it("replaces the whole outline, which moves and resizes the shape with it", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polygon", { x: 0, y: 0 });

		docOps.setPoints(doc, "polygon-1", [
			{ x: 0, y: 0 },
			{ x: 40, y: 0 },
			{ x: 40, y: 30 },
			{ x: 0, y: 30 },
		]);

		expect(readObject(doc, "polygon-1").points).toHaveLength(4);
		expect(docOps.getCombinedBounds(doc, ["polygon-1"])).toEqual({
			x: 0,
			y: 0,
			width: 40,
			height: 30,
		});
		expectValid(doc);
	});

	it("rounds the vertices as the canvas saves them", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polyline", { x: 0, y: 0 });
		docOps.addObject(doc, "polyline", { x: 0, y: 100 });

		docOps.setPoints(doc, "polyline-1", [
			{ x: 0.123456, y: 0 },
			{ x: 50, y: 50.000049 },
		]);
		docOps.setPointsMany(doc, [
			{
				id: "polyline-2",
				points: [
					{ x: 0, y: 100.123456 },
					{ x: 33.333333, y: 100 },
				],
			},
		]);

		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 0.1235, y: 0 },
			{ x: 50, y: 50 },
		]);
		expect(readObject(doc, "polyline-2").points).toEqual([
			{ x: 0, y: 100.1235 },
			{ x: 33.3333, y: 100 },
		]);
	});

	it("copies the vertices, so the caller's array is not aliased into the doc", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polyline", { x: 0, y: 0 });
		const points = [
			{ x: 0, y: 0 },
			{ x: 50, y: 50 },
		];

		docOps.setPoints(doc, "polyline-1", points);
		points[1].x = 999;

		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 0, y: 0 },
			{ x: 50, y: 50 },
		]);
	});

	it("refuses a connector, whose points are the route's waypoints", () => {
		const doc = twoConnectedRects();

		expect(() =>
			docOps.setPoints(doc, "connector-1", [
				{ x: 0, y: 0 },
				{ x: 10, y: 10 },
			]),
		).toThrow(/updateConnector/);
	});

	it("refuses a type that is not built from vertices, and a shape left too small", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		docOps.addObject(doc, "polygon", { x: 0, y: 200 });

		expect(() =>
			docOps.setPoints(doc, "rect-1", [
				{ x: 0, y: 0 },
				{ x: 10, y: 10 },
			]),
		).toThrow(/is not built from vertices/);
		expect(() =>
			docOps.setPoints(doc, "polygon-1", [
				{ x: 0, y: 0 },
				{ x: 10, y: 10 },
			]),
		).toThrow(/at least 3 points/);
		expect(readObject(doc, "polygon-1").points).toHaveLength(5);
	});
});

describe("setPointsMany", () => {
	/** A polygon and a polyline, each still carrying the outline the factory chose. */
	const twoPolys = (): CanvasDoc => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polygon", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "polyline", {
			x: 0,
			y: 200,
			width: 100,
			height: 100,
		});
		return doc;
	};

	it("reshapes every listed shape with its own outline", () => {
		const doc = twoPolys();

		docOps.setPointsMany(doc, [
			{
				id: "polygon-1",
				points: [
					{ x: 0, y: 0 },
					{ x: 40, y: 0 },
					{ x: 40, y: 30 },
				],
			},
			{
				id: "polyline-1",
				points: [
					{ x: 5, y: 5 },
					{ x: 6, y: 6 },
				],
			},
		]);

		expect(readObject(doc, "polygon-1").points).toEqual([
			{ x: 0, y: 0 },
			{ x: 40, y: 0 },
			{ x: 40, y: 30 },
		]);
		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 5, y: 5 },
			{ x: 6, y: 6 },
		]);
		expectValid(doc);
	});

	it("lets the last entry for a repeated id decide the outline", () => {
		const doc = twoPolys();

		docOps.setPointsMany(doc, [
			{
				id: "polyline-1",
				points: [
					{ x: 0, y: 0 },
					{ x: 10, y: 0 },
				],
			},
			{
				id: "polyline-1",
				points: [
					{ x: 0, y: 0 },
					{ x: 20, y: 0 },
				],
			},
		]);

		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 0, y: 0 },
			{ x: 20, y: 0 },
		]);
	});

	it("leaves the doc untouched when one entry names a type not built from vertices", () => {
		const doc = twoPolys();
		docOps.addObject(doc, "rect", { x: 0, y: 400, width: 100, height: 100 });
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setPointsMany(doc, [
				{
					id: "polygon-1",
					points: [
						{ x: 0, y: 0 },
						{ x: 40, y: 0 },
						{ x: 40, y: 30 },
					],
				},
				{
					id: "rect-1",
					points: [
						{ x: 0, y: 0 },
						{ x: 1, y: 1 },
					],
				},
			]),
		).toThrow(
			'entries[1] (rect-1): rect-1 ("rect") is not built from vertices, so points cannot be set on it — the document was left unchanged',
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("is a no-op for an empty array", () => {
		const doc = twoPolys();
		const before = JSON.stringify(doc);

		docOps.setPointsMany(doc, []);

		expect(JSON.stringify(doc)).toBe(before);
	});

	it("matches setPoints for a single entry", () => {
		const outline = [
			{ x: 0, y: 0 },
			{ x: 40, y: 0 },
			{ x: 40, y: 30 },
			{ x: 0, y: 30 },
		];
		const singleDoc = twoPolys();
		docOps.setPoints(singleDoc, "polygon-1", outline);

		const batchDoc = twoPolys();
		docOps.setPointsMany(batchDoc, [{ id: "polygon-1", points: outline }]);

		expect(JSON.stringify(batchDoc)).toBe(JSON.stringify(singleDoc));
	});
});

/** Column `col` holding rect `a` and an object of a type this instance does not know. */
const columnDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "col",
				type: "column",
				x: 0,
				y: 0,
				children: [
					{ id: "a", type: "rect", x: 0, y: 0, width: 10, height: 10 },
					{ id: "u", type: "hexagram" },
				],
			},
		],
	}) as unknown as CanvasDoc;

const columnOps = createDocOps({
	presetDefinitions: presetDefinitionsWithColumn(true),
});

describe("setRotation: an object held by a type other than the group", () => {
	it("turns with its holder named too, the holder's turn not reaching it", () => {
		expect(columnOps.setRotation(columnDoc(), ["col", "a"], 30)).toEqual({
			rotatedIds: ["a"],
			ignoredIds: ["col"],
		});
	});

	it("does not refuse a holder holding an object of an unknown type", () => {
		expect(columnOps.setRotation(columnDoc(), ["col"], 30)).toEqual({
			rotatedIds: [],
			ignoredIds: ["col"],
		});
	});
});

const unturnedOps = createDocOps({
	plugins: [
		{ id: "unturned", objects: { "unturned-grid": unturnedGridDefinition } },
	],
});

describe("setRotation: a frame type without turnAndFlip", () => {
	const unturnableTypeError =
		"that type is never turned or flipped, so neither is a group holding it";

	it("skips it beside a turned rect, refusing nothing", () => {
		const doc = emptyDoc();
		unturnedOps.addObject(doc, "rect", { x: 0, y: 0 });
		unturnedOps.addObject(doc, "unturned-grid", { x: 300, y: 0 });
		const gridBefore = JSON.stringify(readObject(doc, "unturned-grid-1"));

		const result = unturnedOps.setRotation(
			doc,
			["rect-1", "unturned-grid-1"],
			45,
		);

		expect(result).toEqual({
			rotatedIds: ["rect-1"],
			ignoredIds: ["unturned-grid-1"],
		});
		expect(JSON.stringify(readObject(doc, "unturned-grid-1"))).toBe(gridBefore);
	});

	it("refuses a group holding one two levels down, naming it and moving nothing", () => {
		const doc = emptyDoc();
		unturnedOps.addObject(doc, "rect", { x: 0, y: 0 });
		unturnedOps.addObject(doc, "unturned-grid", { x: 300, y: 0 });
		unturnedOps.groupObjects(doc, ["rect-1", "unturned-grid-1"]);
		unturnedOps.addObject(doc, "rect", { x: 0, y: 300 });
		unturnedOps.groupObjects(doc, ["group-1", "rect-2"]);
		const before = JSON.stringify(doc);

		expect(() => unturnedOps.setRotation(doc, ["group-2"], 90)).toThrow(
			`group-2 holds unturned-grid-1 ("unturned-grid"): ${unturnableTypeError}`,
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("turns a group holding a polyline, which declares no transform and turns by its points", () => {
		const doc = emptyDoc();
		unturnedOps.addObject(doc, "rect", { x: 0, y: 0 });
		unturnedOps.addObject(doc, "polyline", {
			x: 0,
			y: 0,
			points: [
				{ x: 200, y: 0 },
				{ x: 300, y: 0 },
			],
		});
		unturnedOps.groupObjects(doc, ["rect-1", "polyline-1"]);
		const pointsBefore = JSON.stringify(
			(readObject(doc, "polyline-1") as { points: Point[] }).points,
		);

		const result = unturnedOps.setRotation(doc, ["group-1"], 90);

		expect(result).toEqual({ rotatedIds: ["group-1"], ignoredIds: [] });
		expect(
			JSON.stringify(
				(readObject(doc, "polyline-1") as { points: Point[] }).points,
			),
		).not.toBe(pointsBefore);
	});
});
