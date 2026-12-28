// @vitest-environment jsdom

import { isTextLinkUrl, TEXT_LINK_URL_PATTERN } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { PRESSABLE_LINK_SELECTOR } from "../CanvasViewStyled";

/** Whether a drawn link to `href` takes a press while links are pressable. */
const isPressable = (href: string): boolean => {
	const link = document.createElement("a");
	link.setAttribute("href", href);
	return link.matches(PRESSABLE_LINK_SELECTOR);
};

/** The schemes the selector's prefixes name. */
const listPressableSchemes = (): string[] =>
	[...PRESSABLE_LINK_SELECTOR.matchAll(/href\^="([a-z]+):/g)].map(
		([, scheme]) => scheme,
	);

/**
 * The schemes a run's link may have, read off the pattern, which spells each letter
 * out in both cases (`[Hh][Tt][Tt][Pp][Ss]?:`).
 */
const listTextLinkSchemes = (): string[] =>
	[
		...TEXT_LINK_URL_PATTERN.replace(/\[([A-Z])([a-z])\]/g, "$2").matchAll(
			/([a-z]+)([a-z]\?)?:/g,
		),
	].flatMap(([, scheme, optionalLetter]) =>
		optionalLetter === undefined
			? [scheme]
			: [scheme, `${scheme}${optionalLetter[0]}`],
	);

describe("PRESSABLE_LINK_SELECTOR", () => {
	it("names the schemes a run's link may have, no more and no fewer", () => {
		expect(listPressableSchemes().sort()).toEqual(["http", "https", "mailto"]);
		expect(listTextLinkSchemes().sort()).toEqual(listPressableSchemes().sort());
	});

	it("matches the links a run may have, the scheme in either case", () => {
		for (const href of [
			"https://example.com/a?b#c",
			"http://example.com",
			"HTTPS://EXAMPLE.COM/",
			"mailto:someone@example.com",
			"MailTo:someone@example.com",
		]) {
			expect([href, isTextLinkUrl(href)]).toEqual([href, true]);
			expect([href, isPressable(href)]).toEqual([href, true]);
		}
	});

	it("matches none of the other links a Markdown body may hold", () => {
		for (const href of [
			"docs/setup.md",
			"/settings",
			"#heading",
			"//example.com/",
			"tel:+15550100",
			"ftp://example.com/",
			// Relative on an https page, for all its scheme.
			"https:settings",
		]) {
			expect([href, isPressable(href)]).toEqual([href, false]);
		}
	});
});
