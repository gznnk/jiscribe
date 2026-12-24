import { describe, expect, it } from "vitest";

import { calcErEntityGripBarLength } from "../calcErEntityGripBarLength";

describe("calcErEntityGripBarLength", () => {
	it("stops 2 screen px short of each end, whatever the zoom", () => {
		expect(calcErEntityGripBarLength(25, 1)).toBe(21);
		expect(calcErEntityGripBarLength(25, 2)).toBe(23);
		expect(calcErEntityGripBarLength(25, 0.5)).toBe(17);
	});

	it("keeps half the length once the insets would take more than that", () => {
		// At 25%, the insets come to 16 world units of a 25 long row.
		expect(calcErEntityGripBarLength(25, 0.25)).toBe(12.5);
		expect(calcErEntityGripBarLength(25, 0.1)).toBe(12.5);
		expect(calcErEntityGripBarLength(0, 1)).toBe(0);
	});
});
