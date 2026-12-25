import { describe, expect, it } from "vitest";

import { toLinesWithin } from "../RouteGrid";

describe("toLinesWithin", () => {
	const lines = { xs: Float64Array.of(0, 10, 20), ys: Float64Array.of(0, 5) };

	it.each([
		[
			"takes in the lines on the box's edges",
			{ left: 0, right: 20, top: 0, bottom: 5 },
			{ left: 0, right: 2, top: 0, bottom: 1 },
		],
		[
			"leaves out the lines past them",
			{ left: 1, right: 19, top: 1, bottom: 9 },
			{ left: 1, right: 1, top: 1, bottom: 1 },
		],
		[
			"ends below its start where no line is within the box",
			{ left: 11, right: 19, top: 6, bottom: 9 },
			{ left: 2, right: 1, top: 2, bottom: 1 },
		],
	])("%s", (_, box, span) => {
		expect(toLinesWithin(lines, box)).toEqual(span);
	});
});
