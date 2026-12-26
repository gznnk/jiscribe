import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../createCanvasRegistries";
import { deriveEmbeddedCanvasRegistries } from "../deriveEmbeddedCanvasRegistries";

describe("deriveEmbeddedCanvasRegistries", () => {
	it("shares every other registry with the canvas", () => {
		const registries = createCanvasRegistries();
		const { objectMapper: _embeddedMapper, ...embeddedRest } =
			deriveEmbeddedCanvasRegistries(registries);
		const { objectMapper: _objectMapper, ...rest } = registries;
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
