import { applyStyleSheets } from "./applyStyleSheets";
import { markWordLists } from "./markWordLists";
import { removeHidingNames } from "./removeHidingNames";

/** What each step below is about, as it has to stand in the HTML. */
const PREPARED_PART = /<form|<style|mso-list/i;

/** What a part of a table has to stand in for the parser to keep its tag, by that tag. */
const TABLE_PART_PARENTS: ReadonlyMap<string, readonly string[]> = new Map([
	["thead", ["table"]],
	["tbody", ["table"]],
	["tfoot", ["table"]],
	["caption", ["table"]],
	["colgroup", ["table"]],
	["col", ["table", "colgroup"]],
	["tr", ["table", "tbody"]],
	["td", ["table", "tbody", "tr"]],
	["th", ["table", "tbody", "tr"]],
]);

/**
 * Puts HTML that begins with a part of a table into the table it is missing, as
 * ProseMirror does with what it reads: its cells would run together otherwise.
 */
const wrapTableParts = (html: string): string => {
	const content = html.replace(/^(\s*<meta [^>]*>)*/i, "");
	const firstTagName = /<([a-z]+)/i.exec(content)?.[1].toLowerCase() ?? "";
	const parentNames = TABLE_PART_PARENTS.get(firstTagName);
	return parentNames === undefined
		? html
		: `${parentNames.map((name) => `<${name}>`).join("")}${content}`;
};

/** The parser drops a line break right behind `<pre>`, and what writes the HTML does not put it back. */
const keepFirstLineBreaks = (body: HTMLElement): void => {
	for (const pre of Array.from(body.querySelectorAll("pre"))) {
		if (pre.firstChild instanceof Text && pre.firstChild.data[0] === "\n") {
			pre.firstChild.data = `\n${pre.firstChild.data}`;
		}
	}
};

/**
 * Makes the HTML of a clipboard or a drop ready for what reads it (readPastedBlocks): no
 * element hides a property of another, Word's lists are told by an attribute and what the
 * `<style>` elements say is on the elements it is about. In a document of its own, where
 * nothing runs and nothing is requested.
 *
 * @param html - Any HTML; without a form, a style sheet or a list of Word's it comes back
 *   as it is
 */
export const preparePastedHtml = (html: string): string => {
	if (!PREPARED_PART.test(html)) {
		return html;
	}
	const { body } = document.implementation.createHTMLDocument();
	body.innerHTML = wrapTableParts(html);
	removeHidingNames(body);
	// Before the style sheets: to write one property of a `style`, a browser writes it
	// anew without those it does not know, Word's among them.
	markWordLists(body);
	applyStyleSheets(body);
	keepFirstLineBreaks(body);
	// HTML can be made to read as something else the second time. ProseMirror would apply a
	// style sheet that comes of it, whatever time that takes.
	return body.innerHTML.replace(/<style/gi, "<x-style");
};
