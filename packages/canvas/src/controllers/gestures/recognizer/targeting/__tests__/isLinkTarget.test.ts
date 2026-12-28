// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import { isLinkTarget } from "../isLinkTarget";

/** The element with id `target` in a page made of `html`. */
const targetIn = (html: string): Element => {
	document.body.innerHTML = html;
	return document.getElementById("target")!;
};

describe("isLinkTarget", () => {
	it("is true on a link and on anything inside one", () => {
		expect(isLinkTarget(targetIn(`<a id="target" href="/a">docs</a>`))).toBe(
			true,
		);
		expect(
			isLinkTarget(
				targetIn(`<a href="/a"><strong id="target">docs</strong></a>`),
			),
		).toBe(true);
	});

	it("is false beside a link, on an <a> with no href, and with no element", () => {
		expect(
			isLinkTarget(targetIn(`<p id="target">see <a href="/a">docs</a></p>`)),
		).toBe(false);
		expect(isLinkTarget(targetIn(`<a id="target">docs</a>`))).toBe(false);
		expect(isLinkTarget(null)).toBe(false);
		expect(isLinkTarget(document)).toBe(false);
	});

	it("is false on a link of the text editing surface, which is opted out", () => {
		expect(
			isLinkTarget(
				targetIn(
					`<div data-gesture="none native-wheel"><a id="target" href="/a">docs</a></div>`,
				),
			),
		).toBe(false);
	});
});
