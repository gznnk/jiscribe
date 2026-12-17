import { readHtmlTagDeclarations } from "./resolveTableHtmlCellStyle";
import type { CssDeclarations, TableHtmlCell } from "./TableHtmlGrid";
import { TABLE_PASTE_LIMITS } from "./tablePasteLimits";

/** Class name to the declarations its rules make, keyed `.name` for a bare class selector and `tag.name` for a tag-qualified one. */
type ClassRules = ReadonlyMap<string, CssDeclarations>;

/** The tags a class selector may be qualified with and still be read: a cell, and the two wrappers that take a class. */
const CLASS_SELECTOR = /^(td|font|span)?\.([\w-]+)$/i;

/** Elements in a cell or a body that hold no content of their own. */
const IGNORED_TAGS = new Set(["style", "meta"]);

/** Every property a declaration block sets, by its lower-case name. */
const readStyleDeclarations = (style: CSSStyleDeclaration): CssDeclarations => {
	const declarations: Record<string, string> = {};
	for (let index = 0; index < style.length; index++) {
		const property = style.item(index);
		declarations[property] = style.getPropertyValue(property);
	}
	return declarations;
};

/**
 * The class rules of every `<style>` in the document, read through a
 * constructed stylesheet, which never fetches what an `@import` names. Only
 * `.name` and `td.name` / `font.name` / `span.name` selectors are kept; none
 * at all where the browser cannot construct a stylesheet.
 */
const readClassRules = (parsed: Document): ClassRules => {
	const rules = new Map<string, Record<string, string>>();
	if (
		typeof CSSStyleSheet === "undefined" ||
		typeof CSSStyleRule === "undefined"
	) {
		return rules;
	}
	const styleElements = parsed.querySelectorAll("style");
	for (let styleIndex = 0; styleIndex < styleElements.length; styleIndex++) {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(styleElements[styleIndex].textContent ?? "");
		for (let ruleIndex = 0; ruleIndex < sheet.cssRules.length; ruleIndex++) {
			const rule = sheet.cssRules[ruleIndex];
			if (!(rule instanceof CSSStyleRule)) {
				continue;
			}
			const declarations = readStyleDeclarations(rule.style);
			for (const selector of rule.selectorText.split(",")) {
				const matched = CLASS_SELECTOR.exec(selector.trim());
				if (matched === null) {
					continue;
				}
				const key = `${(matched[1] ?? "").toLowerCase()}.${matched[2]}`;
				rules.set(key, { ...rules.get(key), ...declarations });
			}
		}
	}
	return rules;
};

/** The declarations an element's classes take from `rules`, tag-qualified selectors over bare ones. */
const readClassDeclarations = (
	element: Element,
	rules: ClassRules,
): CssDeclarations => {
	if (rules.size === 0 || element.classList.length === 0) {
		return {};
	}
	const classNames = element.className.split(/\s+/).filter(Boolean);
	return Object.assign(
		{},
		...classNames.map((className) => rules.get(`.${className}`)),
		...classNames.map((className) =>
			rules.get(`${element.localName}.${className}`),
		),
	);
};

const readInlineDeclarations = (element: Element): CssDeclarations =>
	element instanceof HTMLElement ? readStyleDeclarations(element.style) : {};

/**
 * The one element `parent` holds its whole content in, or null when it holds
 * text of its own, or two elements or more. Comments, whitespace and
 * `<style>` / `<meta>` are passed over.
 */
const readSoleChildElement = (parent: Element): Element | null => {
	let soleChild: Element | null = null;
	for (let index = 0; index < parent.childNodes.length; index++) {
		const node = parent.childNodes[index];
		if (node.nodeType === Node.TEXT_NODE) {
			if (node.textContent?.trim() !== "") {
				return null;
			}
		} else if (node instanceof Element) {
			if (IGNORED_TAGS.has(node.localName)) {
				continue;
			}
			if (soleChild !== null) {
				return null;
			}
			soleChild = node;
		}
	}
	return soleChild;
};

