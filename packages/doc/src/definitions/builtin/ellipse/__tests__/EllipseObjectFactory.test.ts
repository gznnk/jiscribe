import { describe, expect, it } from "vitest";

import { ELLIPSE_DOC_DEFAULTS } from "../../../../model/objects/primitives/ellipse/EllipseDoc";
import { EllipseObjectFactory } from "../EllipseObjectFactory";

describe("EllipseObjectFactory", () => {
	describe("createDoc", () => {
		it("creates an ellipse with default radii centered on the position", () => {
			const doc = EllipseObjectFactory.createDoc({ x: 100, y: 80 }) as Record<
				string,
				unknown
			>;

			expect(doc.type).toBe("ellipse");
			expect(doc.id).toEqual(expect.any(String));
			expect(doc.cx).toBe(100);
			expect(doc.cy).toBe(80);
			expect(doc.rx).toBe(ELLIPSE_DOC_DEFAULTS.rx);
			expect(doc.ry).toBe(ELLIPSE_DOC_DEFAULTS.ry);
		});

		it("can replace the radii via overrides", () => {
			const doc = EllipseObjectFactory.createDoc(
				{ x: 0, y: 0 },
				{ rx: 10, ry: 5 },
			) as Record<string, unknown>;

			expect(doc.rx).toBe(10);
			expect(doc.ry).toBe(5);
		});
	});

	describe("calcDimensions", () => {
		it("returns the radii directly as the half-size", () => {
			expect(EllipseObjectFactory.calcDimensions()).toEqual({
				halfWidth: ELLIPSE_DOC_DEFAULTS.rx,
				halfHeight: ELLIPSE_DOC_DEFAULTS.ry,
			});
		});

		it("applies overridden rx/ry", () => {
			expect(EllipseObjectFactory.calcDimensions({ rx: 12, ry: 8 })).toEqual({
				halfWidth: 12,
				halfHeight: 8,
			});
		});
	});

	describe("createDocFromBounds", () => {
		it("computes the center and radii from 2 points", () => {
			const doc = EllipseObjectFactory.createDocFromBounds?.(
				0,
				0,
				40,
				20,
			) as Record<string, unknown>;

			expect(doc.cx).toBe(20);
			expect(doc.cy).toBe(10);
			expect(doc.rx).toBe(20);
			expect(doc.ry).toBe(10);
		});

		it("returns null when below the minimum size", () => {
			expect(EllipseObjectFactory.createDocFromBounds?.(0, 0, 2, 2)).toBeNull();
		});
	});
});

describe("EllipseObjectFactory nested override aliasing", () => {
	// Overrides come from module-level stencil presets, so a nested value must be
	// copied into each created doc, never shared (same rule as createFrameObjectFactory).
	it("copies nested overrides instead of sharing the caller's object", () => {
		const stencilOverrides = { meta: { name: "preset" } };
		const first = EllipseObjectFactory.createDoc(
			{ x: 0, y: 0 },
			stencilOverrides,
		) as Record<string, unknown>;
		const second = EllipseObjectFactory.createDoc(
			{ x: 0, y: 0 },
			stencilOverrides,
		) as Record<string, unknown>;

		(first.meta as { name: string }).name = "edited";

		expect((second.meta as { name: string }).name).toBe("preset");
		expect(stencilOverrides.meta.name).toBe("preset");
	});
});
