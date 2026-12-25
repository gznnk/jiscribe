import { describe, expect, it } from "vitest";

import {
	isListParagraphKind,
	isParagraphKind,
	ParagraphKinds,
} from "../ParagraphDoc";

describe("isParagraphKind", () => {
	it("is true for each of the kinds and false for anything else", () => {
		expect(ParagraphKinds.every(isParagraphKind)).toBe(true);
		expect(isParagraphKind("Title")).toBe(false);
		expect(isParagraphKind("heading4")).toBe(false);
		expect(isParagraphKind(undefined)).toBe(false);
		expect(isParagraphKind(["body"])).toBe(false);
	});
});

describe("isListParagraphKind", () => {
	it("is true for the two kinds of list item alone", () => {
		expect(ParagraphKinds.filter(isListParagraphKind)).toEqual([
			"bullet",
			"numbered",
		]);
	});
});
