import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../createCanvasRegistries";
import { deriveNestedCanvasRegistries } from "../deriveNestedCanvasRegistries";

describe("deriveNestedCanvasRegistries", () => {
	it("leaves out the stencils that would place an object holding a document", () => {
		const registries = createCanvasRegistries();
		registries.stencil.register({
			...registries.stencil.get("rect")!,
			id: "nested",
			objectType: "canvas",
		});
		const nested = deriveNestedCanvasRegistries(registries);

		expect(registries.stencil.get("nested")).toBeDefined();
		expect(nested.stencil.get("nested")).toBeUndefined();
		expect(nested.stencil.all().map(({ id }) => id)).toEqual(
			registries.stencil
				.all()
				.map(({ id }) => id)
				.filter((id) => id !== "nested"),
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
