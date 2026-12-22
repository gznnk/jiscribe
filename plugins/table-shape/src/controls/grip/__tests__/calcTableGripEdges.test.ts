import { describe, expect, it } from "vitest";

import { calcTableGripEdges } from "../calcTableGripEdges";

describe("calcTableGripEdges", () => {
	it("moves the outer two edges out by the border and leaves the rest", () => {
		expect(calcTableGripEdges([-60, 0, 60], 4)).toEqual([-64, 0, 64]);
	});

	it("moves both edges of a single track", () => {
		expect(calcTableGripEdges([-60, 60], 4)).toEqual([-64, 64]);
	});
});
