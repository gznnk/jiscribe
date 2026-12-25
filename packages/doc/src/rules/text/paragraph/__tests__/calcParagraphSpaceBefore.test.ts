import { describe, expect, it } from "vitest";

import type { ParagraphKind } from "../../../../model/objects/primitives/ParagraphDoc";
import { ParagraphKinds } from "../../../../model/objects/primitives/ParagraphDoc";
import { calcParagraphSpaceBefore } from "../calcParagraphSpaceBefore";
import { PARAGRAPH_LOOKS } from "../paragraphLooks";

describe("PARAGRAPH_LOOKS", () => {
	it("sets each kind in its own size, weight, spacing and indent", () => {
		expect(
			ParagraphKinds.map((kind) => {
				const look = PARAGRAPH_LOOKS[kind];
				return [
					kind,
					look.fontSize,
					look.isBold,
					look.spaceBefore,
					look.indent,
					look.indentPerLevel,
				];
			}),
		).toEqual([
			["title", 28, true, 8, 0, 0],
			["heading1", 22, true, 30, 0, 0],
			["heading2", 18, true, 22, 0, 0],
			["heading3", 16, true, 16, 0, 0],
			["body", 16, false, 10, 0, 0],
			["bullet", 16, false, 10, 26, 26],
			["numbered", 16, false, 10, 26, 26],
			["quote", 16, false, 10, 20, 0],
			["code", 14, false, 16, 0, 0],
		]);
	});
});

describe("calcParagraphSpaceBefore", () => {
	it("is the kind's own at the top of a page and under a block of an unknown type", () => {
		for (const kind of ParagraphKinds) {
			expect(calcParagraphSpaceBefore(null, kind)).toBe(
				PARAGRAPH_LOOKS[kind].spaceBefore,
			);
		}
	});

	it("is the kind's own under running text and a quote", () => {
		for (const previousKind of ["body", "quote"] as const) {
			for (const kind of ParagraphKinds) {
				expect(calcParagraphSpaceBefore(previousKind, kind)).toBe(
					PARAGRAPH_LOOKS[kind].spaceBefore,
				);
			}
		}
	});

	it("keeps the items of a list close, whichever kind either is", () => {
		expect(calcParagraphSpaceBefore("bullet", "bullet")).toBe(4);
		expect(calcParagraphSpaceBefore("bullet", "numbered")).toBe(4);
		expect(calcParagraphSpaceBefore("numbered", "bullet")).toBe(4);
		expect(calcParagraphSpaceBefore("numbered", "body")).toBe(10);
		expect(calcParagraphSpaceBefore("body", "bullet")).toBe(10);
	});

	it.each<ParagraphKind>(["title", "heading1", "heading2", "heading3"])(
		"keeps what a %s heads close under it, but for another heading",
		(previousKind) => {
			for (const kind of [
				"body",
				"bullet",
				"numbered",
				"quote",
				"code",
			] as const) {
				expect(calcParagraphSpaceBefore(previousKind, kind)).toBe(8);
			}
			for (const kind of [
				"title",
				"heading1",
				"heading2",
				"heading3",
			] as const) {
				expect(calcParagraphSpaceBefore(previousKind, kind)).toBe(
					PARAGRAPH_LOOKS[kind].spaceBefore,
				);
			}
		},
	);

	it("sets what follows a block of code further off, unless its own space is wider still", () => {
		expect(calcParagraphSpaceBefore("code", "body")).toBe(16);
		expect(calcParagraphSpaceBefore("code", "bullet")).toBe(16);
		expect(calcParagraphSpaceBefore("code", "title")).toBe(16);
		expect(calcParagraphSpaceBefore("code", "code")).toBe(16);
		expect(calcParagraphSpaceBefore("code", "heading2")).toBe(22);
		expect(calcParagraphSpaceBefore("code", "heading1")).toBe(30);
	});
});
