import { defineObjectAiTool, type AiToolPlugin } from "@jiscribe/ai-tools-sdk";
import { createDocOps, type CanvasDoc, type ObjectDoc } from "@jiscribe/doc";
import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/doc/unstable";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { AiDocOp } from "../../canvasOps";
import { createCanvasToolSet } from "../../canvasToolSet";
import { applyCanvasOp } from "../applyCanvasOp";
import { createCanvasOpHistory } from "../canvasOpHistory";

const docOps = createDocOps();

/** A stand-in plugin tool writing a text's text, the built-in text playing a plugin's type */
const textToolPlugin: AiToolPlugin = {
	id: "text-tools",
	tools: [
		defineObjectAiTool({
			name: "text_set_text",
			description: "Set the text of a text.",
			objectType: "text",
			inputSchema: { text: z.string() },
			apply: (objectDoc: ObjectDoc, { text }) => ({
				doc: { ...objectDoc, text } as ObjectDoc,
				text: `"${objectDoc.id}" now reads ${text}`,
			}),
		}),
	],
};

const toolSet = createCanvasToolSet(
	{ creatableObjectTypes: ["rect", "text"], connectableObjectTypes: [] },
	[textToolPlugin],
);

beforeAll(() => {
	offerTextMeasurement(createEstimateTextMeasurement());
});

const LONG_TEXT =
	"A paragraph long enough to wrap onto several lines at the width the flow gives it.";

// Room inside the default padding (24): x from 24 to 376; content from y 24.
/**
 * A flow holding a text, a figure 100 high (a rect and a group of two rects) and a
 * text, none of them where it stacks them.
 */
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
				{
					id: "fig",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: 100,
					children: [
						{ id: "box", type: "rect", x: 100, y: 0, width: 100, height: 60 },
						{
							id: "pair",
							type: "group",
							children: [
								{ id: "a", type: "rect", x: 220, y: 0, width: 20, height: 20 },
								{ id: "b", type: "rect", x: 250, y: 0, width: 20, height: 20 },
							],
						},
					],
				},
				{ id: "last", type: "text", x: 0, y: 0, text: "Last." },
			],
		},
	] as unknown as ObjectDoc[],
});

const createBridge = (initialDoc: CanvasDoc, bridgeDocOps = docOps) => {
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
				bridgeDocOps,
				toolSet,
			),
	};
};

/** An object of `doc` at any depth, by id. */
const findIn = (doc: CanvasDoc, id: string): Record<string, unknown> => {
	const visit = (objects: readonly unknown[]): unknown => {
		for (const object of objects as Record<string, unknown>[]) {
			if (object.id === id) {
				return object;
			}
			const found = Array.isArray(object.children)
				? visit(object.children)
				: undefined;
			if (found !== undefined) {
				return found;
			}
		}
		return undefined;
	};
	return visit(doc.root) as Record<string, unknown>;
};

/** The ids an object holding children holds directly, in order. */
const childIdsOf = (doc: CanvasDoc, id: string): string[] =>
	(findIn(doc, id).children as ObjectDoc[]).map((child) => child.id);

const flowChildIds = (doc: CanvasDoc, flowId = "flow-1"): string[] =>
	childIdsOf(doc, flowId);

