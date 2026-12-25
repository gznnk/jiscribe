import { describe, expect, it } from "vitest";

import { ParagraphKinds } from "../../../../model/objects/primitives/ParagraphDoc";
import { validateParagraphDoc } from "../validateParagraphDoc";

const path = "root[0].children[0]";

describe("validateParagraphDoc", () => {
	it("asks for no field, an empty paragraph of body text being one", () => {
		expect(validateParagraphDoc({}, path)).toEqual([]);
	});

	it.each(ParagraphKinds)('takes the kind "%s"', (kind) => {
		expect(validateParagraphDoc({ kind }, path)).toEqual([]);
	});

	it.each([1, null, ["body"]])("refuses %s for a kind", (kind) => {
		expect(validateParagraphDoc({ kind }, path)).toEqual([
			{
				path: `${path}.kind`,
				message:
					"must be one of: title, heading1, heading2, heading3, body, bullet, numbered, quote, code",
				severity: "error",
			},
		]);
	});

	it("takes every whole level from the outermost to the deepest", () => {
		for (let listLevel = 0; listLevel <= 8; listLevel++) {
			expect(validateParagraphDoc({ kind: "bullet", listLevel }, path)).toEqual(
				[],
			);
		}
	});

	it.each([-1, 9, 0.5, "1", null])("refuses %s for a level", (listLevel) => {
		expect(validateParagraphDoc({ kind: "bullet", listLevel }, path)).toEqual([
			{
				path: `${path}.listLevel`,
				message: "must be an integer between 0 and 8",
				severity: "error",
			},
		]);
	});

	it("takes a level on a paragraph that is no list item, and holds it to the same range", () => {
		expect(
			validateParagraphDoc({ kind: "heading1", listLevel: 2 }, path),
		).toEqual([]);
		expect(validateParagraphDoc({ listLevel: 9 }, path)).toHaveLength(1);
	});

	it("checks the text", () => {
		expect(
			validateParagraphDoc({ text: [{ text: "a", code: false }] }, path),
		).toEqual([
			expect.objectContaining({
				path: `${path}.text[0].code`,
				severity: "error",
			}),
		]);
	});
});
