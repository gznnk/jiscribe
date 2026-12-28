import type { TextSlotContent } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { TextSlots } from "../../../../states/objects/types/TextSlots";
import {
	contextOf,
	rangeOf,
	textRectOf,
} from "../../__tests__/support/styleFixtures";
import { runMarkEntry } from "../runMarkEntry";

const URL = "https://example.com/";
const OTHER_URL = "https://example.org/";

const link = runMarkEntry("link");
const highlight = runMarkEntry("highlight");
const code = runMarkEntry("code");

const rectOfBody = (text: TextSlotContent) =>
	textRectOf("a", { body: { text } });

const bodyOf = (object: unknown): unknown =>
	(object as { text: TextSlots }).text.body;

/** The context of a walk whose edit lands on a stretch of `a`'s body slot. */
const editing = (start: number, end: number) =>
	contextOf({ textEditRange: rangeOf("a", start, end) });

describe("runMarkEntry with a stretch of text named", () => {
	describe("apply", () => {
		it("marks the stretch alone, whatever else its runs carry", () => {
			const a = rectOfBody([
				{ text: "ab", fontWeight: "bold" },
				{ text: "cd" },
			]);
			expect(bodyOf(link.apply(a, null, URL, editing(1, 3)))).toEqual({
				text: [
					{ text: "a", fontWeight: "bold" },
					{ text: "b", fontWeight: "bold", link: URL },
					{ text: "c", link: URL },
					{ text: "d" },
				],
			});
		});

		it("undefined, or false for code, takes the mark off and leaves the others", () => {
			const a = rectOfBody([
				{ text: "abc", link: URL, highlight: "#ff0", code: true },
			]);
			expect(bodyOf(link.apply(a, null, undefined, editing(0, 3)))).toEqual({
				text: [{ text: "abc", highlight: "#ff0", code: true }],
			});
			expect(
				bodyOf(highlight.apply(a, null, undefined, editing(0, 3))),
			).toEqual({ text: [{ text: "abc", link: URL, code: true }] });
			expect(bodyOf(code.apply(a, null, false, editing(0, 1)))).toEqual({
				text: [
					{ text: "a", link: URL, highlight: "#ff0" },
					{ text: "bc", link: URL, highlight: "#ff0", code: true },
				],
			});
		});

		it("marks each row's share of a stretch reaching over a row boundary", () => {
			const a = rectOfBody(["ab", "cd"]);
			expect(bodyOf(code.apply(a, null, true, editing(1, 4)))).toEqual({
				text: [
					[{ text: "a" }, { text: "b", code: true }],
					[{ text: "c", code: true }, { text: "d" }],
				],
			});
		});

		it("a stretch already marked so → the object itself", () => {
			const a = rectOfBody([{ text: "abc", link: URL }, { text: "d" }]);
			expect(link.apply(a, null, URL, editing(0, 2))).toBe(a);
			expect(link.apply(a, null, undefined, editing(3, 4))).toBe(a);
			expect(code.apply(a, null, false, editing(0, 4))).toBe(a);
		});
	});

	describe("read", () => {
		it("one value per run covered, unmarked ones included", () => {
			const a = rectOfBody([
				{ text: "ab", link: URL, code: true },
				{ text: "cd" },
				{ text: "ef", link: OTHER_URL },
			]);
			expect(link.read(a, null, editing(1, 5))).toEqual([
				URL,
				undefined,
				OTHER_URL,
			]);
			expect(code.read(a, null, editing(1, 5))).toEqual([true, false, false]);
			expect(link.read(a, null, editing(0, 1))).toEqual([URL]);
		});

		it("the break between two rows of the slot has no say", () => {
			const a = rectOfBody([
				[{ text: "ab", code: true }],
				[{ text: "cd", code: true }],
			]);
			expect(code.read(a, null, editing(1, 4))).toEqual([true, true]);
		});
	});
});

describe("runMarkEntry with no stretch named", () => {
	describe("apply", () => {
		it("marks every character of the slot, never the slot itself", () => {
			const a = textRectOf("a", {
				body: { text: "hello", fontColor: "#d33" },
			});
			expect(bodyOf(highlight.apply(a, null, "#ff0", contextOf()))).toEqual({
				text: [{ text: "hello", highlight: "#ff0" }],
				fontColor: "#d33",
			});
		});

		it("overwrites the values the runs disagreed on", () => {
			const a = rectOfBody([
				{ text: "ab", highlight: "#ff0" },
				{ text: "cd", highlight: "#0f0" },
				{ text: "ef" },
			]);
			expect(bodyOf(highlight.apply(a, null, "#00f", contextOf()))).toEqual({
				text: [{ text: "abcdef", highlight: "#00f" }],
			});
		});

		it("goes through a row-partitioned slot row by row, an empty row staying as it is", () => {
			const a = rectOfBody(["id", "", [{ text: "name", fontWeight: "bold" }]]);
			expect(bodyOf(code.apply(a, null, true, contextOf()))).toEqual({
				text: [
					[{ text: "id", code: true }],
					"",
					[{ text: "name", fontWeight: "bold", code: true }],
				],
			});
		});

		it("reaches every slot of the object", () => {
			const a = textRectOf("a", {
				name: { text: "User" },
				attributes: { text: ["id"] },
			});
			expect(
				(
					code.apply(a, null, true, contextOf()) as unknown as {
						text: TextSlots;
					}
				).text,
			).toEqual({
				name: { text: [{ text: "User", code: true }] },
				attributes: { text: [[{ text: "id", code: true }]] },
			});
		});

		it("slots already marked so, or holding no character → the object itself", () => {
			const marked = rectOfBody([{ text: "abc", highlight: "#ff0" }]);
			expect(highlight.apply(marked, null, "#ff0", contextOf())).toBe(marked);
			const empty = textRectOf("a", {
				name: { text: "" },
				attributes: { text: ["", ""] },
			});
			expect(highlight.apply(empty, null, "#ff0", contextOf())).toBe(empty);
		});
	});

	describe("read", () => {
		it("one value per run of every slot, rows included", () => {
			const a = textRectOf("a", {
				name: { text: "User" },
				attributes: {
					text: ["id", [{ text: "docs", link: URL }, { text: "!" }]],
				},
			});
			expect(link.read(a, null, contextOf())).toEqual([
				undefined,
				undefined,
				URL,
				undefined,
			]);
		});

		it("a slot holding no character has no say", () => {
			const a = textRectOf("a", {
				name: { text: "" },
				attributes: { text: ["", [{ text: "id", code: true }]] },
			});
			expect(code.read(a, null, contextOf())).toEqual([true]);
			expect(link.read(rectOfBody(""), null, contextOf())).toEqual([]);
		});
	});
});
