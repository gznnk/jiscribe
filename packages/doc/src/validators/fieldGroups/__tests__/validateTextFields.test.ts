import { describe, it, expect } from "vitest";

import {
	validateParagraphTextFields,
	validateTextStyleFields,
} from "../validateTextFields";

// ─── validateTextStyleFields ──────────────────────────────────────

describe("validateTextStyleFields", () => {
	it("no errors when the text fields are missing", () => {
		expect(validateTextStyleFields({}, "root")).toEqual([]);
	});

	it("valid text fields have no errors", () => {
		const o = {
			text: "hello",
			textAlign: "center",
			verticalAlign: "middle",
			fontColor: "#000",
			fontSize: 16,
			fontFamily: "Noto Sans JP",
			fontWeight: "normal",
			fontStyle: "italic",
			textDecoration: "underline line-through",
		};
		expect(validateTextStyleFields(o, "root")).toEqual([]);
	});

	it("errors for an invalid textAlign value", () => {
		const errors = validateTextStyleFields({ textAlign: "justify" }, "root");
		expect(errors[0].path).toBe("root.textAlign");
	});

	it("accepts a text written as the runs it is styled in", () => {
		expect(
			validateTextStyleFields(
				{ text: [{ text: "he" }, { text: "llo", fontWeight: "bold" }] },
				"root",
			),
		).toEqual([]);
	});

	it("accepts the marks of a run", () => {
		expect(
			validateTextStyleFields(
				{
					text: [
						{
							text: "docs",
							link: "https://example.com",
							highlight: "#ffff0080",
							code: true,
						},
					],
				},
				"root",
			),
		).toEqual([]);
	});

	it.each([
		["a link that is no string", { link: 1 }, "link", undefined],
		[
			"a link in no form a schema allows",
			{ link: "docs/setup.md" },
			"link",
			undefined,
		],
		[
			"a link only a URL parser refuses",
			{ link: "https://example.com:99999/" },
			"link",
			true,
		],
		["an auto highlight", { highlight: "auto" }, "highlight", undefined],
		[
			"a highlight breaking out of its declaration",
			{ highlight: "red; } body {" },
			"highlight",
			true,
		],
		["code: false", { code: false }, "code", undefined],
	])(
		"errors on a run with %s, telling whether the schema reports it too",
		(_label, marks, field, beyondSchema) => {
			const errors = validateTextStyleFields(
				{ text: [{ text: "docs", ...marks }] },
				"root",
			);
			expect(errors).toMatchObject([
				{ path: `root.text[0].${field}`, severity: "error" },
			]);
			expect(errors[0].beyondSchema).toBe(beyondSchema);
		},
	);

	it("rejects an empty list of runs, which the next save would rewrite as an absent text", () => {
		const errors = validateTextStyleFields({ text: [] }, "root");
		expect(errors.map((error) => error.path)).toEqual(["root.text"]);
		expect(errors[0].message).toMatch(/empty list of runs/);
	});

	it("errors on a malformed run, pointing at the run", () => {
		expect(
			validateTextStyleFields({ text: [{ text: 1 }] }, "root")[0].path,
		).toBe("root.text[0].text");
		expect(
			validateTextStyleFields({ text: [{ text: "a", fontSize: 0 }] }, "root")[0]
				.path,
		).toBe("root.text[0].fontSize");
		expect(validateTextStyleFields({ text: ["a"] }, "root")[0].path).toBe(
			"root.text[0]",
		);
		expect(validateTextStyleFields({ text: 1 }, "root")[0].path).toBe(
			"root.text",
		);
	});

	it("textAlign: left / right has no errors", () => {
		expect(validateTextStyleFields({ textAlign: "left" }, "root")).toEqual([]);
		expect(validateTextStyleFields({ textAlign: "right" }, "root")).toEqual([]);
	});

	it("errors for an invalid verticalAlign value", () => {
		const errors = validateTextStyleFields(
			{ verticalAlign: "baseline" },
			"root",
		);
		expect(errors[0].path).toBe("root.verticalAlign");
	});

	it("verticalAlign: top / bottom has no errors", () => {
		expect(validateTextStyleFields({ verticalAlign: "top" }, "root")).toEqual(
			[],
		);
		expect(
			validateTextStyleFields({ verticalAlign: "bottom" }, "root"),
		).toEqual([]);
	});

	it("ignores unknown keys, including the removed textType", () => {
		expect(
			validateTextStyleFields({ textType: "markdown", unknownKey: 1 }, "root"),
		).toEqual([]);
	});

	it("errors when fontSize is not a number", () => {
		const errors = validateTextStyleFields({ fontSize: "16px" }, "root");
		expect(errors[0].path).toBe("root.fontSize");
	});

	it("errors when fontColor is not a string", () => {
		const errors = validateTextStyleFields({ fontColor: 0 }, "root");
		expect(errors[0].path).toBe("root.fontColor");
	});

	it("errors when fontColor contains a CSS breakout", () => {
		const errors = validateTextStyleFields(
			{ fontColor: "#000; } body {" },
			"root",
		);
		expect(errors[0].path).toBe("root.fontColor");
	});

	it("errors when fontFamily contains a CSS breakout", () => {
		const errors = validateTextStyleFields(
			{ fontFamily: "Arial; } body { display: none" },
			"root",
		);
		expect(errors[0].path).toBe("root.fontFamily");
	});

	it("errors when fontWeight contains a CSS breakout", () => {
		const errors = validateTextStyleFields(
			{ fontWeight: "bold } html {" },
			"root",
		);
		expect(errors[0].path).toBe("root.fontWeight");
	});

	it("errors when fontStyle contains a CSS breakout", () => {
		const errors = validateTextStyleFields(
			{ fontStyle: "italic } html {" },
			"root",
		);
		expect(errors[0].path).toBe("root.fontStyle");
	});

	it("errors when textDecoration contains a CSS breakout", () => {
		const errors = validateTextStyleFields(
			{ textDecoration: "underline } html {" },
			"root",
		);
		expect(errors[0].path).toBe("root.textDecoration");
	});
});
// ─── Lower bounds for optional number fields ─────────────────────

