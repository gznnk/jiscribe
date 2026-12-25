import { describe, expect, it } from "vitest";

import { CANVAS_FONT_FAMILIES } from "../../../../model/objects/types/text/CanvasFontFamily";
import { resolveRunFontFamily } from "../resolveRunFontFamily";

const monoStack = CANVAS_FONT_FAMILIES.find(({ id }) => id === "mono")?.stack;

describe("resolveRunFontFamily", () => {
	it("takes the family around the run when it sets nothing", () => {
		expect(resolveRunFontFamily({ fontWeight: "bold" }, "serif")).toBe("serif");
	});

	it("draws code in the monospace family, whatever is around it", () => {
		expect(resolveRunFontFamily({ code: true }, "serif")).toBe(monoStack);
		expect(resolveRunFontFamily({ code: true })).toBe(monoStack);
	});

	it("lets the run's own family win over code", () => {
		expect(
			resolveRunFontFamily({ code: true, fontFamily: "cursive" }, "serif"),
		).toBe("cursive");
	});

	it("declares nothing when neither the run nor the caller names a family", () => {
		expect(
			resolveRunFontFamily({ link: "https://example.com" }),
		).toBeUndefined();
	});
});
