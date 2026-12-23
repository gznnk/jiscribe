import { describe, expect, it } from "vitest";

import { normalizeTextDecoration } from "../normalizeTextDecoration";

describe("normalizeTextDecoration", () => {
	it.each([
		["underline", "underline"],
		["LINE-THROUGH Underline", "underline line-through"],
		["underline solid rgb(0, 0, 0)", "underline"],
	])("reads %s as %s", (value, expected) => {
		expect(normalizeTextDecoration(value)).toBe(expected);
	});

	it.each([[undefined], ["none"], ["overline"]])(
		"reads %s as no decoration",
		(value) => {
			expect(normalizeTextDecoration(value)).toBeUndefined();
		},
	);
});
