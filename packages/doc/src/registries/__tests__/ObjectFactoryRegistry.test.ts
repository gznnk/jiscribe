import { describe, it, expect } from "vitest";

import { createBuiltinObjectFactoryRegistry } from "./support/builtinObjectFactoryRegistry";
import type { ObjectFactory } from "../../plugin/ObjectFactory";
import { createObjectFactoryRegistry } from "../ObjectFactoryRegistry";

const objectFactory = createBuiltinObjectFactoryRegistry();
const pos = { x: 100, y: 200 };

describe("createDoc", () => {
	it("the generated Doc has an id (UUID)", () => {
		const doc = objectFactory.createDoc("rect", pos);
		expect(doc.id).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
		);
	});

	describe("rect", () => {
		it("sets x, y centered on the position", () => {
			const doc = objectFactory.createDoc("rect", pos);
			const r = doc as unknown as {
				x: number;
				y: number;
				width: number;
				height: number;
			};
			expect(r.width).toBeGreaterThan(0);
			expect(r.height).toBeGreaterThan(0);
			expect(r.x).toBeCloseTo(pos.x - r.width / 2);
			expect(r.y).toBeCloseTo(pos.y - r.height / 2);
		});

		it("type is 'rect'", () => {
			expect(objectFactory.createDoc("rect", pos).type).toBe("rect");
		});

		it("width/height can be overridden via overrides", () => {
			const doc = objectFactory.createDoc("rect", pos, {
				width: 50,
				height: 30,
			});
			const r = doc as unknown as {
				x: number;
				y: number;
				width: number;
				height: number;
			};
			expect(r.width).toBe(50);
			expect(r.height).toBe(30);
			expect(r.x).toBeCloseTo(pos.x - 25);
			expect(r.y).toBeCloseTo(pos.y - 15);
		});
	});

	describe("ellipse", () => {
		it("sets the position as cx/cy", () => {
			const doc = objectFactory.createDoc("ellipse", pos);
			const e = doc as unknown as { cx: number; cy: number };
			expect(e.cx).toBe(pos.x);
			expect(e.cy).toBe(pos.y);
		});

		it("type is 'ellipse'", () => {
			expect(objectFactory.createDoc("ellipse", pos).type).toBe("ellipse");
		});
	});

	describe("polyline", () => {
		it("has 2 horizontal points centered on the position", () => {
			const doc = objectFactory.createDoc("polyline", pos);
			const pl = doc as unknown as { points: Array<{ x: number; y: number }> };
			expect(pl.points).toHaveLength(2);
			expect(pl.points[0].y).toBe(pos.y);
			expect(pl.points[1].y).toBe(pos.y);
			// left point < center < right point
			expect(pl.points[0].x).toBeLessThan(pos.x);
			expect(pl.points[1].x).toBeGreaterThan(pos.x);
		});

		it("type is 'polyline'", () => {
			expect(objectFactory.createDoc("polyline", pos).type).toBe("polyline");
		});
	});

	describe("polygon", () => {
		it("has 5 vertices", () => {
			const doc = objectFactory.createDoc("polygon", pos);
			const pg = doc as unknown as { points: Array<{ x: number; y: number }> };
			expect(pg.points).toHaveLength(5);
		});

		it("type is 'polygon'", () => {
			expect(objectFactory.createDoc("polygon", pos).type).toBe("polygon");
		});

		it("each vertex lies on a circle centered on the position (within tolerance)", () => {
			const RADIUS = 60;
			const doc = objectFactory.createDoc("polygon", pos);
			const pg = doc as unknown as { points: Array<{ x: number; y: number }> };
			for (const pt of pg.points) {
				const dist = Math.sqrt((pt.x - pos.x) ** 2 + (pt.y - pos.y) ** 2);
				expect(dist).toBeCloseTo(RADIUS, 0);
			}
		});
	});

	describe("unsupported type", () => {
		it("throws an Error for unsupported types such as connector", () => {
			expect(() =>
				objectFactory.createDoc(
					"connector" as Parameters<typeof objectFactory.createDoc>[0],
					pos,
				),
			).toThrow();
		});
	});
});