describe("applyCanvasOp on a document holding a flow", () => {
	it("lays the flows out after a write, a figure taking what it holds along, and undo brings back what the write started from", () => {
		const laidOutDoc = docOps.layoutFlows(unlaidFlowDoc());
		const { apply, currentDoc } = createBridge(laidOutDoc);
		const figY = findIn(laidOutDoc, "fig").y as number;
		const boxY = findIn(laidOutDoc, "box").y as number;

		const result = apply({
			kind: "setTexts",
			entries: [{ id: "para", text: LONG_TEXT }],
		});

		expect(result.ok).toBe(true);
		const shift = (findIn(currentDoc(), "fig").y as number) - figY;
		expect(shift).toBeGreaterThan(0);
		expect(findIn(currentDoc(), "box").y).toBe(boxY + shift);
		expect(docOps.layoutFlows(currentDoc())).toBe(currentDoc());

		expect(apply({ kind: "undo" }).ok).toBe(true);
		expect(currentDoc()).toEqual(laidOutDoc);
	});

	it("lays the flows out after a plugin tool's write too", () => {
		const { apply, currentDoc } = createBridge(
			docOps.layoutFlows(unlaidFlowDoc()),
		);
		const figY = findIn(currentDoc(), "fig").y as number;

		const result = apply({
			kind: "objectTool",
			tool: "text_set_text",
			id: "para",
			args: { text: LONG_TEXT },
		});

		expect(result.ok).toBe(true);
		expect(findIn(currentDoc(), "fig").y as number).toBeGreaterThan(figY);
		expect(apply({ kind: "undo" }).ok).toBe(true);
	});

	it("says a move left a flow's text and figure where the flow puts them", () => {
		const { apply, currentDoc } = createBridge(
			docOps.layoutFlows(unlaidFlowDoc()),
		);
		const fig = { ...findIn(currentDoc(), "fig") };

		const moved = apply({
			kind: "setPositions",
			entries: [
				{ id: "fig", x: 200, y: 999 },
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
			/; a flow places "fig", "para": each keeps the place the flow stacks it at, so read the bounds for where each one is$/,
		);
		expect(findIn(currentDoc(), "fig")).toMatchObject({
			x: (fig.x as number) + 10,
			y: fig.y,
		});
		expect(findIn(currentDoc(), "para").x).toBe(34);
		expect(shifted.text).toBe('moved "flow-1" by (10, 0)');
	});
});

/** {@link unlaidFlowDoc} laid out, with a rect and a text at the root beside it. */
const flowToolsDoc = (): CanvasDoc => {
	const doc = unlaidFlowDoc();
	doc.root.push(
		{
			id: "outside",
			type: "rect",
			x: 600,
			y: 40,
			width: 50,
			height: 50,
		} as unknown as ObjectDoc,
		{
			id: "note",
			type: "text",
			x: 600,
			y: 200,
			text: "A note.",
		} as unknown as ObjectDoc,
	);
	return docOps.layoutFlows(doc);
};

describe("the flow tools", () => {
	it("creates a flow, and texts and figures straight into it, each index counting the entries before it", () => {
		const { apply, currentDoc } = createBridge({ version: 1, root: [] });

		const created = apply({
			kind: "addObjects",
			objects: [{ type: "flow", x: 0, y: 0, width: 400 }],
		});
		const filled = apply({
			kind: "addObjects",
			objects: [
				{ type: "text", text: "Second.", flow: { flowId: "flow-1" } },
				{
					type: "figure",
					x: 900,
					y: 900,
					flow: { flowId: "flow-1", index: 0 },
				},
				{ type: "text", text: "Third.", flow: { flowId: "flow-1", index: 2 } },
			],
		});

		expect(created).toMatchObject({ ok: true, createdIds: ["flow-1"] });
		expect(filled).toEqual({
			ok: true,
			text: 'added 3 objects: text "text-1" (in flow "flow-1" at index 1), figure "figure-1" (in flow "flow-1" at index 0), text "text-2" (in flow "flow-1" at index 2)',
			createdIds: ["text-1", "figure-1", "text-2"],
		});
		expect(flowChildIds(currentDoc())).toEqual([
			"figure-1",
			"text-1",
			"text-2",
		]);
		expect(findIn(currentDoc(), "figure-1")).toMatchObject({
			x: 24,
			y: 24,
			width: 352,
		});
		expect(findIn(currentDoc(), "text-1")).toMatchObject({
			x: 24,
			textLayout: "block",
			width: 352,
		});
	});

	describe("puts the entries going into a flow back to back in with one placeInFlow", () => {
		/** Two empty flows, "flow-1" and "flow-2", and docOps counting its placeInFlow calls */
		const createTwoFlowBridge = () => {
			const placeInFlow = vi.fn(docOps.placeInFlow);
			const bridge = createBridge(
				{ version: 1, root: [] },
				{
					...docOps,
					placeInFlow,
				},
			);
			bridge.apply({
				kind: "addObjects",
				objects: [
					{ type: "flow", x: 0, y: 0, width: 400 },
					{ type: "flow", x: 600, y: 0, width: 400 },
				],
			});
			return { ...bridge, placeInFlow };
		};

		it("one call for entries giving no index, or following on index by index", () => {
			const { apply, currentDoc, placeInFlow } = createTwoFlowBridge();

			const appended = apply({
				kind: "addObjects",
				objects: [
					{ type: "text", text: "One.", flow: { flowId: "flow-1" } },
					{ type: "rect", x: 0, y: 0 },
					{ type: "text", text: "Two.", flow: { flowId: "flow-1" } },
					{ type: "text", text: "Three.", flow: { flowId: "flow-1" } },
				],
			});
			const inserted = apply({
				kind: "addObjects",
				objects: [
					{ type: "figure", flow: { flowId: "flow-1", index: 1 } },
					{ type: "figure", flow: { flowId: "flow-1", index: 2 } },
				],
			});

			expect(placeInFlow).toHaveBeenCalledTimes(2);
			expect(appended.text).toBe(
				'added 4 objects: text "text-1" (in flow "flow-1" at index 0), rect "rect-1", text "text-2" (in flow "flow-1" at index 1), text "text-3" (in flow "flow-1" at index 2)',
			);
			expect(inserted.text).toBe(
				'added 2 objects: figure "figure-1" (in flow "flow-1" at index 1), figure "figure-2" (in flow "flow-1" at index 2)',
			);
			expect(flowChildIds(currentDoc())).toEqual([
				"text-1",
				"figure-1",
				"figure-2",
				"text-2",
				"text-3",
			]);
		});

		it("a new call where another flow comes between", () => {
			const { apply, currentDoc, placeInFlow } = createTwoFlowBridge();

			const result = apply({
				kind: "addObjects",
				objects: [
					{ type: "figure", flow: { flowId: "flow-1" } },
					{ type: "figure", flow: { flowId: "flow-2" } },
					{ type: "figure", flow: { flowId: "flow-1" } },
				],
			});

			expect(placeInFlow).toHaveBeenCalledTimes(3);
			expect(result.text).toBe(
				'added 3 objects: figure "figure-1" (in flow "flow-1" at index 0), figure "figure-2" (in flow "flow-2" at index 0), figure "figure-3" (in flow "flow-1" at index 1)',
			);
			expect(flowChildIds(currentDoc())).toEqual(["figure-1", "figure-3"]);
			expect(flowChildIds(currentDoc(), "flow-2")).toEqual(["figure-2"]);
		});

		it("a new call where an index comes after none, none after one, or an index does not follow on", () => {
			const { apply, currentDoc, placeInFlow } = createTwoFlowBridge();

			const result = apply({
				kind: "addObjects",
				objects: [
					{ type: "figure", flow: { flowId: "flow-1" } },
					{ type: "figure", flow: { flowId: "flow-1", index: 0 } },
					{ type: "figure", flow: { flowId: "flow-1" } },
					{ type: "figure", flow: { flowId: "flow-1", index: 1 } },
					{ type: "figure", flow: { flowId: "flow-1", index: 1 } },
				],
			});

			expect(placeInFlow).toHaveBeenCalledTimes(5);
			expect(flowChildIds(currentDoc())).toEqual([
				"figure-2",
				"figure-5",
				"figure-4",
				"figure-1",
				"figure-3",
			]);
			expect(result.text).toBe(
				'added 5 objects: figure "figure-1" (in flow "flow-1" at index 3), figure "figure-2" (in flow "flow-1" at index 0), figure "figure-3" (in flow "flow-1" at index 4), figure "figure-4" (in flow "flow-1" at index 2), figure "figure-5" (in flow "flow-1" at index 1)',
			);
		});

		it("names the entry of a run that is refused, not the run's first", () => {
			const { apply } = createTwoFlowBridge();

			expect(
				apply({
					kind: "addObjects",
					objects: [
						{ type: "figure", flow: { flowId: "flow-1" } },
						{ type: "flow", width: 300, flow: { flowId: "flow-1" } },
					],
				}),
			).toEqual({
				ok: false,
				text: "entries[1] (flow): flow-3: is a flow, which sits at the root and cannot be stacked in a flow — the document was left unchanged",
			});
		});
	});

	it("creates a figure only with its flow, at a height it is given and never a width", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());
		const before = currentDoc();

		expect(
			apply({ kind: "addObjects", objects: [{ type: "figure", x: 0, y: 0 }] }),
		).toEqual({
			ok: false,
			text: "entries[0] (figure): a figure sits in a flow alone, so it is created only with flow given — the document was left unchanged",
		});
		expect(
			apply({
				kind: "addObjects",
				objects: [
					{ type: "figure", width: 200, flow: { flowId: "flow-1", index: 1 } },
				],
			}),
		).toMatchObject({
			ok: false,
			text: expect.stringMatching(
				/^entries\[0\] \(figure\): object type "figure" takes no width/,
			) as unknown,
		});
		expect(currentDoc()).toBe(before);

		const created = apply({
			kind: "addObjects",
			objects: [
				{ type: "figure", flow: { flowId: "flow-1", index: 1 } },
				{ type: "figure", height: 80, flow: { flowId: "flow-1", index: 2 } },
			],
		});
		expect(created).toMatchObject({
			ok: true,
			createdIds: ["figure-1", "figure-2"],
		});
		expect(flowChildIds(currentDoc()).slice(0, 3)).toEqual([
			"para",
			"figure-1",
			"figure-2",
		]);
		expect(findIn(currentDoc(), "figure-1")).toMatchObject({
			x: 24,
			width: 352,
			height: 240,
			children: [],
		});
		expect(findIn(currentDoc(), "figure-2")).toMatchObject({ height: 80 });

		const resized = apply({
			kind: "resizeObjects",
			entries: [{ id: "figure-2", width: 100 }],
		});
		expect(resized).toMatchObject({ ok: false });
		expect(
			apply({
				kind: "resizeObjects",
				entries: [{ id: "figure-2", height: 120 }],
			}),
		).toMatchObject({ ok: true });
		expect(findIn(currentDoc(), "figure-2")).toMatchObject({ height: 120 });
	});

	it("refuses a flow entry with another home, a shape or a flow put into a flow, and an entry with no place", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());
		const before = currentDoc();

		expect(
			apply({
				kind: "addObjects",
				objects: [
					{ type: "rect", x: 0, y: 0 },
					{ type: "text", text: "T.", flow: { flowId: "flow-1" } },
				],
				parentGroupId: "pair",
			}),
		).toEqual({
			ok: false,
			text: "entries[1].flow and parentGroupId ask for two different homes; give only one",
		});
		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", flow: { flowId: "flow-1" } }],
			}),
		).toEqual({
			ok: false,
			text: "entries[0] (rect): rect-1: is neither a text nor a figure, and a flow holds nothing else directly: put it in a figure (place_in_figure, or an add_objects entry's figureId) — the document was left unchanged",
		});
		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "flow", width: 300, flow: { flowId: "flow-1" } }],
			}),
		).toEqual({
			ok: false,
			text: "entries[0] (flow): flow-2: is a flow, which sits at the root and cannot be stacked in a flow — the document was left unchanged",
		});
		expect(
			apply({ kind: "addObjects", objects: [{ type: "rect", x: 0 }] }),
		).toEqual({
			ok: false,
			text: "entries[0] (rect): x and y are required unless flow is given — the document was left unchanged",
		});
		expect(currentDoc()).toBe(before);
	});

	it("adds into a group inside a figure, and points at the flow and figure tools when named one as a group", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());

		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", x: 250, y: 60 }],
				parentGroupId: "pair",
			}),
		).toMatchObject({ ok: true });
		expect(childIdsOf(currentDoc(), "pair")).toEqual(["a", "b", "rect-1"]);

		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", x: 0, y: 0 }],
				parentGroupId: "flow-1",
			}),
		).toEqual({
			ok: false,
			text: 'flow-1 is "flow", not a group; place_in_flow puts texts and figures into a flow, and an add_objects entry\'s flow creates one there',
		});
		// Named before an entry's own failure, which would say nothing of the flow
		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", x: 0 }],
				parentGroupId: "flow-1",
			}).text,
		).toMatch(/^flow-1 is "flow", not a group; place_in_flow/);
		expect(apply({ kind: "getGroupMembers", groupId: "flow-1" })).toEqual({
			ok: false,
			text: 'flow-1 is "flow", not a group; get_flow_outline lists what a flow holds',
		});
		expect(apply({ kind: "findObjects", inGroup: "flow-1" })).toEqual({
			ok: false,
			text: 'flow-1 is "flow", not a group; get_flow_outline lists what a flow holds',
		});
		expect(apply({ kind: "getGroupMembers", groupId: "fig" })).toEqual({
			ok: false,
			text: 'fig is "figure", not a group; get_flow_outline lists what each figure of a flow holds',
		});
		expect(
			apply({ kind: "addToGroup", groupId: "fig", ids: ["outside"] }),
		).toEqual({
			ok: false,
			text: 'fig is "figure", not a group; place_in_figure puts objects into a figure, and an add_objects entry\'s figureId creates one there',
		});
		expect(apply({ kind: "getGroupMembers", groupId: "box" })).toEqual({
			ok: false,
			text: 'box is "rect", not a group',
		});
	});

	it("creates objects straight into a figure at the place given, grouped there when asked", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());
		const fig = findIn(currentDoc(), "fig");

		const added = apply({
			kind: "addObjects",
			objects: [
				{ type: "rect", x: 30, y: (fig.y as number) + 10, figureId: "fig" },
				{ type: "rect", x: 300, y: (fig.y as number) + 10, figureId: "fig" },
			],
			groupNewObjects: true,
		});

		expect(added).toEqual({
			ok: true,
			text: 'added 2 objects as group "group-1": rect "rect-1" (in figure "fig"), rect "rect-2" (in figure "fig")',
			createdIds: ["rect-1", "rect-2", "group-1"],
		});
		expect(childIdsOf(currentDoc(), "fig")).toEqual(["box", "pair", "group-1"]);
		expect(findIn(currentDoc(), "rect-1")).toMatchObject({
			x: 30,
			y: (fig.y as number) + 10,
		});
		expect(docOps.layoutFlows(currentDoc())).toBe(currentDoc());
	});

	it("refuses a figureId with another home, of something that is no figure, or for what a figure cannot hold", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());
		const before = currentDoc();

		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", x: 0, y: 0, figureId: "fig" }],
				parentGroupId: "pair",
			}),
		).toEqual({
			ok: false,
			text: "entries[0].figureId and parentGroupId ask for two different homes; to add into a group inside a figure, give parentGroupId alone",
		});
		expect(
			apply({
				kind: "addObjects",
				objects: [
					{ type: "rect", x: 0, y: 0, figureId: "fig" },
					{ type: "rect", x: 0, y: 0 },
				],
				groupNewObjects: true,
			}),
		).toEqual({
			ok: false,
			text: "groupNewObjects puts everything this call adds in one group, so every entry names the same figureId or none does",
		});
		expect(
			apply({
				kind: "addObjects",
				objects: [
					{
						type: "text",
						text: "T.",
						flow: { flowId: "flow-1" },
						figureId: "fig",
					},
				],
			}),
		).toEqual({
			ok: false,
			text: "entries[0] (text): flow and figureId ask for two different homes; give only one — the document was left unchanged",
		});
		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", x: 0, y: 0, figureId: "pair" }],
			}),
		).toEqual({
			ok: false,
			text: 'entries[0] (rect): pair is "group", not a figure — the document was left unchanged',
		});
		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "flow", x: 0, y: 0, figureId: "fig" }],
			}),
		).toEqual({
			ok: false,
			text: "entries[0] (flow): flow-2: is a flow, which sits at the top level and cannot go into a figure — the document was left unchanged",
		});
		expect(currentDoc()).toBe(before);
	});

	it("places, reorders and takes out, and says where", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());

		const placed = apply({
			kind: "placeInFlow",
			flowId: "flow-1",
			ids: ["note", "last"],
			index: 1,
		});
		expect(placed).toEqual({
			ok: true,
			text: 'placed "note", "last" in flow "flow-1" from index 1 of its 4 children (0 is the top); the flow decides their y, so read get_flow_outline for where each one is',
		});
		expect(flowChildIds(currentDoc())).toEqual(["para", "note", "last", "fig"]);
		expect(findIn(currentDoc(), "note").x).toBe(24);
		expect(
			apply({ kind: "placeInFlow", flowId: "flow-1", ids: ["outside"] }),
		).toEqual({
			ok: false,
			text: "outside: is neither a text nor a figure, and a flow holds nothing else directly: put it in a figure (place_in_figure, or an add_objects entry's figureId)",
		});

		const paraBefore = { ...findIn(currentDoc(), "para") };
		const removed = apply({ kind: "removeFromFlow", ids: ["para"] });
		expect(removed).toEqual({
			ok: true,
			text: 'took "para" out of its flow onto the top level, where it stays; the flow closes up behind it',
		});
		expect(currentDoc().root.at(-1)).toEqual(paraBefore);
	});

	it("puts objects into a figure and takes them out, each where it was, and says so", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());
		const outside = { ...findIn(currentDoc(), "outside") };

		expect(
			apply({ kind: "placeInFigure", figureId: "fig", ids: ["outside"] }),
		).toEqual({
			ok: true,
			text: 'placed "outside" in figure "fig", drawn on top of what it held, each where it was on the canvas; the flow now moves them with the figure',
		});
		expect(childIdsOf(currentDoc(), "fig")).toEqual(["box", "pair", "outside"]);
		expect(findIn(currentDoc(), "outside")).toEqual(outside);

		expect(
			apply({ kind: "removeFromFigure", ids: ["box", "outside"] }),
		).toEqual({
			ok: true,
			text: 'took "box", "outside" out of their figures onto the top level, each staying where it was',
		});
		expect(
			currentDoc()
				.root.map(({ id }) => id)
				.slice(-2),
		).toEqual(["box", "outside"]);
		expect(apply({ kind: "removeFromFigure", ids: ["a"] })).toEqual({
			ok: false,
			text: "a: sits in a group inside a figure: remove_from_group takes it out of the group, leaving it in the figure",
		});
		expect(
			apply({ kind: "placeInFigure", figureId: "fig", ids: ["para"] }),
		).toEqual({
			ok: false,
			text: "para: sits directly in a flow: take it out with remove_from_flow first",
		});
	});

	it("reads a flow's outline, a figure with what it holds, and who holds an object", () => {
		const { apply } = createBridge(flowToolsDoc());

		const outline = apply({ kind: "getFlowOutline", flowId: "flow-1" });

		expect(outline.ok).toBe(true);
		expect(outline.text.split("\n")).toEqual([
			'flow "flow-1" stacks 3 object(s), top to bottom:',
			expect.stringMatching(
				/^0\. text "para" at \(24, 24\) 352 x \d+ px: "Short\."$/,
			),
			expect.stringMatching(
				/^1\. figure "fig" at \(24, \d+\) 352 x 100 px, holding "box", "pair" \(back to front\)$/,
			),
			expect.stringMatching(
				/^2\. text "last" at \(24, \d+\) 352 x \d+ px: "Last\."$/,
			),
		]);
		expect(apply({ kind: "getParentGroup", id: "para" })).toEqual({
			ok: true,
			text: '"para" is in no group: flow "flow-1" stacks it as one of its own children (get_flow_outline lists them)',
		});
		expect(apply({ kind: "getParentGroup", id: "box" }).text).toBe(
			'"box" is in no group: figure "fig" holds it directly',
		);
		expect(apply({ kind: "getParentGroup", id: "a" }).text).toBe(
			'"a" is held by group "pair", inside figure "fig"',
		);
		expect(apply({ kind: "getParentGroup", id: "outside" }).text).toBe(
			'"outside" sits at the top level of the canvas, in no group',
		);
	});

	it("points a refusal to reorder or group a flow's children at the flow tools, and one to ungroup a figure's at the figure tools", () => {
		const { apply } = createBridge(flowToolsDoc());
		const pointer =
			"; place_in_flow reorders a flow's own children and puts texts in, and remove_from_flow takes texts out";

		expect(
			apply({ kind: "reorderObjects", ids: ["para"], placement: "front" }).text,
		).toMatch(new RegExp(`^para: sits directly in a flow.*${pointer}$`));
		expect(apply({ kind: "groupObjects", ids: ["para", "last"] }).text).toMatch(
			new RegExp(`${pointer}$`),
		);
		expect(apply({ kind: "removeFromGroup", ids: ["para"] }).text).toBe(
			"para: is not inside a group, so there is nothing to take it out of; remove_from_flow takes a flow's own texts out",
		);
		expect(apply({ kind: "removeFromGroup", ids: ["box"] }).text).toBe(
			"box: is not inside a group, so there is nothing to take it out of; remove_from_figure takes what a figure holds directly out of it",
		);
		expect(apply({ kind: "removeFromGroup", ids: ["outside"] }).text).toBe(
			"outside: is not inside a group, so there is nothing to take it out of",
		);
	});

	it("undoes each flow and figure write back to the laid-out document it started from", () => {
		const writes: AiDocOp[] = [
			{ kind: "addObjects", objects: [{ type: "flow", x: 0, y: 600 }] },
			{
				kind: "addObjects",
				objects: [{ type: "figure", flow: { flowId: "flow-1" } }],
			},
			{
				kind: "addObjects",
				objects: [{ type: "rect", x: 30, y: 100, figureId: "fig" }],
			},
			{ kind: "placeInFlow", flowId: "flow-1", ids: ["note"], index: 0 },
			{ kind: "placeInFlow", flowId: "flow-1", ids: ["fig"], index: 0 },
			{ kind: "removeFromFlow", ids: ["para", "last"] },
			{ kind: "placeInFigure", figureId: "fig", ids: ["outside"] },
			{ kind: "removeFromFigure", ids: ["box"] },
		];
		for (const write of writes) {
			const startDoc = flowToolsDoc();
			const { apply, currentDoc } = createBridge(startDoc);

			expect(apply(write).ok, write.kind).toBe(true);
			expect(docOps.layoutFlows(currentDoc())).toBe(currentDoc());
			expect(apply({ kind: "undo" }).ok).toBe(true);
			expect(currentDoc()).toEqual(startDoc);
		}
	});
});
