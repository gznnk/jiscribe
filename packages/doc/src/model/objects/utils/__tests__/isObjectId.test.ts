import { describe, expect, it } from "vitest";

import { isObjectId } from "../isObjectId";

describe("isObjectId", () => {
	it.each(["a", " ", "id-1", "日本"])("takes %j", (value) => {
		expect(isObjectId(value)).toBe(true);
	});

	it.each(["", "__proto__", "constructor", "toString", null, undefined, 1, {}])(
		"does not take %j",
		(value) => {
			expect(isObjectId(value)).toBe(false);
		},
	);
});
