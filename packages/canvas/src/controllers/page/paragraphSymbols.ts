import type { ParagraphKind } from "@jiscribe/doc";

/**
 * What a paragraph of a kind can be made by: one of these typed at its start and a space
 * behind it. The first of each is the one a person is told of.
 */
export const PARAGRAPH_SYMBOLS: readonly {
	kind: ParagraphKind;
	symbols: readonly [string, ...string[]];
}[] = [
	{ kind: "heading1", symbols: ["#", "＃"] },
	{ kind: "heading2", symbols: ["##", "＃＃"] },
	{ kind: "heading3", symbols: ["###", "＃＃＃"] },
	{ kind: "bullet", symbols: ["-", "*", "・"] },
	{ kind: "numbered", symbols: ["1.", "1)", "１．"] },
	{ kind: "quote", symbols: [">", "＞"] },
	{ kind: "code", symbols: ["```"] },
];
