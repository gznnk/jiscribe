import type { PolyVertex } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { builtinObjectDocDefinitions } from "../../definitions/builtin/builtinObjectDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { ConnectorFeatures } from "../../model/objects/connector/ConnectorDoc";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import { requirePolyPoints, writeDocPoints } from "../utils/polyFields";
import {
	docOps,
	emptyDoc,
	expectValid,
	readObject,
} from "./support/docFixtures";

// A poly shape's curve handles through the ops: kept as written, carried by every
// change of place (offsets taking only its linear part), and refused where malformed
// or on a type that is no poly.

/** A 100x80 polygon whose first segment bulges 45px above its vertices. */
const bulgingVertices = (): PolyVertex[] => [
	{ x: 0, y: 0, handleOut: { x: 0, y: -60 } },
	{ x: 100, y: 0, handleIn: { x: 0, y: -60 } },
	{ x: 50, y: 80 },
];

const bulgingPolygonDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	docOps.addObject(doc, "polygon", {
		x: 0,
		y: 0,
		points: bulgingVertices(),
	});
	return doc;
};

/** Each handle of `vertices` compared component by component, -0 and 0 alike. */
const expectVerticesCloseTo = (
	actual: unknown,
	expected: readonly PolyVertex[],
): void => {
	const vertices = actual as PolyVertex[];
	expect(vertices).toHaveLength(expected.length);
	expected.forEach((expectedVertex, index) => {
		const vertex = vertices[index];
		expect(vertex.x).toBeCloseTo(expectedVertex.x, 4);
		expect(vertex.y).toBeCloseTo(expectedVertex.y, 4);
		for (const handleKey of ["handleIn", "handleOut"] as const) {
			const expectedHandle = expectedVertex[handleKey];
			if (expectedHandle === undefined) {
				expect(vertex).not.toHaveProperty(handleKey);
				continue;
			}
			expect(vertex[handleKey]?.x).toBeCloseTo(expectedHandle.x, 4);
			expect(vertex[handleKey]?.y).toBeCloseTo(expectedHandle.y, 4);
		}
	});
};

describe("addObject / setPoints: curve handles", () => {
	it("keeps each handle as given, a zero offset included, rounded like a coordinate", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polyline", {
			x: 0,
			y: 0,
			points: [
				{
					x: 0,
					y: 0,
					handleIn: { x: 1, y: 1 },
					handleOut: { x: 30.123456, y: 0 },
				},
				{ x: 100, y: 0, handleIn: { x: 0, y: 0 } },
			],
		});

		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 0, y: 0, handleIn: { x: 1, y: 1 }, handleOut: { x: 30.1235, y: 0 } },
			{ x: 100, y: 0, handleIn: { x: 0, y: 0 } },
		]);
		expectValid(doc);
	});

	it("does not alias the caller's handles into the doc", () => {
		const doc = emptyDoc();
		const vertices = bulgingVertices();
		docOps.addObject(doc, "polygon", { x: 0, y: 0, points: vertices });
		(vertices[0].handleOut as { y: number }).y = 999;

		expect(
			(readObject(doc, "polygon-1").points as PolyVertex[])[0].handleOut,
		).toEqual({ x: 0, y: -60 });
	});

	it("replaces an outline's handles through setPointsMany", () => {
		const doc = bulgingPolygonDoc();

		docOps.setPointsMany(doc, [
			{
				id: "polygon-1",
				points: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0, handleOut: { x: 10, y: 10 } },
					{ x: 50, y: 80, handleIn: { x: 10, y: -10 } },
				],
			},
		]);

		expect(readObject(doc, "polygon-1").points).toEqual([
			{ x: 0, y: 0 },
			{ x: 100, y: 0, handleOut: { x: 10, y: 10 } },
			{ x: 50, y: 80, handleIn: { x: 10, y: -10 } },
		]);
		expectValid(doc);
	});

	it("refuses a handle that is not a finite offset, naming it, and writes nothing", () => {
		const doc = bulgingPolygonDoc();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setPointsMany(doc, [
				{
					id: "polygon-1",
					points: [
						{ x: 0, y: 0 },
						{ x: 100, y: 0, handleIn: { x: Number.NaN, y: 0 } },
						{ x: 50, y: 80 },
					],
				},
			]),
		).toThrow(
			"entries[0] (polygon-1): polygon-1: points[1].handleIn is not a finite offset pair — the document was left unchanged",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("refuses a handle on a malformed offset given to addObject", () => {
		expect(() =>
			docOps.addObject(emptyDoc(), "polyline", {
				x: 0,
				y: 0,
				points: [
					{ x: 0, y: 0, handleOut: { x: 1, y: Infinity } },
					{ x: 100, y: 0 },
				],
			}),
		).toThrow("polyline: points[0].handleOut is not a finite offset pair");
	});

	it("refuses a connector, whose route geometry is no poly", () => {
		expect(() =>
			requirePolyPoints(
				"connector-1",
				[
					{ x: 0, y: 0 },
					{ x: 100, y: 0, handleIn: { x: 0, y: 0 } },
				],
				builtinObjectDocDefinitions.connector,
			),
		).toThrow(
			new DocOperationError(
				'connector-1 ("connector") is not built from vertices, so points cannot be set on it',
			),
		);
	});
});

