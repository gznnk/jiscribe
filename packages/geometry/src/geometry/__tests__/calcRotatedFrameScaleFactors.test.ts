import { describe, expect, it } from "vitest";

import { calcRotatedFrameScaleFactors } from "../../geometry/calcRotatedFrameScaleFactors";

describe("calcRotatedFrameScaleFactors", () => {
	it("takes the stretch as it is on an unrotated frame and on a half-turned one", () => {
		expect(calcRotatedFrameScaleFactors(0, 2, 3)).toEqual({
			widthFactor: 2,
			heightFactor: 3,
		});
		const halfTurn = calcRotatedFrameScaleFactors(Math.PI, 2, 3);
		expect(halfTurn.widthFactor).toBeCloseTo(2, 12);
		expect(halfTurn.heightFactor).toBeCloseTo(3, 12);
	});

	it.each([Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 2])(
		"swaps the stretch on a frame turned a quarter (%f rad)",
		(angleRad) => {
			const factors = calcRotatedFrameScaleFactors(angleRad, 2, 3);
			expect(factors.widthFactor).toBeCloseTo(3, 12);
			expect(factors.heightFactor).toBeCloseTo(2, 12);
		},
	);

	it("gives each own axis the length it is stretched to in between", () => {
		const factors = calcRotatedFrameScaleFactors(Math.PI / 6, 2, 1);
		// The width axis (cos 30°, sin 30°) stretched to (2 cos 30°, sin 30°).
		expect(factors.widthFactor).toBeCloseTo(Math.sqrt(3.25), 12);
		// The height axis (-sin 30°, cos 30°) stretched to (-2 sin 30°, cos 30°).
		expect(factors.heightFactor).toBeCloseTo(Math.sqrt(1.75), 12);
	});

	it("reads a negative stretch as its magnitude", () => {
		expect(calcRotatedFrameScaleFactors(Math.PI / 6, -2, 1)).toEqual(
			calcRotatedFrameScaleFactors(Math.PI / 6, 2, 1),
		);
	});
});
