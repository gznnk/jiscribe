import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../createCanvasRegistries";
import { deriveEmbeddedCanvasRegistries } from "../deriveEmbeddedCanvasRegistries";

describe("deriveEmbeddedCanvasRegistries", () => {
	it("leaves out the stencils that would place an object holding a document", () => {
		const registries = createCanvasRegistries();
		registries.stencil.register({
			...registries.stencil.get("rect")!,
			id: "embedded",
			objectType: "canvas",
		});
		const embedded = deriveEmbeddedCanvasRegistries(registries);

		expect(registries.stencil.get("embedded")).toBeDefined();
		expect(embedded.stencil.get("embedded")).toBeUndefined();
		expect(embedded.stencil.all().map(({ id }) => id)).toEqual(
			registries.stencil
				.all()
				.map(({ id }) => id)
				.filter((id) => id !== "embedded"),
		);
	});

	it("shares every other registry with the canvas", () => {
		const registries = createCanvasRegistries();
		const {
			stencil: _embeddedStencil,
			objectMapper: _embeddedMapper,
			...embeddedRest
		} = deriveEmbeddedCanvasRegistries(registries);
		const {
			stencil: _stencil,
			objectMapper: _objectMapper,
			...rest
		} = registries;
		for (const [name, registry] of Object.entries(rest)) {
			expect(embeddedRest[name as keyof typeof embeddedRest]).toBe(registry);
		}
	});

	it("maps with an instance of its own, whose features are the canvas's own", () => {
		const { objectMapper } = createCanvasRegistries();
		const embedded = deriveEmbeddedCanvasRegistries({
			...createCanvasRegistries(),
			objectMapper,
		});

		expect(embedded.objectMapper).not.toBe(objectMapper);
		for (const type of ["rect", "group", "connector", "canvas"]) {
			expect(embedded.objectMapper.getFeatures(type)).toBeDefined();
			expect(embedded.objectMapper.getFeatures(type)).toBe(
				objectMapper.getFeatures(type),
			);
		}
	});
});
