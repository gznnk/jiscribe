import { describe, expect, it, vi } from "vitest";

import { createTestRegistries } from "../../registries/createCanvasRegistries";
import type { Stencil } from "../../ui/objects/Stencil";
import { createPlaceableStencils } from "../createPlaceableStencils";

const registries = createTestRegistries();

const idsOf = (presets: readonly Stencil[]): string[] =>
	presets.map((preset) => preset.id);

describe("createPlaceableStencils", () => {
	it("is the registry itself outside a canvas object, the canvas preset included", () => {
		const stencils = createPlaceableStencils(registries, false);
		expect(stencils).toBe(registries.stencil);
		expect(stencils.get("canvas")?.objectType).toBe("canvas");
	});

	it("leaves the canvas preset out inside one, and every other preset as registered", () => {
		const stencils = createPlaceableStencils(registries, true);
		expect(stencils.get("canvas")).toBeUndefined();
		expect(stencils.get("rect")).toBe(registries.stencil.get("rect"));
		expect(stencils.get("no-such-preset")).toBeUndefined();
		expect(idsOf(stencils.all())).toEqual(
			idsOf(registries.stencil.all()).filter((id) => id !== "canvas"),
		);
	});

	it("goes by whether the preset's type holds a document, not by its name or the preset's id", () => {
		const { objectMapper, stencil } = createTestRegistries();
		stencil.register({ ...stencil.get("rect")!, id: "wide-rect" });
		const getFeatures = objectMapper.getFeatures.bind(objectMapper);
		vi.spyOn(objectMapper, "getFeatures").mockImplementation((type) => {
			const features = getFeatures(type);
			return features && { ...features, nestedDoc: type === "rect" };
		});

		const stencils = createPlaceableStencils({ objectMapper, stencil }, true);
		expect(stencils.get("wide-rect")).toBeUndefined();
		expect(idsOf(stencils.all())).not.toContain("wide-rect");
		expect(stencils.get("canvas")?.objectType).toBe("canvas");
	});
});
