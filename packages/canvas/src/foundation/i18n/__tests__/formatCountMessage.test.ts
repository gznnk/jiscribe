import { describe, expect, it } from "vitest";

import { formatCountMessage } from "../formatCountMessage";

describe("formatCountMessage", () => {
	it.each([
		["every {count}", "{count} of {count}", "12000 of 12000"],
		["nothing where the message names none", "Some more", "Some more"],
	])("fills in %s", (_name, message, expected) => {
		expect(formatCountMessage(message, 12_000)).toBe(expected);
	});
});
