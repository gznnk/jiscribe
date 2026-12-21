// isPossiblyHalfWritten restates the parser's syntax stage rather than running
// the parser. These cases hold the two to the same answer, so a change to what
// the parser takes as a syntax error shows up here instead of as a file the
// watch waits on for no reason, or one it sends half written.

import { describe, expect, it } from "vitest";

import { canvasParser } from "../canvasDefinitions";
import { isPossiblyHalfWritten } from "../host/fileMirror";

const validDocText = '{"version":1,"root":[{"type":"rect"}]}\n';

const cases: { name: string; text: string; isHalfWritten: boolean }[] = [
	{ name: "a valid document", text: validDocText, isHalfWritten: false },
	{
		name: "a document cut off part of the way",
		text: validDocText.slice(0, 20),
		isHalfWritten: true,
	},
	{ name: "an empty file", text: "", isHalfWritten: true },
	{ name: "whitespace alone", text: " \n\t", isHalfWritten: true },
	{
		name: "a document behind a byte order mark",
		text: `\uFEFF${validDocText}`,
		isHalfWritten: true,
	},
	{ name: "null", text: "null", isHalfWritten: false },
	{ name: "a bare number", text: "42", isHalfWritten: false },
	{
		name: "JSON that is not a canvas document",
		text: '{"hello":"world"}',
		isHalfWritten: false,
	},
	{
		name: "a document of an unknown version",
		text: '{"version":999,"root":[]}',
		isHalfWritten: false,
	},
	{
		name: "a document breaking the semantics (duplicate ids)",
		text: '{"version":1,"root":[{"type":"rect","id":"a"},{"type":"rect","id":"a"}]}',
		isHalfWritten: false,
	},
];

describe("isPossiblyHalfWritten", () => {
	it.each(cases)(
		"answers as the parser's syntax stage for $name",
		({ text, isHalfWritten }) => {
			expect(canvasParser.parse(text).kind === "syntax-error").toBe(
				isHalfWritten,
			);
			expect(isPossiblyHalfWritten(text)).toBe(isHalfWritten);
		},
	);
});
