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
