import { describe, expect, it } from "vitest";

import type { NestedCanvasDoc } from "../../../../model/objects/primitives/NestedCanvasDoc";
import { isUnturnableFrame } from "../../../../model/objects/types/TransformFeatures";
import { builtinObjectDocDefinitions } from "../../builtinObjectDocDefinitions";
import { NestedCanvasObjectFactory } from "../NestedCanvasObjectFactory";
import { validateNestedCanvasDoc } from "../validateNestedCanvasDoc";

describe("NestedCanvasObjectFactory", () => {
	it("creates a 320 × 200 frame holding an empty document, centred on the position", () => {
		expect(NestedCanvasObjectFactory.calcDimensions()).toEqual({
			halfWidth: 160,
			halfHeight: 100,
		});
		expect(NestedCanvasObjectFactory.createDoc({ x: 160, y: 100 })).toEqual({
			id: expect.any(String),
			type: "canvas",
			x: 0,
			y: 0,
			width: 320,
			height: 200,
			doc: { version: 1, root: [] },
		});
	});

	it("never shares the nested document between two frames", () => {
		const first = NestedCanvasObjectFactory.createDoc({
			x: 0,
			y: 0,
		}) as NestedCanvasDoc;
		const second = NestedCanvasObjectFactory.createDoc({
			x: 0,
			y: 0,
		}) as NestedCanvasDoc;

		expect(first.doc.root).not.toBe(second.doc.root);
	});
});

describe("validateNestedCanvasDoc", () => {
	const frame = { x: 0, y: 0, width: 320, height: 200 };

	it("accepts a frame", () => {
		expect(validateNestedCanvasDoc(frame, "root[0]")).toEqual([]);
	});

	it.each(["x", "y", "width", "height"])(
		"is an error when the required %s is missing",
		(key) => {
			const { [key as keyof typeof frame]: _omitted, ...rest } = frame;
			expect(
				validateNestedCanvasDoc(rest, "root[0]").map(({ path }) => path),
			).toContain(`root[0].${key}`);
		},
	);
});

describe("the canvas definition", () => {
	it("is never turned or flipped", () => {
		expect(isUnturnableFrame(builtinObjectDocDefinitions.canvas.features)).toBe(
			true,
		);
	});
});