/** What one element wrapping a cell's whole content declares, lowest priority first. */
const readWrapperDeclarations = (
	element: Element,
	rules: ClassRules,
): CssDeclarations[] => {
	switch (element.localName) {
		case "font":
			return [
				readHtmlTagDeclarations("font", element.getAttribute("color")),
				readClassDeclarations(element, rules),
			];
		case "span":
			return [
				readClassDeclarations(element, rules),
				readInlineDeclarations(element),
			];
		default:
			return [readHtmlTagDeclarations(element.localName, null)];
	}
};

/** The declarations of the elements nested one inside the next, each holding the whole of `container`'s content, outermost first. */
const readWrappersDeclarations = (
	container: Element,
	rules: ClassRules,
): CssDeclarations[] => {
	const declarations: CssDeclarations[] = [];
	for (
		let wrapper = readSoleChildElement(container);
		wrapper !== null;
		wrapper = readSoleChildElement(wrapper)
	) {
		declarations.push(...readWrapperDeclarations(wrapper, rules));
	}
	return declarations;
};

/** The rows of the first table, each row's cells read; null past TABLE_PASTE_LIMITS, read no further. */
const readTableRows = (
	table: HTMLTableElement,
	rules: ClassRules,
): TableHtmlCell[][] | null => {
	if (table.rows.length > TABLE_PASTE_LIMITS.rowCount) {
		return null;
	}
	let cellCount = 0;
	const rows: TableHtmlCell[][] = [];
	for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex++) {
		const { cells } = table.rows[rowIndex];
		cellCount += cells.length;
		if (
			cells.length > TABLE_PASTE_LIMITS.columnCount ||
			cellCount > TABLE_PASTE_LIMITS.cellCount
		) {
			return null;
		}
		const rowCells: TableHtmlCell[] = [];
		for (let cellIndex = 0; cellIndex < cells.length; cellIndex++) {
			const cell = cells[cellIndex];
			rowCells.push({
				colSpan: cell.colSpan,
				rowSpan: cell.rowSpan,
				declarations: [
					readClassDeclarations(cell, rules),
					readInlineDeclarations(cell),
					...readWrappersDeclarations(cell, rules),
				],
			});
		}
		rows.push(rowCells);
	}
	return rows;
};

/**
 * Reads the cells of a clipboard's text/html and the CSS declarations each is
 * styled with (TableHtmlCell), for matchTableHtmlStyles to turn into
 * formatting. The markup is untrusted: it is parsed into a document of its own
 * (DOMParser) and read, never inserted anywhere, and its `<style>` read into a
 * constructed stylesheet that fetches nothing.
 *
 * The cells are those of the first `<table>`, its own rows and their own
 * cells (a table nested in a cell contributes none). With no `<table>`, one
 * element wrapping the body's whole content reads as one cell, the way a
 * spreadsheet may write a single cell.
 *
 * @param html - The clipboard's text/html
 * @returns The cells row by row; null where DOMParser is missing, the markup has no table and no single wrapping element, it has more rows or cells than TABLE_PASTE_LIMITS (read no further), or reading it throws
 */
export const readTableHtmlGrid = (html: string): TableHtmlCell[][] | null => {
	if (typeof DOMParser === "undefined") {
		return null;
	}
	try {
		const parsed = new DOMParser().parseFromString(html, "text/html");
		const rules = readClassRules(parsed);
		const table = parsed.querySelector("table");
		if (table !== null) {
			return readTableRows(table, rules);
		}
		const declarations = readWrappersDeclarations(parsed.body, rules);
		return declarations.length === 0
			? null
			: [[{ colSpan: 1, rowSpan: 1, declarations }]];
	} catch {
		return null;
	}
};

/**
 * Whether the running browser draws `value` as a color, the check
 * matchTableHtmlStyles is handed for a pasted fill or text color. False
 * wherever `CSS` is missing (Node), so no color is pasted there.
 *
 * @param value - A declared color, already through isCssSafeValue
 */
export const isSupportedCssColor = (value: string): boolean =>
	typeof CSS !== "undefined" && CSS.supports("color", value);
