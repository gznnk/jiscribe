import { describe, expect, it } from "vitest";

import { resolveRenderedObjectIds } from "../resolveRenderedObjectIds";

const culledObjectIds = new Set(["on-screen"]);

describe("resolveRenderedObjectIds", () => {
	it("renders the culled set while no snapshot runs, passing no parent through", () => {
		expect(resolveRenderedObjectIds(null, culledObjectIds)).toEqual({
			renderedObjectIds: culledObjectIds,
			passedThroughIds: undefined,
		});
	});

	it('renders the full tree for an "all" snapshot', () => {
		expect(resolveRenderedObjectIds("all", culledObjectIds)).toEqual({
			renderedObjectIds: undefined,
			passedThroughIds: undefined,
		});
	});

	it("renders exactly the snapshot's scope, off-screen ids included", () => {
		const renderedIds = new Set(["parent", "off-screen"]);
		const passedThroughIds = new Set(["parent"]);
		const resolved = resolveRenderedObjectIds(
			{ renderedIds, passedThroughIds },
			culledObjectIds,
		);
		expect(resolved.renderedObjectIds).toBe(renderedIds);
		expect(resolved.passedThroughIds).toBe(passedThroughIds);
	});
});
