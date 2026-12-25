import type { ObjectDoc } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";
import { describe, expect, it } from "vitest";

import {
	createParagraph,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import { convertBlockToNode } from "../pageNodeConversion";
import { pageSchema } from "../pageSchema";

/** The inline nodes of a block, each with the marks on it by name. */
const inlineOf = (block: Node) =>
	block.children.map((inline) => ({
		node: inline.isText ? inline.text : inline.type.name,
		marks: Object.fromEntries(
			inline.marks.map((mark) => [mark.type.name, mark.attrs.value]),
		),
	}));

describe("convertBlockToNode: a paragraph", () => {
	it("holds what the document says of it", () => {
		const meta = { name: "step" } as ObjectDoc["meta"];
		const { type, attrs } = convertBlockToNode({
			...createParagraph("p1", { kind: "numbered", listLevel: 2 }),
			meta,
		});
		expect(type).toBe(pageSchema.nodes.paragraph);
		expect(attrs).toEqual({
			id: "p1",
			kind: "numbered",
			listLevel: 2,
			meta,
		});
	});

	it("is the same with a field left out as with its default spelled out", () => {
		const leftOut = convertBlockToNode(createParagraph("p1"));
		const spelledOut = convertBlockToNode(
			createParagraph("p1", { kind: "body", listLevel: 0, text: "" }),
		);
		expect(leftOut.eq(spelledOut)).toBe(true);
		expect(leftOut.attrs.kind).toBe("body");
	});

	it("gives a run one mark for each field it sets", () => {
		const paragraph = convertBlockToNode(
			createParagraph("p1", {
				text: [
					{ text: "plain " },
					{
						text: "all",
						fontColor: "#ff0000",
						fontWeight: "bold",
						fontStyle: "italic",
						textDecoration: "line-through",
						code: true,
						highlight: "#ffff00",
						link: "https://example.com/",
					},
				],
			}),
		);
		expect(inlineOf(paragraph)).toEqual([
			{ node: "plain ", marks: {} },
			{
				node: "all",
				marks: {
					fontColor: "#ff0000",
					fontWeight: "bold",
					fontStyle: "italic",
					textDecoration: "line-through",
					code: true,
					highlight: "#ffff00",
					link: "https://example.com/",
				},
			},
		]);
	});

	it("breaks its lines where the text does, inside the run the break is in", () => {
		const paragraph = convertBlockToNode(
			createParagraph("p1", {
				text: [{ text: "one" }, { text: "\ntwo\n", fontWeight: "bold" }],
			}),
		);
		expect(inlineOf(paragraph)).toEqual([
			{ node: "one", marks: {} },
			{ node: "hardBreak", marks: { fontWeight: "bold" } },
			{ node: "two", marks: { fontWeight: "bold" } },
			{ node: "hardBreak", marks: { fontWeight: "bold" } },
		]);
	});

	it("leaves out a run of no text", () => {
		const paragraph = convertBlockToNode(
			createParagraph("p1", { text: [{ text: "" }, { text: "word" }] }),
		);
		expect(inlineOf(paragraph)).toEqual([{ node: "word", marks: {} }]);
	});
});

describe("convertBlockToNode: the other blocks", () => {
	it("holds a block of code as its characters, whatever its runs set", () => {
		const code = convertBlockToNode(
			createParagraph("c1", {
				kind: "code",
				text: [{ text: "a\n" }, { text: "b", fontWeight: "bold" }],
			}),
		);
		expect(code.type).toBe(pageSchema.nodes.codeBlock);
		expect(code.attrs).toEqual({ id: "c1", meta: null });
		expect(inlineOf(code)).toEqual([{ node: "a\nb", marks: {} }]);
	});

	it("holds an empty block of code", () => {
		const code = convertBlockToNode(createParagraph("c1", { kind: "code" }));
		expect(code.childCount).toBe(0);
	});

	it("keeps an object that is no paragraph whole", () => {
		const chart = createUnknownBlock("x1", "futureChart");
		const node = convertBlockToNode(chart);
		expect(node.type).toBe(pageSchema.nodes.unknownBlock);
		expect(node.attrs.object).toBe(chart);
	});
});
