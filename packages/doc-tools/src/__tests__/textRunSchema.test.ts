import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { TEXT_RUN_STYLE_KEYS } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { validateDoc } from "../validateDoc";

// What the published schema says about a run has to be what the parser makes of
// one: an editor reports by the schema, and the canvas opens by the parser.

const require = createRequire(import.meta.url);

type RunFieldSchema = {
	type?: string;
	pattern?: string;
	maxLength?: number;
	not?: { const: unknown };
	const?: unknown;
};

const runDef: {
	additionalProperties: boolean;
	properties: Record<string, RunFieldSchema>;
} = JSON.parse(
	readFileSync(require.resolve("@jiscribe/doc-schema/schema"), "utf8"),
).$defs.TextRun;

/** Whether the schema takes `value` for a mark of a run, by the keywords the mark defs use. */
const schemaTakes = (mark: string, value: unknown): boolean => {
	const field = runDef.properties[mark];
	return (
		typeof value === field.type &&
		(field.pattern === undefined ||
			new RegExp(field.pattern, "u").test(String(value))) &&
		(field.maxLength === undefined ||
			String(value).length <= field.maxLength) &&
		(field.not === undefined || field.not.const !== value) &&
		(field.const === undefined || field.const === value)
	);
};

/** Whether the parser takes a run carrying the mark without a remark. */
const parserTakes = (mark: string, value: unknown): boolean =>
	validateDoc(
		JSON.stringify({
			version: 1,
			root: [
				{
					id: "r1",
					type: "rect",
					x: 0,
					y: 0,
					width: 100,
					height: 60,
					text: [{ text: "docs", [mark]: value }],
				},
			],
		}),
	).diagnostics.length === 0;

describe("the published schema's text run", () => {
	it("offers the characters and every style field a run may carry, and nothing else", () => {
		expect(Object.keys(runDef.properties)).toEqual([
			"text",
			...TEXT_RUN_STYLE_KEYS,
		]);
		expect(runDef.additionalProperties).toBe(false);
	});

	it.each([
		["link", "https://example.com/a?b#c", true],
		["link", "HTTP://localhost:3000", true],
		["link", "mailto:someone@example.com", true],
		["link", `https://example.com/${"a".repeat(2028)}`, true],
		["link", `https://example.com/${"a".repeat(2029)}`, false],
		["link", "javascript:alert(1)", false],
		["link", "https:settings", false],
		["link", "docs/setup.md", false],
		["link", "https://example.com/a b", false],
		["link", "mailto:", false],
		["link", "", false],
		["link", 1, false],
		["highlight", "#ffd54f80", true],
		["highlight", "auto", false],
		["highlight", 1, false],
		["code", true, true],
		["code", false, false],
		["code", "true", false],
	])("answers %s: %j as the parser does (%s)", (mark, value, expected) => {
		expect(schemaTakes(mark, value)).toBe(expected);
		expect(parserTakes(mark, value)).toBe(expected);
	});
});
