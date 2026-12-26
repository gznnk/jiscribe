import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../createCanvasRegistries";
import { deriveEmbeddedCanvasRegistries } from "../deriveEmbeddedCanvasRegistries";

describe("deriveEmbeddedCanvasRegistries", () => {
	it("leaves out the stencils that would place an object holding a document", () => {
		const registries = createCanvasRegistries();
		const embedded = deriveEmbeddedCanvasRegistries(registries);

		expect(registries.stencil.get("canvas")).toBeDefined();
		expect(embedded.stencil.get("canvas")).toBeUndefined();
		expect(embedded.stencil.all().map(({ id }) => id)).toEqual(
			registries.stencil
				.all()
				.map(({ id }) => id)
				.filter((id) => id !== "canvas"),
		);
	});

	it("shares every other registry with the canvas", () => {
		const registries = createCanvasRegistries();
		const { stencil: _embeddedStencil, ...embeddedRest } =
			deriveEmbeddedCanvasRegistries(registries);
		const { stencil: _stencil, ...rest } = registries;
		for (const [name, registry] of Object.entries(rest)) {
			expect(embeddedRest[name as keyof typeof embeddedRest]).toBe(registry);
		}
	});
});
