import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { readPage } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	createPageState,
	paragraphOf,
	selectText,
	applyOrKeep,
} from "./support/pageStates";
import {
	createFileOfBlocks,
	createParagraph,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import { createTypedTextTransaction } from "../commands/insertText";
import { convertPageNodeToFile } from "../convertPageNodeToFile";
import { createPageNode } from "../createPageNode";

const meta = { name: "note" } as ObjectDoc["meta"];

describe("convertPageNodeToFile", () => {
	it("writes what it was made from, in the order a file is written in", () => {
		const file = {
			version: 1,
			meta,
			background: "#fef3c7",
			view: { padding: 40 },
			root: [
				{
					id: "page",
					type: "page",
					meta,
					headingNumbers: true,
					children: [
						{
							id: "a",
							type: "paragraph",
							meta,
							kind: "bullet",
							listLevel: 2,
							text: [{ text: "one\n" }, { text: "two", fontWeight: "bold" }],
						},
						createUnknownBlock("x", "chart"),
					],
				},
			],
		} as unknown as CanvasDoc;
		// Typed and taken back, so that the paragraph is written anew.
		const untouched = createPageNode(file);
		const [paragraph, chart] = untouched.children;
		const rewritten = untouched.type.create(untouched.attrs, [
			paragraph.type.create(paragraph.attrs, paragraph.content),
			chart,
		]);
		expect(JSON.stringify(convertPageNodeToFile(rewritten))).toBe(
			JSON.stringify(file),
		);
	});

	it("leaves out $schema and what is at its default", () => {
		const file = {
			...createFileOfBlocks([], { headingNumbers: false }),
			$schema: "https://example.com/",
		};
		expect(convertPageNodeToFile(createPageNode(file))).toEqual({
			version: 1,
			root: [{ id: "page", type: "page", children: [] }],
		});
	});

	it("hands back the very objects of what is not edited, in the file's own words", () => {
		const spelledOut = createParagraph("a", {
			kind: "body",
			listLevel: 0,
			text: "",
		});
		const file = createFileOfBlocks([
			spelledOut,
			createUnknownBlock("x", "chart"),
		]);
		const [first, second] = readPage(
			convertPageNodeToFile(createPageNode(file)),
		)!.children;
		expect(first).toBe(spelledOut);
		expect(second).toBe(readPage(file)!.children[1]);
	});

	it("shares every paragraph but the one typed in with the document before", () => {
		const state = createPageState([
			paragraphOf("body", "a", "one"),
			paragraphOf("body", "b", "two"),
			paragraphOf("body", "c", "three"),
		]);
		const typeInB = (before: typeof state) => {
			const selected = selectText(before, ["b", 1]);
			return applyOrKeep(selected, createTypedTextTransaction(selected, "x"));
		};
		const once = typeInB(state);
		const onceBlocks = readPage(convertPageNodeToFile(once.doc))!.children;
		const twiceBlocks = readPage(
			convertPageNodeToFile(typeInB(once).doc),
		)!.children;
		expect(twiceBlocks[0]).toBe(onceBlocks[0]);
		expect(twiceBlocks[2]).toBe(onceBlocks[2]);
		expect(twiceBlocks[1]).toEqual({
			id: "b",
			type: "paragraph",
			text: "txxwo",
		});
		expect(onceBlocks[1]).toEqual({ id: "b", type: "paragraph", text: "txwo" });
	});
});
