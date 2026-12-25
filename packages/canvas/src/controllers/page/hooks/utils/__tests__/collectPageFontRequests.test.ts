import { CANVAS_FONT_FAMILIES, DEFAULT_FONT_FAMILY } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	createPageDoc,
	createParagraph,
	createUnknownBlock,
} from "../../../__tests__/support/createPageDoc";
import { collectPageFontRequests } from "../collectPageFontRequests";

const MONO_FONT_FAMILY = CANVAS_FONT_FAMILIES.find(
	({ id }) => id === "mono",
)!.stack;

/** Every face asked for, by its three fields, with its characters in order. */
const facesOf = (page: Parameters<typeof collectPageFontRequests>[0]) =>
	collectPageFontRequests(page).map(
		({ fontStyle, fontWeight, fontFamily, text }) => [
			`${fontStyle} ${fontWeight}`,
			fontFamily,
			[...text].sort().join(""),
		],
	);

describe("collectPageFontRequests", () => {
	it("asks for the title and the headings in bold, for running text in the regular face", () => {
		expect(
			facesOf(
				createPageDoc([
					createParagraph("p1", { kind: "title", text: "ab" }),
					createParagraph("p2", { kind: "heading3", text: "bc" }),
					createParagraph("p3", { text: "xy" }),
					createParagraph("p4", { kind: "quote", text: "z" }),
				]),
			),
		).toEqual([
			["normal bold", DEFAULT_FONT_FAMILY, "abc"],
			["normal normal", DEFAULT_FONT_FAMILY, "xyz"],
		]);
	});

	it("asks for what a run draws its characters in", () => {
		expect(
			facesOf(
				createPageDoc([
					createParagraph("p1", {
						text: [
							{ text: "a", fontWeight: "bold" },
							{ text: "b", fontStyle: "italic" },
							{ text: "c", code: true },
						],
					}),
				]),
			),
		).toEqual([
			["normal bold", DEFAULT_FONT_FAMILY, "a"],
			["italic normal", DEFAULT_FONT_FAMILY, "b"],
			["normal normal", MONO_FONT_FAMILY, "c"],
		]);
	});

	it("asks for a block of code in the one face it is drawn in", () => {
		expect(
			facesOf(
				createPageDoc([
					createParagraph("p1", {
						kind: "code",
						text: [{ text: "a\n" }, { text: "b", fontWeight: "bold" }],
					}),
				]),
			),
		).toEqual([["normal normal", MONO_FONT_FAMILY, "ab"]]);
	});

	it("asks for the marks and numbers in front of the text too", () => {
		expect(
			facesOf(
				createPageDoc(
					[
						createParagraph("p1", { kind: "heading1", text: "a" }),
						createParagraph("p2", { kind: "bullet", text: "b" }),
					],
					{ headingNumbers: true },
				),
			),
		).toEqual([
			["normal bold", DEFAULT_FONT_FAMILY, ".1a"],
			["normal normal", DEFAULT_FONT_FAMILY, "b•"],
		]);
	});

	it("asks for the type name of a block it does not know, as running text", () => {
		expect(facesOf(createPageDoc([createUnknownBlock("x1", "chart")]))).toEqual(
			[["normal normal", DEFAULT_FONT_FAMILY, "achrt"]],
		);
	});

	it("asks for nothing on a page without text", () => {
		expect(facesOf(createPageDoc([createParagraph("p1")]))).toEqual([]);
	});
});
