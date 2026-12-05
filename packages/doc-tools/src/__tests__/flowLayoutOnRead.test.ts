import { readFile } from "node:fs/promises";

import type { CanvasDoc } from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { diagnoseDoc } from "../diagnoseDoc";
import type { TempCanvasWorkspace } from "../file/__tests__/tempCanvasWorkspace";
import { createTempCanvasWorkspace } from "../file/__tests__/tempCanvasWorkspace";
import { loadCanvasFile } from "../file/canvasStore";
import { validateDoc } from "../validateDoc";

/**
 * Two figures a flow stacks 200 px apart, each holding a rect, and a labelled
 * connector between the rects. As the file has them, both figures and both rects sit
 * at the flow's corner, one over the other.
 */
const flowFile = {
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			x: 0,
			y: 0,
			width: 400,
			gap: 200,
			children: [
				{
					id: "top-figure",
					type: "figure",
					x: 0,
					y: 0,
					width: 352,
					height: 40,
					children: [
						{ id: "top", type: "rect", x: 0, y: 0, width: 100, height: 40 },
					],
				},
				{
					id: "bottom-figure",
					type: "figure",
					x: 0,
					y: 0,
					width: 352,
					height: 40,
					children: [
						{ id: "bottom", type: "rect", x: 0, y: 0, width: 100, height: 40 },
					],
				},
			],
		},
		{
			id: "link",
			type: "connector",
			points: [],
			source: { owner: { id: "top" }, anchor: { kind: "center" } },
			target: { owner: { id: "bottom" }, anchor: { kind: "center" } },
			label: { text: "Sends" },
		},
	],
};

let workspace: TempCanvasWorkspace;

beforeEach(async () => {
	workspace = await createTempCanvasWorkspace();
});

afterEach(async () => {
	await workspace.remove();
});

const childrenOf = (doc: CanvasDoc) =>
	(doc.root[0] as unknown as { children: { y: number }[] }).children;

describe("a flow read from a file", () => {
	it("is laid out by loadCanvasFile, the file left as it was", async () => {
		const path = await workspace.writeDoc("flow.jis.json", flowFile);
		const text = await readFile(path, "utf8");

		const loaded = await loadCanvasFile(path);

		expect(childrenOf(loaded.doc).map(({ y }) => y)).toEqual([
			24,
			24 + 40 + 200,
		]);
		expect(loaded.text).toBe(text);
		expect(await readFile(path, "utf8")).toBe(text);
	});

	it("is laid out before diagnoseDoc judges its children", () => {
		// Wrapped at the width the file holds, every line after the first would
		// open on a closing mark; at the flow's inner width it is one line.
		const [flow] = flowFile.root;
		const doc = {
			...flowFile,
			root: [
				{
					...flow,
					children: [
						...(flow.children ?? []),
						{
							id: "narrow",
							type: "text",
							x: 0,
							y: 0,
							text: "あ。い。う。え。",
							textLayout: "block",
							width: 20,
						},
					],
				},
			],
		};
		const parsed = validateDoc(JSON.stringify(doc)).doc as CanvasDoc;

		expect(diagnoseDoc(parsed)).toEqual([]);
	});
});
