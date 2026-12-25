import { describe, expect, it } from "vitest";

import { fillNoticeCount } from "../fillNoticeCount";

describe("fillNoticeCount", () => {
	it.each([
		["every {count}", "{count} of {count}", "12000 of 12000"],
		["nothing where the message names none", "Some more", "Some more"],
	])("fills in %s", (_name, message, expected) => {
		expect(fillNoticeCount(message, 12_000)).toBe(expected);
	});
});
