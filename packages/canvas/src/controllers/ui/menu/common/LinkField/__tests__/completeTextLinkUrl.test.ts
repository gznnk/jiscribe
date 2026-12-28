import { describe, expect, it } from "vitest";

import { completeTextLinkUrl } from "../completeTextLinkUrl";

describe("completeTextLinkUrl", () => {
	it.each([
		"https://example.com/",
		"http://example.com",
		"HTTPS://Example.com/a?b#c",
		"mailto:name@example.com",
		"mailto:name@example.com?subject=hi",
	])("takes a URL a link may hold as it is: %s", (typed) => {
		expect(completeTextLinkUrl(typed)).toBe(typed);
	});

	it.each([
		["  https://example.com/ ", "https://example.com/"],
		["\texample.com\n", "https://example.com"],
	])("drops the whitespace around %j", (typed, url) => {
		expect(completeTextLinkUrl(typed)).toBe(url);
	});

	it("puts mailto: before a mail address", () => {
		expect(completeTextLinkUrl("name@example.com")).toBe(
			"mailto:name@example.com",
		);
	});

	it.each([
		"example.com",
		"example.com/a?b#c",
		"example.com?q=a@b.c",
		"www.example.co.jp",
		"例え.jp",
		"localhost:3000",
		"localhost/a",
		"example.com:8080/x",
		"192.168.0.1:5191/mcp",
	])("puts https:// before a web address: %s", (typed) => {
		expect(completeTextLinkUrl(typed)).toBe(`https://${typed}`);
	});

	it.each([
		["a host with no dot", "docs"],
		["a word", "設計書"],
		["a dot at an end alone", "docs."],
		["a mail address whose host has no dot", "name@docs"],
		["an absolute path", "/a"],
		["a relative path", "./a.md"],
		["a parent's path", "../a.md"],
		["a fragment", "#見出し"],
		["a scheme-relative URL", "//example.com"],
		["javascript:", "javascript:alert(1)"],
		["ftp:", "ftp://example.com/"],
		["tel:, its digits reading as a port", "tel:110"],
		["file:", "file:///etc/hosts"],
		["https: with no host", "https:settings"],
		["a user before the host", "name@example.com/a"],
		["a password before the host", "name:secret@example.com"],
		["a space inside", "example.com a"],
		["nothing", ""],
		["whitespace alone", "  "],
		["a port that is none", "example.com:99999"],
		["a URL longer than a link may hold", `example.com/${"a".repeat(2048)}`],
	])("makes nothing of %s", (_case, typed) => {
		expect(completeTextLinkUrl(typed)).toBeNull();
	});
});
