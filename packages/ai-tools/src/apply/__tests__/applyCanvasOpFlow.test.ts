import { defineObjectAiTool, type AiToolPlugin } from "@jiscribe/ai-tools-sdk";
import { createDocOps, type CanvasDoc, type ObjectDoc } from "@jiscribe/doc";
import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/doc/unstable";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { AiDocOp } from "../../canvasOps";
import { createCanvasToolSet } from "../../canvasToolSet";
import { applyCanvasOp } from "../applyCanvasOp";
import { createCanvasOpHistory } from "../canvasOpHistory";

const docOps = createDocOps();

/** A stand-in plugin tool writing a rect's height, the built-in rect playing a plugin's type */
const rectToolPlugin: AiToolPlugin = {
	id: "rect-tools",
	tools: [
		defineObjectAiTool({
			name: "rect_set_height",
			description: "Set the height of a rect.",
			objectType: "rect",
			inputSchema: { height: z.number() },
			apply: (objectDoc: ObjectDoc, { height }) => ({
				doc: { ...objectDoc, height } as ObjectDoc,
				text: `"${objectDoc.id}" is now ${height} tall`,
			}),
		}),
	],
};

const toolSet = createCanvasToolSet(
	{ creatableObjectTypes: ["rect"], connectableObjectTypes: [] },
	[rectToolPlugin],
);

beforeAll(() => {
	offerTextMeasurement(createEstimateTextMeasurement());
});

// Room inside the default padding (24): x from 24 to 376; content from y 24.
/** A flow holding a text, a rect and another rect, none of them where it stacks them. */
const unlaidFlowDoc = (): CanvasDoc => ({
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			x: 0,
			y: 0,
			width: 400,
			children: [
				{ id: "para", type: "text", x: 0, y: 0, text: "Short." },
				{ id: "box", type: "rect", x: 100, y: 0, width: 100, height: 60 },
				{ id: "last", type: "rect", x: 100, y: 0, width: 100, height: 60 },
			],
		},
	] as unknown as ObjectDoc[],
});

const createBridge = (initialDoc: CanvasDoc) => {
	let doc = initialDoc;
	const history = createCanvasOpHistory();
	return {
		currentDoc: () => doc,
		apply: (op: AiDocOp) =>
			applyCanvasOp(
				op,
				{
					getDoc: () => doc,
					replaceDoc: (nextDoc) => {
						doc = nextDoc;
					},
				},
				history,
				docOps,
				toolSet,
			),
	};
};

const childOf = (doc: CanvasDoc, id: string): Record<string, unknown> =>
	(
		doc.root[0] as unknown as { children: Record<string, unknown>[] }
	).children.find((child) => child.id === id) as Record<string, unknown>;

describe("applyCanvasOp on a document holding a flow", () => {
	it("lays the flows out after a write, and undo brings back what the write started from", () => {
		const laidOutDoc = docOps.layoutFlows(unlaidFlowDoc());
		const { apply, currentDoc } = createBridge(laidOutDoc);
		const lastY = childOf(laidOutDoc, "last").y as number;

		const result = apply({
			kind: "setTexts",
			entries: [
				{
					id: "para",
					text: "A paragraph long enough to wrap onto several lines at the width the flow gives it.",
				},
			],
		});

		expect(result.ok).toBe(true);
		expect(childOf(currentDoc(), "last").y as number).toBeGreaterThan(lastY);
		expect(docOps.layoutFlows(currentDoc())).toBe(currentDoc());

		expect(apply({ kind: "undo" }).ok).toBe(true);
		expect(currentDoc()).toEqual(laidOutDoc);
	});

	it("lays the flows out after a plugin tool's write too", () => {
		const { apply, currentDoc } = createBridge(
			docOps.layoutFlows(unlaidFlowDoc()),
		);
		const lastY = childOf(currentDoc(), "last").y as number;

		const result = apply({
			kind: "objectTool",
			tool: "rect_set_height",
			id: "box",
			args: { height: 160 },
		});

		expect(result.ok).toBe(true);
		expect(childOf(currentDoc(), "last").y).toBe(lastY + 100);
		expect(apply({ kind: "undo" }).ok).toBe(true);
	});

	it("says a move left the y of a flow's child, and a text's x, where the flow puts them", () => {
		const { apply, currentDoc } = createBridge(
			docOps.layoutFlows(unlaidFlowDoc()),
		);
		const boxY = childOf(currentDoc(), "box").y;

		const moved = apply({
			kind: "setPositions",
			entries: [
				{ id: "box", x: 200, y: 999 },
				{ id: "para", x: 300 },
			],
		});
		const shifted = apply({
			kind: "translateObjects",
			ids: ["flow-1"],
			deltaX: 10,
			deltaY: 0,
		});

		expect(moved.text).toMatch(
			/; a flow places "box", "para": each keeps the y the flow stacks it at, and a text its x too/,
		);
		expect(childOf(currentDoc(), "box")).toMatchObject({ x: 210, y: boxY });
		expect(childOf(currentDoc(), "para").x).toBe(34);
		expect(shifted.text).toBe('moved "flow-1" by (10, 0)');
	});
});
