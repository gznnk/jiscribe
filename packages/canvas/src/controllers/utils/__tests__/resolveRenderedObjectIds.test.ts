import { describe, expect, it } from "vitest";

import { resolveRenderedObjectIds } from "../resolveRenderedObjectIds";

const culledObjectIds = new Set(["on-screen"]);

describe("resolveRenderedObjectIds", () => {
	it("walks and draws the culled set itself while no snapshot runs", () => {
		const resolved = resolveRenderedObjectIds(null, culledObjectIds);
		expect(resolved.walkedObjectIds).toBe(culledObjectIds);
		expect(resolved.drawnObjectIds).toBe(culledObjectIds);
	});

	it('renders the full tree for an "all" snapshot', () => {
		expect(resolveRenderedObjectIds("all", culledObjectIds)).toEqual({
			walkedObjectIds: undefined,
			drawnObjectIds: undefined,
		});
	});

	it("renders exactly the snapshot's scope, off-screen ids included", () => {
		const walkedIds = new Set(["parent", "off-screen"]);
		const drawnIds = new Set(["off-screen"]);
		const resolved = resolveRenderedObjectIds(
			{ walkedIds, drawnIds },
			culledObjectIds,
		);
		expect(resolved.walkedObjectIds).toBe(walkedIds);
		expect(resolved.drawnObjectIds).toBe(drawnIds);
	});
});
