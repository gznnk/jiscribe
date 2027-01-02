import { describe, expect, it } from "vitest";

import { formatDetailLine } from "../formatDetailLine";

describe("formatDetailLine", () => {
	it("keeps 300 characters and cuts a longer text to that, ellipsis included", () => {
		expect(formatDetailLine("k".repeat(300))).toBe("k".repeat(300));
		expect(formatDetailLine("k".repeat(301))).toBe(`${"k".repeat(299)}…`);
	});

	it("does not cut a surrogate pair in half", () => {
		expect(formatDetailLine(`${"k".repeat(298)}😀k`)).toBe(
			`${"k".repeat(298)}…`,
		);
		expect(formatDetailLine(`${"k".repeat(297)}😀kk`)).toBe(
			`${"k".repeat(297)}😀…`,
		);
	});

	it("puts a run of line breaks down as one space", () => {
		expect(formatDetailLine("a\r\n\nb\nc")).toBe("a b c");
	});
});