describe("moving, resizing and turning: curve handles", () => {
	it("moves the vertices and leaves the handles as they are", () => {
		const doc = bulgingPolygonDoc();

		// The box's top is the curve's top, 45px above the vertices.
		docOps.setPosition(doc, "polygon-1", { x: 10, y: 0 });

		expectVerticesCloseTo(readObject(doc, "polygon-1").points, [
			{ x: 10, y: 45, handleOut: { x: 0, y: -60 } },
			{ x: 110, y: 45, handleIn: { x: 0, y: -60 } },
			{ x: 60, y: 125 },
		]);
		expectValid(doc);
	});

	it("scales the handles by the factors alone, rounded like a coordinate", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polyline", {
			x: 0,
			y: 0,
			points: [
				{ x: 0, y: 0, handleOut: { x: 10, y: 10 } },
				{ x: 100, y: 100 },
			],
		});

		docOps.resizeObject(doc, "polyline-1", { width: 100 / 3, height: 200 });

		expect(readObject(doc, "polyline-1").points).toEqual([
			{ x: 0, y: 0, handleOut: { x: 3.3333, y: 20 } },
			{ x: 33.3333, y: 200 },
		]);
		expectValid(doc);
	});

	it("turns a group member's handles with its vertices", () => {
		const doc = bulgingPolygonDoc();
		docOps.addObject(doc, "rect", { x: 300, y: 0, width: 50, height: 50 });
		const { groupId } = docOps.groupObjects(doc, ["polygon-1", "rect-1"]);

		docOps.setRotation(doc, [groupId], 90);

		const vertices = readObject(doc, "polygon-1").points as PolyVertex[];
		// Clockwise on screen, y down: (0, -60) turns to (60, 0).
		expect(vertices[0].handleOut?.x).toBeCloseTo(60, 4);
		expect(vertices[0].handleOut?.y).toBeCloseTo(0, 4);
		expect(vertices[1].handleIn?.x).toBeCloseTo(60, 4);
		expect(vertices[1].handleIn?.y).toBeCloseTo(0, 4);
		expect(vertices[2]).not.toHaveProperty("handleIn");
		expect(vertices[2]).not.toHaveProperty("handleOut");
		expectValid(doc);
	});
});

describe("turning a group: its frame around the curves", () => {
	it("turns about the centre of the frame the curve's bulge is inside", () => {
		const doc = bulgingPolygonDoc();
		// A second member lying inside the polygon's frame, so it moves nothing.
		docOps.addObject(doc, "polyline", {
			x: 0,
			y: 0,
			points: [
				{ x: 40, y: 10 },
				{ x: 60, y: 10 },
			],
		});
		const { groupId } = docOps.groupObjects(doc, ["polygon-1", "polyline-1"]);

		docOps.setRotation(doc, [groupId], 180);

		// The frame spans y -45 (the bulge's top) to 80, so its centre is (50, 17.5)
		// rather than the vertices' (50, 40).
		const [first] = readObject(doc, "polygon-1").points as PolyVertex[];
		expect(first.x).toBeCloseTo(100, 1);
		expect(first.y).toBeCloseTo(35, 1);
	});
});

