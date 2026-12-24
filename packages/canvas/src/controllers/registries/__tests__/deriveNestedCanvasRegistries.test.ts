import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../createCanvasRegistries";
import { deriveNestedCanvasRegistries } from "../deriveNestedCanvasRegistries";

describe("deriveNestedCanvasRegistries", () => {
	it("leaves out the stencils that would place an object holding a document", () => {
		const registries = createCanvasRegistries();
		const nested = deriveNestedCanvasRegistries(registries);

		expect(registries.stencil.get("canvas")).toBeDefined();
		expect(nested.stencil.get("canvas")).toBeUndefined();
		expect(nested.stencil.all().map(({ id }) => id)).toEqual(
			registries.stencil
				.all()
				.map(({ id }) => id)
				.filter((id) => id !== "canvas"),
		);
	});

	it("shares every other registry with the canvas", () => {
		const registries = createCanvasRegistries();
		const { stencil: _nestedStencil, ...nestedRest } =
			deriveNestedCanvasRegistries(registries);
		const { stencil: _stencil, ...rest } = registries;
		for (const [name, registry] of Object.entries(rest)) {
			expect(nestedRest[name as keyof typeof nestedRest]).toBe(registry);
		}
	});
});
