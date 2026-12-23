import { describe, expect, it, vi } from "vitest";

import {
	readHtmlTagDeclarations,
	resolveTableHtmlCellStyle,
} from "../resolveTableHtmlCellStyle";
import type { CssDeclarations } from "../TableHtmlGrid";

/** Takes any color: node has no CSS.supports, and the color checks are the e2e's. */
const anyColor = () => true;

const resolve = (...declarations: CssDeclarations[]) =>
	resolveTableHtmlCellStyle(declarations, anyColor);

describe("resolveTableHtmlCellStyle", () => {
	it("reads each CSS property into its cell field", () => {
		expect(
			resolve({
				"background-color": "#ffc000",
				"font-weight": "bold",
				"font-style": "italic",
				"text-decoration-line": "line-through underline",
				color: "#c00000",
				"text-align": "center",
			}),
		).toEqual({
			fill: "#ffc000",
			fontWeight: "bold",
			fontStyle: "italic",
			textDecoration: "underline line-through",
			fontColor: "#c00000",
			textAlign: "center",
		});
	});

	it.each([
		["background", { background: "yellow" }, { fill: "yellow" }],
		[
			"text-decoration",
			{ "text-decoration": "underline" },
			{ textDecoration: "underline" },
		],
		["font-weight 700", { "font-weight": "700" }, { fontWeight: "bold" }],
		["font-weight 600", { "font-weight": "600" }, { fontWeight: "bold" }],
		["font-weight bolder", { "font-weight": "bolder" }, { fontWeight: "bold" }],
		["text-align right", { "text-align": "right" }, { textAlign: "right" }],
	])("reads %s", (_label, declarations, expected) => {
		expect(resolve(declarations)).toEqual(expected);
	});

	it.each([
		["font-weight under 600", { "font-weight": "500" }],
		["font-weight normal", { "font-weight": "normal" }],
		["font-style normal", { "font-style": "normal" }],
		["text-decoration none", { "text-decoration-line": "none" }],
		["text-align left", { "text-align": "left" }],
		["text-align start", { "text-align": "start" }],
		["text-align general", { "text-align": "general" }],
		["a white fill as #fff", { "background-color": "#fff" }],
		["a white fill as #FFFFFF", { "background-color": "#FFFFFF" }],
		["a white fill as white", { "background-color": "white" }],
		["a white fill as rgb()", { "background-color": "rgb(255, 255, 255)" }],
		["a black text color as #000", { color: "#000" }],
		["a black text color as #000000", { color: "#000000" }],
		["a black text color as black", { color: "black" }],
		["a black text color as rgb()", { color: "rgb(0, 0, 0)" }],
		["windowtext", { color: "windowtext", "background-color": "windowtext" }],
		["auto", { color: "auto", "background-color": "auto" }],
		[
			"transparent",
			{ color: "transparent", "background-color": "transparent" },
		],
		["a color unsafe to inline", { color: "red; background: url(x)" }],
	])("reads nothing from %s", (_label, declarations) => {
		expect(resolve(declarations)).toEqual({});
	});

	it("keeps a black fill and a white text color, which are no spreadsheet default", () => {
		expect(
			resolve({ "background-color": "#000000", color: "#ffffff" }),
		).toEqual({ fill: "#000000", fontColor: "#ffffff" });
	});

	it("asks the color check after dropping the defaults, and drops what it refuses", () => {
		const isUsableColor = vi.fn((value: string) => value !== "nocolor");

		expect(
			resolveTableHtmlCellStyle(
				[{ "background-color": "white", color: "nocolor" }],
				isUsableColor,
			),
		).toEqual({});
		expect(isUsableColor).toHaveBeenCalledWith("nocolor");
		expect(isUsableColor).not.toHaveBeenCalledWith("white");
	});

	it("reads each property off the source with the highest priority declaring it", () => {
		const classRule = {
			"background-color": "#ff0000",
			"font-weight": "700",
			color: "#0000ff",
		};
		const inline = { "background-color": "#00ff00" };
		const wrapper = { color: "#123456" };

		expect(resolve(classRule, inline, wrapper)).toEqual({
			fill: "#00ff00",
			fontWeight: "bold",
			fontColor: "#123456",
		});
	});

	it("lets a default from a higher source hide a value from a lower one", () => {
		expect(
			resolve({ "font-weight": "bold" }, { "font-weight": "normal" }),
		).toEqual({});
	});
});

describe("readHtmlTagDeclarations", () => {
	it.each([
		["b", { "font-weight": "bold" }],
		["strong", { "font-weight": "bold" }],
		["i", { "font-style": "italic" }],
		["em", { "font-style": "italic" }],
		["u", { "text-decoration-line": "underline" }],
		["s", { "text-decoration-line": "line-through" }],
		["strike", { "text-decoration-line": "line-through" }],
		["span", {}],
		["div", {}],
	])("reads <%s>", (tagName, expected) => {
		expect(readHtmlTagDeclarations(tagName, null)).toEqual(expected);
	});

	it("reads a font's color attribute, and only a font's", () => {
		expect(readHtmlTagDeclarations("font", "red")).toEqual({ color: "red" });
		expect(readHtmlTagDeclarations("font", null)).toEqual({});
		expect(readHtmlTagDeclarations("span", "red")).toEqual({});
	});

	it("reads wrappers as the highest-priority sources of a cell", () => {
		expect(
			resolve(
				{ "font-weight": "normal" },
				readHtmlTagDeclarations("b", null),
				readHtmlTagDeclarations("font", "#ff0000"),
			),
		).toEqual({ fontWeight: "bold", fontColor: "#ff0000" });
	});
});