describe("bounds and replace: curve handles", () => {
	it("measures a curved polygon by its bulge, within the bounds tolerance", () => {
		const bounds = docOps.getObjectBounds(bulgingPolygonDoc(), "polygon-1");

		expect(bounds?.x).toBe(0);
		expect(bounds?.width).toBe(100);
		expect(bounds?.y).toBeGreaterThanOrEqual(-45);
		expect(bounds?.y).toBeLessThanOrEqual(-44.9);
		expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBe(80);
	});

	it("bends a polygon's closing segment by its last handleOut and first handleIn, a polyline's not", () => {
		const doc = emptyDoc();
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleIn: { x: -60, y: 0 } },
			{ x: 100, y: 0 },
			{ x: 0, y: 100, handleOut: { x: -60, y: 0 } },
		];
		docOps.addObject(doc, "polygon", { x: 0, y: 0, points: vertices });
		docOps.addObject(doc, "polyline", { x: 0, y: 0, points: vertices });

		// x(t) = -180 t (1 - t) along the closing segment, leftmost at -45.
		expect(docOps.getObjectBounds(doc, "polygon-1")?.x).toBeLessThanOrEqual(
			-44.9,
		);
		expect(docOps.getObjectBounds(doc, "polyline-1")?.x).toBe(0);
	});

	it("replaces a polygon with one carrying handles", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polygon", { x: 0, y: 0 });
		const replacement = {
			...readObject(doc, "polygon-1"),
			points: bulgingVertices(),
		} as unknown as ObjectDoc;

		docOps.replaceObject(doc, "polygon-1", replacement);

		expect(readObject(doc, "polygon-1").points).toEqual(bulgingVertices());
		expectValid(doc);
	});
});

describe("a route type: handles left in its waypoints", () => {
	// Not a doc the parser hands back, which drops them (createCanvasParser): one a
	// caller of the ops built itself, holding names a route type never reads.
	/** Waypoints holding null handles and handles of no numbers, on both sides of their segment. */
	const strayHandleVertices = (): unknown[] => [
		{ x: 50, y: 80, handleIn: null, handleOut: null },
		{ x: 60, y: 90, handleIn: { x: "a", y: 0 }, handleOut: { x: "a", y: 0 } },
	];

	/** A group of a rect and a connector between two rects, the connector's waypoints holding stray handles. */
	const groupedConnectorDoc = (): CanvasDoc =>
		({
			version: 1,
			root: [
				{
					id: "group-1",
					type: "group",
					children: [
						{ id: "rect-1", type: "rect", x: 0, y: 0, width: 100, height: 50 },
						{
							id: "rect-2",
							type: "rect",
							x: 200,
							y: 0,
							width: 100,
							height: 50,
						},
						{
							id: "connector-1",
							type: "connector",
							source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
							target: { owner: { id: "rect-2" }, anchor: { kind: "center" } },
							points: strayHandleVertices(),
						},
					],
				},
			],
		}) as unknown as CanvasDoc;

	it("moves and scales a grouped connector's waypoints as x / y alone", () => {
		const doc = groupedConnectorDoc();

		docOps.translateObjects(doc, ["group-1"], 10, 20);
		expect(readObject(doc, "connector-1").points).toEqual([
			{ x: 60, y: 100 },
			{ x: 70, y: 110 },
		]);

		const resizedDoc = groupedConnectorDoc();
		docOps.resizeObject(resizedDoc, "group-1", { width: 600 });
		expect(readObject(resizedDoc, "connector-1").points).toEqual([
			{ x: 100, y: 80 },
			{ x: 120, y: 90 },
		]);
	});

	it("measures a route type by its waypoints alone, a bulge its handles would make left out", () => {
		const trailOps = createDocOps({
			presetDefinitions: {
				...builtinObjectDocDefinitions,
				trail: {
					validateDoc: () => [],
					features: { type: "trail", geometry: "route" },
				},
			},
		});
		const doc = {
			version: 1,
			root: [
				{
					id: "trail-1",
					type: "trail",
					points: [
						{ x: 50, y: 80, handleOut: { x: 0, y: -80 } },
						{ x: 60, y: 90, handleIn: { x: 0, y: -80 } },
					],
				},
			],
		} as unknown as CanvasDoc;

		expect(trailOps.getObjectBounds(doc, "trail-1")).toEqual({
			x: 50,
			y: 80,
			width: 10,
			height: 10,
		});
	});

	it("stores a route's waypoints as x / y alone", () => {
		const connector: Record<string, unknown> = { id: "connector-1" };
		writeDocPoints(
			connector,
			[{ x: 1, y: 2, handleIn: { x: 1, y: 1 } }],
			ConnectorFeatures,
		);
		expect(connector.points).toEqual([{ x: 1, y: 2 }]);
	});
});
