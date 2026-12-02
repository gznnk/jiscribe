import { isCssSafeValue } from "@jiscribe/basic-validators";

import { normalizeTextDecoration } from "./normalizeTextDecoration";
import type { CssDeclarations, TableCellStyleOverlay } from "./TableHtmlGrid";

/** Asks whether a value is a color the running browser draws (CSS.supports in production). */
export type IsUsableColor = (value: string) => boolean;

/** Color values that stand for the application's default rather than a color: dropped for both fill and text. */
const DEFAULT_COLOR_VALUES = new Set(["windowtext", "auto", "transparent"]);

/** The white a spreadsheet writes on every cell it leaves unfilled. */
const WHITE_VALUES = new Set(["#fff", "#ffffff", "white", "rgb(255,255,255)"]);

/** The black a spreadsheet writes on every cell whose text color it leaves alone. */
const BLACK_VALUES = new Set(["#000", "#000000", "black", "rgb(0,0,0)"]);

/** Lower case with the whitespace taken out, for comparing a value against the sets above. */
const toComparable = (value: string): string =>
	value.toLowerCase().replaceAll(/\s+/g, "");

/** The value of the first of `properties` the source with the highest priority declares, or undefined when none does. */
const readDeclaredValue = (
	declarations: readonly CssDeclarations[],
	properties: readonly string[],
): string | undefined => {
	for (let index = declarations.length - 1; index >= 0; index--) {
		for (const property of properties) {
			const value = declarations[index][property];
			if (value !== undefined) {
				return value.trim();
			}
		}
	}
	return undefined;
};

/** A color worth carrying over: neither a default nor `defaults`, and one the CSS of a cell can take. */
const readColor = (
	value: string | undefined,
	defaults: ReadonlySet<string>,
	isUsableColor: IsUsableColor,
): string | undefined => {
	if (value === undefined) {
		return undefined;
	}
	const comparable = toComparable(value);
	if (DEFAULT_COLOR_VALUES.has(comparable) || defaults.has(comparable)) {
		return undefined;
	}
	return isCssSafeValue(value) && isUsableColor(value) ? value : undefined;
};

/** `"bold"` for a weight of 600 and over, `bold` or `bolder`; undefined for anything lighter. */
const readFontWeight = (value: string | undefined): "bold" | undefined => {
	if (value === undefined) {
		return undefined;
	}
	const keyword = value.toLowerCase();
	if (keyword === "bold" || keyword === "bolder") {
		return "bold";
	}
	return Number(keyword) >= 600 ? "bold" : undefined;
};

/** `center` / `right`; undefined for the start-aligned default (left, start, Excel's general) and anything else. */
const readTextAlign = (
	value: string | undefined,
): "center" | "right" | undefined => {
	const keyword = value?.toLowerCase();
	return keyword === "center" || keyword === "right" ? keyword : undefined;
};

/**
 * The cell formatting pasted HTML declares for one cell. Each field is read off
 * the source with the highest priority that declares it, the later sources in
 * `declarations` winning — so a `<b>` wrapping the whole content outranks the
 * cell's `style`, which outranks its class rules. A value standing for the
 * default (a weight under 600, `normal`, `none`, left alignment, a white fill,
 * a black text color, `windowtext` / `auto` / `transparent`) gives no field, so
 * the cell pasted into keeps its own; so does a color `isCssSafeValue` or
 * `isUsableColor` refuses.
 *
 * @param declarations - The cell's sources, lowest priority first (TableHtmlCell.declarations)
 * @param isUsableColor - Asked of a fill or text color once the defaults are dropped; a node test passes one taking any value
 * @returns Only the fields read; `{}` when nothing is
 */
export const resolveTableHtmlCellStyle = (
	declarations: readonly CssDeclarations[],
	isUsableColor: IsUsableColor,
): TableCellStyleOverlay => {
	const overlay: TableCellStyleOverlay = {};
	const fill = readColor(
		readDeclaredValue(declarations, ["background-color", "background"]),
		WHITE_VALUES,
		isUsableColor,
	);
	if (fill !== undefined) {
		overlay.fill = fill;
	}
	const fontWeight = readFontWeight(
		readDeclaredValue(declarations, ["font-weight"]),
	);
	if (fontWeight !== undefined) {
		overlay.fontWeight = fontWeight;
	}
	if (
		readDeclaredValue(declarations, ["font-style"])?.toLowerCase() === "italic"
	) {
		overlay.fontStyle = "italic";
	}
	const textDecoration = normalizeTextDecoration(
		readDeclaredValue(declarations, [
			"text-decoration-line",
			"text-decoration",
		]),
	);
	if (textDecoration !== undefined) {
		overlay.textDecoration = textDecoration;
	}
	const fontColor = readColor(
		readDeclaredValue(declarations, ["color"]),
		BLACK_VALUES,
		isUsableColor,
	);
	if (fontColor !== undefined) {
		overlay.fontColor = fontColor;
	}
	const textAlign = readTextAlign(
		readDeclaredValue(declarations, ["text-align"]),
	);
	if (textAlign !== undefined) {
		overlay.textAlign = textAlign;
	}
	return overlay;
};

/**
 * The declarations an element's tag stands for when it wraps a cell's whole
 * content: `<b>` / `<strong>` bold, `<i>` / `<em>` italic, `<u>` underline,
 * `<s>` / `<strike>` line-through, and `<font color>` its color.
 *
 * @param tagName - The element's local name, lower case
 * @param colorAttribute - A `<font>`'s `color` attribute, null when it has none; read for `<font>` alone
 * @returns `{}` for any other tag
 */
export const readHtmlTagDeclarations = (
	tagName: string,
	colorAttribute: string | null,
): CssDeclarations => {
	switch (tagName) {
		case "b":
		case "strong":
			return { "font-weight": "bold" };
		case "i":
		case "em":
			return { "font-style": "italic" };
		case "u":
			return { "text-decoration-line": "underline" };
		case "s":
		case "strike":
			return { "text-decoration-line": "line-through" };
		case "font":
			return colorAttribute === null ? {} : { color: colorAttribute };
		default:
			return {};
	}
};
