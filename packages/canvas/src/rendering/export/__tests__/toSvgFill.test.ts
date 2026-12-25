import { describe, expect, it } from "vitest";

import { toSvgFill } from "../toSvgFill";

describe("toSvgFill", () => {
	it("writes a color(srgb …) as rgb() and an opacity", () => {
		expect(toSvgFill("color(srgb 1 0.5 0 / 0.1)")).toEqual({
			fill: "rgb(255, 128, 0)",
			fillOpacity: 0.1,
		});
	});

	it("leaves the opacity out where the color gives none", () => {
		expect(toSvgFill("color(srgb 0 0 1)")).toEqual({ fill: "rgb(0, 0, 255)" });
	});

	it("reads none as 0 and holds a channel outside the range to it", () => {
		expect(toSvgFill("color(srgb none 1.2 -0.1 / none)")).toEqual({
			fill: "rgb(0, 255, 0)",
			fillOpacity: 0,
		});
	});

	it("passes every other form on as it is", () => {
		for (const color of [
			"rgb(255, 224, 138)",
			"rgba(255, 224, 138, 0.4)",
			"color(display-p3 1 0 0)",
		]) {
			expect(toSvgFill(color)).toEqual({ fill: color });
		}
	});
});