describe("lower bounds for numeric text fields", () => {
	it("fontSize below 1 errors (>= 1), unspecified is allowed", () => {
		expect(
			validateTextStyleFields({ fontSize: 0 }, "root")[0].message,
		).toContain(">= 1");
		expect(validateTextStyleFields({}, "root")).toEqual([]);
		expect(validateTextStyleFields({ fontSize: 1 }, "root")).toEqual([]);
	});
});

// ─── validateParagraphTextFields ──────────────────────────────────

describe("validateParagraphTextFields", () => {
	it("takes a missing text, a string and runs styled as a paragraph's may be", () => {
		expect(validateParagraphTextFields({}, "root")).toEqual([]);
		expect(validateParagraphTextFields({ text: "" }, "root")).toEqual([]);
		expect(
			validateParagraphTextFields(
				{
					text: [
						{ text: "a" },
						{
							text: "b",
							fontColor: "auto",
							fontWeight: "bold",
							fontStyle: "italic",
							textDecoration: "underline",
							link: "https://example.com",
							highlight: "#ffff00",
							code: true,
						},
					],
				},
				"root",
			),
		).toEqual([]);
	});

	it("checks each run's style as any text's, naming the run", () => {
		const errors = validateParagraphTextFields(
			{ text: [{ text: "a" }, { text: "b", highlight: "auto", code: false }] },
			"root",
		);
		expect(errors.map(({ path }) => path)).toEqual([
			"root.text[1].highlight",
			"root.text[1].code",
		]);
	});

	it("refuses a text that is neither a string nor runs, and an empty list of them", () => {
		expect(validateParagraphTextFields({ text: 3 }, "root")).toHaveLength(1);
		expect(validateParagraphTextFields({ text: [] }, "root")).toHaveLength(1);
		expect(
			validateParagraphTextFields({ text: [{ fontWeight: "bold" }] }, "root"),
		).toEqual([
			expect.objectContaining({ path: "root.text[0].text", severity: "error" }),
		]);
	});

	it("passes over a run's size and family and the object's own style, which are reported as unknown names", () => {
		expect(
			validateParagraphTextFields(
				{
					text: [{ text: "a", fontSize: 0, fontFamily: "red; }" }],
					fontSize: "large",
				},
				"root",
			),
		).toEqual([]);
	});
});
