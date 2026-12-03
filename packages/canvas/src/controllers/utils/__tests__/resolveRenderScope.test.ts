import { describe, expect, it } from "vitest";

import type { RenderScope } from "../../../rendering/layers/content/RenderScope";
import { resolveRenderScope } from "../resolveRenderScope";

const culledObjectIds = new Set(["on-screen"]);
const culledRenderScope: RenderScope = {
	walkedIds: culledObjectIds,
	drawnIds: culledObjectIds,
};

describe("resolveRenderScope", () => {
	it("hands back the culled scope itself while no snapshot runs", () => {
		expect(resolveRenderScope(null, culledRenderScope)).toBe(culledRenderScope);
	});

	it('renders the full tree for an "all" snapshot', () => {
		expect(resolveRenderScope("all", culledRenderScope)).toBeUndefined();
	});

	it("hands back the snapshot's scope itself, off-screen ids included", () => {
		const isolatedScope: RenderScope = {
			walkedIds: new Set(["parent", "off-screen"]),
			drawnIds: new Set(["off-screen"]),
		};
		expect(resolveRenderScope(isolatedScope, culledRenderScope)).toBe(
			isolatedScope,
		);
	});
});
