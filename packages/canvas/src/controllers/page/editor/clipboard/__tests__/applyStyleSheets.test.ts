// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import { applyStyleSheets } from "../applyStyleSheets";

/** In the document of the test: jsdom reads the style sheets of no other. */
const apply = (html: string): void => {
	document.body.innerHTML = html;
	applyStyleSheets(document.body);
};

/** The `style` each element has in the end. */
const readStyles = (html: string): (string | null)[] => {
	apply(html);
	return Array.from(document.body.querySelectorAll("*")).map((element) =>
		element.getAttribute("style"),
	);
};

describe("applyStyleSheets", () => {
	it("writes what they say on the elements, a later rule over an earlier one", () => {
		expect(
			readStyles(
				"<style>p.a, i { font-weight: bold; color: red } .b { font-weight: 600 }</style>" +
					'<p class="a">1</p><p class="a b">2</p><p>3</p>',
			),
		).toEqual(["font-weight: bold;", "font-weight: 600;", null]);
	});

	it("leaves an element what its own style says", () => {
		expect(
			readStyles(
				'<style>p { font-weight: bold; font-style: italic }</style><p style="font-weight: 400">1</p>',
			),
		).toEqual(["font-weight: 400; font-style: italic;"]);
	});

	it("passes over rules in a group and selectors that may take long", () => {
		expect(
			readStyles(
				"<style>@media screen { p { font-weight: bold } } p:first-child, p { font-weight: bold } p[id] { font-weight: bold } p ~ p { font-weight: bold } p + p { font-weight: bold } p { font-style: italic }</style><p id=a>1</p><p id=b>2</p>",
			),
		).toEqual(["font-style: italic;", "font-style: italic;"]);
	});

	it("passes over a selector with a part so long that it takes the tab down", () => {
		const html = (selector: string) =>
			`<style>${selector} { font-weight: bold } b { font-style: italic }</style><b class="a">1</b>`;
		expect(readStyles(html(".a".repeat(100)))).toEqual([
			"font-weight: bold; font-style: italic;",
		]);
		for (const selector of [
			".a".repeat(101),
			`i, ${".a".repeat(20_000)}`,
			`b${".a\\ ".repeat(20_000)}, b`,
		]) {
			expect(readStyles(html(selector))).toEqual(["font-style: italic;"]);
		}
	});

	it.each([
		[
			"classes in the parts of selectors",
			`${`${".a".repeat(100)} { font-weight: bold } `.repeat(2001)}`,
			2001,
		],
		["rules", `${"p { top: 0 } ".repeat(10_000)}p { font-weight: bold }`, 1],
		[
			"parts of selectors",
			`${"i,".repeat(20_000)}p { font-weight: bold }`,
			2001,
		],
		["declarations", "p { font-weight: bold } ".repeat(400), 2001],
	])(
		"leaves out style sheets of too many %s whole, and nothing else",
		(_name, css, elementCount) => {
			const html = (styleSheet: string) =>
				`<style>p { font-style: italic } ${styleSheet}</style><p style="font-weight: 400">1</p>${"<p>2</p>".repeat(elementCount - 1)}`;
			expect(new Set(readStyles(html("p { font-weight: bold }")))).toEqual(
				new Set(
					[
						"font-weight: 400; font-style: italic;",
						"font-style: italic; font-weight: bold;",
					].slice(0, elementCount),
				),
			);
			apply(html(css));
			const { body } = document;
			expect(body.querySelector("style")).toBeNull();
			expect(body.textContent).toBe(`1${"2".repeat(elementCount - 1)}`);
			expect(body.children[0].getAttribute("style")).toBe("font-weight: 400");
			expect(body.lastElementChild!.getAttribute("style")).toBe(
				elementCount === 1 ? "font-weight: 400" : null,
			);
		},
	);
});
