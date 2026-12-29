import { describe, expect, it } from "vitest";

import {
	hasTextLinkUrlForm,
	isTextLinkUrl,
	TEXT_LINK_URL_MAX_LENGTH,
} from "../TextLinkUrl";

/** An https URL of exactly `length` characters, over a path so the host stays a legal one. */
const urlOfLength = (length: number): string =>
	"https://example.com/".padEnd(length, "a");

/** A host of exactly `length` characters, in labels no longer than a domain name allows. */
const hostOfLength = (length: number): string =>
	"a".repeat(length).replace(/(a{49})a/g, "$1.");

describe("isTextLinkUrl", () => {
	it.each([
		["https", "https://example.com/a?b=c#d"],
		["http", "http://localhost:3000"],
		["an uppercase scheme", "HTTPS://example.com"],
		["mailto", "mailto:someone@example.com?subject=hi"],
		["an uppercase mailto", "MAILTO:someone@example.com"],
		["a host and a path outside ASCII", "https://例え.jp/設計書"],
		["the longest one", urlOfLength(TEXT_LINK_URL_MAX_LENGTH)],
		["the longest host, then a path", `https://${hostOfLength(253)}/a`],
		["the longest host and nothing more", `https://${hostOfLength(253)}`],
	])("accepts %s", (_label, url) => {
		expect(isTextLinkUrl(url)).toBe(true);
	});

	it.each([
		["a script", "javascript:alert(1)"],
		["a script in mixed case", "JavaScript:alert(1)"],
		["a script behind a tab", "java\tscript:alert(1)"],
		["a data URL", "data:text/html,<p>x</p>"],
		["another scheme", "ftp://example.com"],
		["https without the slashes, relative on an https page", "https:settings"],
		["https with one slash", "https:/example.com"],
		["https with no host", "https:///path"],
		["https with a backslash for the host", "https://\\example.com"],
		["https with the host left out before a query", "https://?q=1"],
		["mailto with no recipient", "mailto:"],
		["mailto with headers alone", "mailto:?subject=hi"],
		["a protocol-relative URL", "//example.com"],
		["a relative path", "docs/setup.md"],
		["a fragment", "#heading"],
		["the empty string", ""],
		["a space inside", "https://example.com/a b"],
		["a leading space", " https://example.com"],
		["a trailing newline", "https://example.com\n"],
		["a newline inside", "https://example.com/\npath"],
		["a full-width space", "https://example.com/　path"],
		["a control character", "https://example.com/\u0000"],
		[
			"one character over the length",
			urlOfLength(TEXT_LINK_URL_MAX_LENGTH + 1),
		],
		["a host one character over the length", `https://${hostOfLength(254)}/a`],
		["a port only a URL parser refuses", "https://example.com:99999/"],
		["a non-string", 1],
		["null", null],
		["a URL object", new URL("https://example.com")],
	])("rejects %s", (_label, value) => {
		expect(isTextLinkUrl(value)).toBe(false);
	});
});

describe("hasTextLinkUrlForm", () => {
	it("passes a URL whose fault only a URL parser finds, and no other fault", () => {
		expect(hasTextLinkUrlForm("https://example.com:99999/")).toBe(true);
		expect(hasTextLinkUrlForm("javascript:alert(1)")).toBe(false);
		expect(hasTextLinkUrlForm(urlOfLength(TEXT_LINK_URL_MAX_LENGTH + 1))).toBe(
			false,
		);
	});
});
