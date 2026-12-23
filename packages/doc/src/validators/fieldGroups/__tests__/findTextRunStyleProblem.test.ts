import { describe, expect, it } from "vitest";

import type { TextRunStyleChange } from "../../../model/objects/types/text/TextRunMarks";
import { findTextRunStyleProblem } from "../findTextRunStyleProblem";

describe("findTextRunStyleProblem", () => {
	it("finds none in a change that sets, clears and leaves out fields", () => {
		expect(
			findTextRunStyleProblem({
				fontWeight: "bold",
				link: "https://example.com",
				highlight: null,
				code: undefined,
			}),
		).toBeNull();
		expect(findTextRunStyleProblem({})).toBeNull();
	});

	it("names every field at fault in one sentence", () => {
		expect(
			findTextRunStyleProblem({
				fontColor: "red; } body {",
				link: "docs/setup.md",
				highlight: "auto",
				code: false,
			} as unknown as TextRunStyleChange),
		).toBe(
			[
				"fontColor: must be a safe CSS color value",
				"link: must be an absolute http:, https: or mailto: URL with no whitespace, at most 2048 characters long (253 up to its path)",
				'highlight: must be a CSS color other than "auto"',
				"code: must be true (a run that is not code leaves it out)",
			].join("; "),
		);
	});

	it("refuses null on a typography field, which cannot be unset", () => {
		expect(
			findTextRunStyleProblem({
				fontWeight: null,
			} as unknown as TextRunStyleChange),
		).toMatch(/^fontWeight: /);
	});
});
