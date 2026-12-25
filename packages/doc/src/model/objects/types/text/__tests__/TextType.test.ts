import { describe, expect, it } from "vitest";

import { CONNECTOR_LABEL_TEXT_STYLE_KEYS } from "../../../connector/ConnectorDoc";
import { TEXT_SLOT_STYLE_KEYS } from "../TextSlot";
import {
	acceptsTextEmphasisStyle,
	hasLabelFill,
	isCaptionText,
	isPlainText,
	isSingleBodyText,
	textStyleKeysOf,
} from "../TextType";

describe("isSingleBodyText", () => {
	it("is true for the root-form types and false for the rest", () => {
		expect(isSingleBodyText("body")).toBe(true);
		expect(isSingleBodyText("source")).toBe(true);
		expect(isSingleBodyText("label")).toBe(true);
		expect(isSingleBodyText("innerLabel")).toBe(true);
		expect(isSingleBodyText("paragraph")).toBe(true);
		expect(isSingleBodyText("slots")).toBe(false);
		expect(isSingleBodyText("pathLabel")).toBe(false);
		expect(isSingleBodyText(undefined)).toBe(false);
	});
});

describe("isCaptionText", () => {
	it("is true for the two caption types sized from their own text", () => {
		expect(isCaptionText("label")).toBe(true);
		expect(isCaptionText("innerLabel")).toBe(true);
		expect(isCaptionText("body")).toBe(false);
		expect(isCaptionText("source")).toBe(false);
		expect(isCaptionText("slots")).toBe(false);
		expect(isCaptionText("pathLabel")).toBe(false);
		expect(isCaptionText("paragraph")).toBe(false);
		expect(isCaptionText(undefined)).toBe(false);
	});
});

describe("hasLabelFill", () => {
	it("is true for a label caption alone, an innerLabel one sitting on the shape's own fill", () => {
		expect(hasLabelFill("label")).toBe(true);
		expect(hasLabelFill("innerLabel")).toBe(false);
		expect(hasLabelFill("body")).toBe(false);
		expect(hasLabelFill("source")).toBe(false);
		expect(hasLabelFill("slots")).toBe(false);
		expect(hasLabelFill("pathLabel")).toBe(false);
		expect(hasLabelFill("paragraph")).toBe(false);
		expect(hasLabelFill(undefined)).toBe(false);
	});
});

describe("textStyleKeysOf", () => {
	it("gives a type holding no text nothing to be styled with", () => {
		expect(textStyleKeysOf(undefined)).toEqual([]);
	});

	it("gives a paragraph nothing to be styled with, its kind deciding its look", () => {
		expect(textStyleKeysOf("paragraph")).toEqual([]);
	});

	it("gives a body and a slots type the whole slot set, in its own order", () => {
		expect(textStyleKeysOf("body")).toEqual([...TEXT_SLOT_STYLE_KEYS]);
		expect(textStyleKeysOf("slots")).toEqual([...TEXT_SLOT_STYLE_KEYS]);
	});

	it("takes the emphasis half off a source type, keeping the order of the rest", () => {
		expect(textStyleKeysOf("source")).toEqual([
			"textAlign",
			"verticalAlign",
			"fontColor",
			"fontSize",
			"fontFamily",
		]);
	});

	it("takes the vertical placement off a label type, keeping the order of the rest", () => {
		expect(textStyleKeysOf("label")).toEqual(
			TEXT_SLOT_STYLE_KEYS.filter((key) => key !== "verticalAlign"),
		);
		expect(textStyleKeysOf("label")).toContain("fontWeight");
		expect(textStyleKeysOf("innerLabel")).toEqual(textStyleKeysOf("label"));
	});

	it("gives a pathLabel type the caption's set, the slot set less verticalAlign", () => {
		expect(textStyleKeysOf("pathLabel")).toEqual(textStyleKeysOf("label"));
		expect(textStyleKeysOf("pathLabel")).toEqual(
			TEXT_SLOT_STYLE_KEYS.filter((key) => key !== "verticalAlign"),
		);
	});

	it("gives a pathLabel type what a connector's label holds (CONNECTOR_LABEL_TEXT_STYLE_KEYS)", () => {
		expect(textStyleKeysOf("pathLabel")).toEqual([
			...CONNECTOR_LABEL_TEXT_STYLE_KEYS,
		]);
	});

	it("answers with a fresh array, so a caller may keep what it is handed", () => {
		expect(textStyleKeysOf("body")).not.toBe(textStyleKeysOf("body"));
		expect(textStyleKeysOf("pathLabel")).not.toBe(textStyleKeysOf("pathLabel"));
	});
});

describe("acceptsTextEmphasisStyle", () => {
	it("is true for every type but the ones whose syntax or kind sets the emphasis", () => {
		expect(acceptsTextEmphasisStyle("body")).toBe(true);
		expect(acceptsTextEmphasisStyle("slots")).toBe(true);
		expect(acceptsTextEmphasisStyle("label")).toBe(true);
		expect(acceptsTextEmphasisStyle("innerLabel")).toBe(true);
		expect(acceptsTextEmphasisStyle("pathLabel")).toBe(true);
		expect(acceptsTextEmphasisStyle("source")).toBe(false);
		expect(acceptsTextEmphasisStyle("paragraph")).toBe(false);
		expect(acceptsTextEmphasisStyle(undefined)).toBe(false);
	});
});

describe("isPlainText", () => {
	it("is true for a source type alone, a pathLabel one taking runs like a body", () => {
		expect(isPlainText("source")).toBe(true);
		expect(isPlainText("pathLabel")).toBe(false);
		expect(isPlainText("body")).toBe(false);
		expect(isPlainText("label")).toBe(false);
		expect(isPlainText("innerLabel")).toBe(false);
		expect(isPlainText("slots")).toBe(false);
		expect(isPlainText("paragraph")).toBe(false);
		expect(isPlainText(undefined)).toBe(false);
	});
});
