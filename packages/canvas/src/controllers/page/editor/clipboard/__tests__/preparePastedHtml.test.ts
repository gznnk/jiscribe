// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import { preparePastedHtml } from "../preparePastedHtml";

const parse = (html: string): HTMLElement => {
	const { body } = document.implementation.createHTMLDocument();
	body.innerHTML = html;
	return body;
};

const prepare = (html: string): HTMLElement => parse(preparePastedHtml(html));

describe("preparePastedHtml", () => {
	it("gives HTML without anything to prepare back as it is", () => {
		const html = "<p id=a class='x'>a<br/>b";
		expect(preparePastedHtml(html)).toBe(html);
	});

	it("leaves none that comes of reading the HTML a second time", () => {
		const html =
			'<form><math><mtext></form><form><mglyph><svg><mtext><textarea><path id="</textarea><style>p{top:0}</style>">';
		expect(prepare(html).querySelector("style")).toBeNull();
	});
	it("keeps the blank line a block of code begins with", () => {
		expect(
			prepare("<style></style><pre>\n\na</pre><pre>\nb</pre>").textContent,
		).toBe("\nab");
	});
});

describe("preparePastedHtml: parts of a table without their table", () => {
	const readCells = (html: string): (string | null)[] =>
		Array.from(prepare(html).querySelectorAll("td, th, caption, col")).map(
			({ localName, textContent }) => `${localName} ${textContent}`,
		);

	it.each([
		["<tr><td>a</td><td>b</td></tr>", ["td a", "td b"]],
		["<td>a</td><td>b</td>", ["td a", "td b"]],
		["<TH class=x>a</TH><td>b</td>", ["th a", "td b"]],
		["<tbody><tr><td>a</td></tr></tbody>", ["td a"]],
		["<caption>a</caption><tr><td>b</td></tr>", ["caption a", "td b"]],
		["<col><tr><td>a</td></tr>", ["col ", "td a"]],
	])("keeps the cells of %s apart", (html, cells) => {
		for (const prepared of ["<style></style>", "<form></form>"]) {
			expect(readCells(`${html}${prepared}`)).toEqual(cells);
			expect(
				readCells(`<meta charset="utf-8"><!--x-->${html}${prepared}`),
			).toEqual(cells);
		}
	});

	it("puts nothing else into a table", () => {
		expect(prepare("<p>a</p><style></style>").innerHTML).toBe("<p>a</p>");
		expect(
			prepare(
				"<table><tr><td>a</td></tr></table><style></style>",
			).querySelectorAll("table"),
		).toHaveLength(1);
	});
});

describe("preparePastedHtml: lists of Word", () => {
	const readList = (style: string): string | null =>
		prepare(`<p style="${style}">a</p>`).children[0].getAttribute(
			"data-jiscribe-word-list",
		);

	it("reads the level off the first `mso-list` of a style", () => {
		expect(readList("margin:0;MSO-LIST: l0 level3 lfo1")).toBe("bullet 2");
		expect(readList(`mso-list:l12 level10 lfo1;mso-list:l0 level2`)).toBe(
			"bullet 9",
		);
	});

	it.each([
		"mso-list:none;mso-text:level2",
		"mso-list-id:3;mso-list-name:level2",
		"x-mso-list:l0 level2",
		"mso-list:".repeat(3),
	])("reads none off %s", (style) => {
		expect(readList(style)).toBeNull();
	});
});

describe("preparePastedHtml: forms", () => {
	it("leaves no element with another for a property of its own", () => {
		const names = ["style", "localName", "childNodes", "removeAttribute"];
		const body = prepare(
			`<form name="styleSheets">${names.map((name) => `<input name="${name}"><button id="${name}">x</button><img name="${name}">`).join("")}<p id="a">y</p></form>`,
		);
		const form = body.children[0] as HTMLElement;
		expect(form.localName).toBe("form");
		expect(form.style.display).toBe("");
		expect(form.childNodes).toBeInstanceOf(NodeList);
		expect(form.outerHTML).not.toMatch(/ (name|id)="(?!a")/);
		expect(body.querySelector("p")!.id).toBe("a");
	});
});