describe("createDocFromBounds", () => {
	describe("polyline", () => {
		it("distance below minSize → null", () => {
			// (0,0)→(2,2): dist ≈ 2.83 < 5(minSize)
			expect(
				objectFactory.createDocFromBounds("polyline", 0, 0, 2, 2),
			).toBeNull();
		});

		it("distance exactly minSize (= 5) → not null (strict dist < minSize check)", () => {
			// (0,0)→(3,4): dist = 5 → 5 < 5 = false → not null
			const doc = objectFactory.createDocFromBounds("polyline", 0, 0, 3, 4);
			expect(doc).not.toBeNull();
		});

		it("distance greater than minSize → returns a polyline Doc", () => {
			const doc = objectFactory.createDocFromBounds("polyline", 0, 0, 10, 0);
			expect(doc).not.toBeNull();
			expect(doc?.type).toBe("polyline");
			expect((doc as unknown as { points: unknown }).points).toEqual([
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
			]);
		});

		it("applies overrides", () => {
			const doc = objectFactory.createDocFromBounds("polyline", 0, 0, 10, 0, {
				stroke: "#ff0000",
			});
			expect((doc as { stroke?: string })?.stroke).toBe("#ff0000");
		});

		it("id is in the UUID format returned by crypto.randomUUID()", () => {
			const doc = objectFactory.createDocFromBounds("polyline", 0, 0, 10, 0);
			expect(doc?.id).toMatch(
				/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
			);
		});
	});

	describe("rect", () => {
		it("width below minSize → null", () => {
			expect(
				objectFactory.createDocFromBounds("rect", 0, 0, 3, 100),
			).toBeNull();
		});

		it("height below minSize → null", () => {
			expect(
				objectFactory.createDocFromBounds("rect", 0, 0, 100, 3),
			).toBeNull();
		});

		it("valid size → returns a rect Doc", () => {
			const doc = objectFactory.createDocFromBounds("rect", 10, 20, 60, 80);
			expect(doc).not.toBeNull();
			expect(doc?.type).toBe("rect");
			const r = doc as unknown as {
				x: number;
				y: number;
				width: number;
				height: number;
			};
			expect(r.x).toBe(10);
			expect(r.y).toBe(20);
			expect(r.width).toBe(50);
			expect(r.height).toBe(60);
		});

		it("sets x correctly using min even when x1 > x2", () => {
			const doc = objectFactory.createDocFromBounds("rect", 60, 80, 10, 20);
			const r = doc as unknown as {
				x: number;
				y: number;
				width: number;
				height: number;
			};
			expect(r.x).toBe(10);
			expect(r.y).toBe(20);
			expect(r.width).toBe(50);
			expect(r.height).toBe(60);
		});

		it("overrides take precedence over RECT_DOC_DEFAULTS", () => {
			const doc = objectFactory.createDocFromBounds("rect", 0, 0, 100, 100, {
				fill: "blue",
			});
			expect((doc as { fill?: string })?.fill).toBe("blue");
		});

		it("a custom minSize can be specified", () => {
			// minSize=20 → width=15 < 20 → null
			expect(
				objectFactory.createDocFromBounds("rect", 0, 0, 15, 100, {}, 20),
			).toBeNull();
		});
	});

	describe("ellipse", () => {
		it("valid size → returns an ellipse Doc", () => {
			const doc = objectFactory.createDocFromBounds("ellipse", 0, 0, 40, 20);
			expect(doc).not.toBeNull();
			expect(doc?.type).toBe("ellipse");
			const e = doc as unknown as {
				cx: number;
				cy: number;
				rx: number;
				ry: number;
			};
			expect(e.cx).toBe(20);
			expect(e.cy).toBe(10);
			expect(e.rx).toBe(20);
			expect(e.ry).toBe(10);
		});
	});
});

describe("supportsPathDrawing", () => {
	it("is true for the types created from a list of vertices", () => {
		expect(objectFactory.supportsPathDrawing("polyline")).toBe(true);
		expect(objectFactory.supportsPathDrawing("polygon")).toBe(true);
	});

	it("is false for a type without createDocFromPoints", () => {
		expect(objectFactory.supportsPathDrawing("rect")).toBe(false);
	});

	// The drawing tool is armed through createDocFromBounds, so a factory with
	// createDocFromPoints alone would never be reached.
	it("is false for a factory with createDocFromPoints but no createDocFromBounds", () => {
		const registry = createObjectFactoryRegistry();
		const { createDocFromBounds: _omitted, ...pointsOnlyFactory } =
			objectFactory.get("polyline") as ObjectFactory;
		registry.register("polyline", pointsOnlyFactory);

		expect(registry.supportsPathDrawing("polyline")).toBe(false);
	});
});

describe("createDocFromPoints", () => {
	const drawnPoints = [
		{ x: 0, y: 0 },
		{ x: 30, y: 0 },
		{ x: 30, y: 40 },
	];

	it("creates through the type's factory", () => {
		const doc = objectFactory.createDocFromPoints("polygon", drawnPoints, {
			stroke: "#00ff00",
		}) as unknown as Record<string, unknown>;

		expect(doc.type).toBe("polygon");
		expect(doc.points).toEqual(drawnPoints);
		expect(doc.stroke).toBe("#00ff00");
	});

	it("returns null for a type that cannot be created from vertices", () => {
		expect(objectFactory.createDocFromPoints("rect", drawnPoints)).toBeNull();
	});

	it("returns null below the type's minimum number of points", () => {
		expect(
			objectFactory.createDocFromPoints("polygon", drawnPoints.slice(0, 2)),
		).toBeNull();
	});
});
