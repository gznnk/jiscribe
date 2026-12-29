import { TEXT_INLINE_STYLE_KEYS, TEXT_RUN_MARK_KEYS } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
	inlineTextStyleSchema,
	textMatchSchema,
	textRunMarkSchema,
} from "../inlineTextStyleSchema";

describe("inlineTextStyleSchema", () => {
	it("declares every typography field a run of characters carries, and nothing else", () => {
		expect(Object.keys(inlineTextStyleSchema).sort()).toEqual(
			[...TEXT_INLINE_STYLE_KEYS].sort(),
		);
	});
});

describe("textRunMarkSchema", () => {
	const markArgs = z.object(textRunMarkSchema).strict();

	it("declares every mark a run of characters carries, and nothing else", () => {
		expect(Object.keys(textRunMarkSchema).sort()).toEqual(
			[...TEXT_RUN_MARK_KEYS].sort(),
		);
	});

	it("takes a value to set each mark, null to take it off, and nothing to leave it", () => {
		expect(
			markArgs.safeParse({
				link: "https://example.com",
				highlight: "yellow",
				code: true,
			}).success,
		).toBe(true);
		expect(
			markArgs.safeParse({ link: null, highlight: null, code: null }).success,
		).toBe(true);
		expect(markArgs.safeParse({}).success).toBe(true);
	});

	it("says how to take code off where false is given", () => {
		const parsed = markArgs.safeParse({ code: false });
		expect(parsed.error?.issues.map(({ message }) => message)).toEqual([
			"must be true, or null to take it off",
		]);
	});
});

describe("textMatchSchema", () => {
	const matchArgs = z.object(textMatchSchema).strict();

	it("takes a stretch with or without an occurrence", () => {
		expect(matchArgs.safeParse({ match: "API" }).success).toBe(true);
		expect(matchArgs.safeParse({ match: "API", occurrence: 2 }).success).toBe(
			true,
		);
	});

	it("refuses an empty match and an occurrence that is not a count from 1", () => {
		expect(matchArgs.safeParse({ match: "" }).success).toBe(false);
		for (const occurrence of [0, 1.5]) {
			expect(matchArgs.safeParse({ match: "API", occurrence }).success).toBe(
				false,
			);
		}
	});
});
