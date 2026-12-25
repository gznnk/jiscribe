import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultCanvasMessages } from "../../../../foundation/i18n/CanvasMessages";
import { jaCanvasMessages } from "../../../../foundation/i18n/jaCanvasMessages";
import { buildPageShortcutGroups } from "../utils/buildPageShortcutGroups";

const describeGroups = (locale: "en" | "ja") =>
	buildPageShortcutGroups(
		locale === "ja"
			? { ...defaultCanvasMessages, ...jaCanvasMessages }
			: defaultCanvasMessages,
		locale,
	).map(({ title, entries }) => [
		title,
		...entries.map(({ label, tokens }) => `${label}: ${tokens.join(" ")}`),
	]);

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("buildPageShortcutGroups", () => {
	it("lists the keys and the symbols of a page", () => {
		vi.stubGlobal("navigator", { platform: "Win32", userAgent: "Windows" });
		expect(describeGroups("en")).toMatchInlineSnapshot(`
			[
			  [
			    "Text",
			    "Bold: Ctrl B",
			    "Italic: Ctrl I",
			    "Strikethrough: Ctrl Shift X",
			    "Inline code: Ctrl E",
			    "Highlight: Ctrl Shift H",
			    "Link: Ctrl K",
			  ],
			  [
			    "Paragraphs",
			    "List item one level in: Tab",
			    "List item one level out: Shift Tab",
			    "New line in code: Enter",
			    "New paragraph after code: Ctrl Enter",
			    "Line break in the paragraph: Shift Enter",
			  ],
			  [
			    "Typed at the start of a line",
			    "Heading 1: # Space",
			    "Heading 2: ## Space",
			    "Heading 3: ### Space",
			    "Bulleted list: - Space",
			    "Numbered list: 1. Space",
			    "Quote: > Space",
			    "Code: \`\`\` Space",
			  ],
			  [
			    "History",
			    "Undo: Ctrl Z",
			    "Redo: Ctrl Shift Z",
			  ],
			]
		`);
	});

	it("names them in Japanese", () => {
		vi.stubGlobal("navigator", { platform: "Win32", userAgent: "Windows" });
		expect(describeGroups("ja")).toMatchInlineSnapshot(`
			[
			  [
			    "文字",
			    "太字: Ctrl B",
			    "斜体: Ctrl I",
			    "取り消し線: Ctrl Shift X",
			    "インラインコード: Ctrl E",
			    "ハイライト: Ctrl Shift H",
			    "リンク: Ctrl K",
			  ],
			  [
			    "段落",
			    "リストの段を下げる: Tab",
			    "リストの段を上げる: Shift Tab",
			    "コードの中で改行: Enter",
			    "コードの後ろに段落を作る: Ctrl Enter",
			    "段落の中で改行: Shift Enter",
			  ],
			  [
			    "行頭で打つ記号",
			    "見出し 1: # Space",
			    "見出し 2: ## Space",
			    "見出し 3: ### Space",
			    "箇条書き: - Space",
			    "番号付き: 1. Space",
			    "引用: > Space",
			    "コード: \`\`\` Space",
			  ],
			  [
			    "履歴",
			    "元に戻す: Ctrl Z",
			    "やり直し: Ctrl Shift Z",
			  ],
			]
		`);
	});

	it("shows a Mac's keys on a Mac", () => {
		vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "Mac" });
		const [[, bold], [, , , , leaveCode]] = describeGroups("en");
		expect([bold, leaveCode]).toEqual([
			"Bold: ⌘ B",
			expect.stringMatching(/: ⌘ Enter$/),
		]);
	});
});
