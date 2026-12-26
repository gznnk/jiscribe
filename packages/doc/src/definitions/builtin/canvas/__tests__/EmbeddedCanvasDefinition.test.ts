import { describe, expect, it } from "vitest";

import type { EmbeddedCanvasDoc } from "../../../../model/objects/primitives/EmbeddedCanvasDoc";
import { isUnturnableFrame } from "../../../../model/objects/types/TransformFeatures";
import { builtinObjectDocDefinitions } from "../../builtinObjectDocDefinitions";
import { EmbeddedCanvasObjectFactory } from "../EmbeddedCanvasObjectFactory";
import { validateEmbeddedCanvasDoc } from "../validateEmbeddedCanvasDoc";

describe("EmbeddedCanvasObjectFactory", () => {
	it("creates a 320 × 200 frame holding an empty document, centred on the position", () => {
		expect(EmbeddedCanvasObjectFactory.calcDimensions()).toEqual({
			halfWidth: 160,
			halfHeight: 100,
		});
		expect(EmbeddedCanvasObjectFactory.createDoc({ x: 160, y: 100 })).toEqual({
			id: expect.any(String),
			type: "canvas",
			x: 0,
			y: 0,
			width: 320,
			height: 200,
			doc: { version: 1, root: [] },
		});
	});

	it("never shares the embedded document between two frames", () => {
		const first = EmbeddedCanvasObjectFactory.createDoc({
			x: 0,
			y: 0,
		}) as EmbeddedCanvasDoc;
		const second = EmbeddedCanvasObjectFactory.createDoc({
			x: 0,
			y: 0,
		}) as EmbeddedCanvasDoc;

		expect(first.doc.root).not.toBe(second.doc.root);
	});
});

describe("validateEmbeddedCanvasDoc", () => {
	const frame = { x: 0, y: 0, width: 320, height: 200 };

	it("accepts a frame", () => {
		expect(validateEmbeddedCanvasDoc(frame, "root[0]")).toEqual([]);
	});

	it.each(["x", "y", "width", "height"])(
		"is an error when the required %s is missing",
		(key) => {
			const { [key as keyof typeof frame]: _omitted, ...rest } = frame;
			expect(
				validateEmbeddedCanvasDoc(rest, "root[0]").map(({ path }) => path),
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
