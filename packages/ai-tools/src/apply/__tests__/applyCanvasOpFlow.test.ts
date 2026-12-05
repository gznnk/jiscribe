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
			/; a flow places "box", "para": each keeps the y the flow stacks it at, and a text or a figure its x too/,
		);
		expect(childOf(currentDoc(), "box")).toMatchObject({ x: 210, y: boxY });
		expect(childOf(currentDoc(), "para").x).toBe(34);
		expect(shifted.text).toBe('moved "flow-1" by (10, 0)');
	});
});

/**
 * {@link unlaidFlowDoc} laid out, with a rect at the root beside it and a group of two
 * rects in the flow after `last` (its id `figure`, a picture as a group of shapes).
 */
const flowToolsDoc = (): CanvasDoc => {
	const doc = unlaidFlowDoc();
	(doc.root[0] as unknown as { children: unknown[] }).children.push({
		id: "figure",
		type: "group",
		children: [
			{ id: "a", type: "rect", x: 50, y: 0, width: 20, height: 20 },
			{ id: "b", type: "rect", x: 80, y: 0, width: 20, height: 20 },
		],
	});
	doc.root.push({
		id: "outside",
		type: "rect",
		x: 600,
		y: 40,
		width: 50,
		height: 50,
	} as unknown as ObjectDoc);
	return docOps.layoutFlows(doc);
};

const flowChildIds = (doc: CanvasDoc, flowId = "flow-1"): string[] =>
	(
		doc.root.find(({ id }) => id === flowId) as unknown as {
			children: ObjectDoc[];
		}
	).children.map(({ id }) => id);

describe("the flow tools", () => {
	it("creates a flow, and objects straight into it, each index counting the entries before it", () => {
		const { apply, currentDoc } = createBridge({ version: 1, root: [] });

		const created = apply({
			kind: "addObjects",
			objects: [{ type: "flow", x: 0, y: 0, width: 400 }],
		});
		const filled = apply({
			kind: "addObjects",
			objects: [
				{ type: "text", text: "Second.", flow: { flowId: "flow-1" } },
				{ type: "rect", x: 900, y: 900, flow: { flowId: "flow-1", index: 0 } },
				{ type: "text", text: "Third.", flow: { flowId: "flow-1", index: 2 } },
			],
		});

		expect(created).toMatchObject({ ok: true, createdIds: ["flow-1"] });
		expect(filled).toEqual({
			ok: true,
			text: 'added 3 objects: text "text-1" (in flow "flow-1" at index 1), rect "rect-1" (in flow "flow-1" at index 0), text "text-2" (in flow "flow-1" at index 2)',
			createdIds: ["text-1", "rect-1", "text-2"],
		});
		expect(flowChildIds(currentDoc())).toEqual(["rect-1", "text-1", "text-2"]);
		expect(childOf(currentDoc(), "rect-1")).toMatchObject({ x: 24, y: 24 });
		expect(childOf(currentDoc(), "text-1")).toMatchObject({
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
					{ type: "rect", flow: { flowId: "flow-1", index: 1 } },
					{ type: "rect", flow: { flowId: "flow-1", index: 2 } },
				],
			});

			expect(placeInFlow).toHaveBeenCalledTimes(2);
			expect(appended.text).toBe(
				'added 4 objects: text "text-1" (in flow "flow-1" at index 0), rect "rect-1", text "text-2" (in flow "flow-1" at index 1), text "text-3" (in flow "flow-1" at index 2)',
			);
			expect(inserted.text).toBe(
				'added 2 objects: rect "rect-2" (in flow "flow-1" at index 1), rect "rect-3" (in flow "flow-1" at index 2)',
			);
			expect(flowChildIds(currentDoc())).toEqual([
				"text-1",
				"rect-2",
				"rect-3",
				"text-2",
				"text-3",
			]);
		});

		it("a new call where another flow comes between", () => {
			const { apply, currentDoc, placeInFlow } = createTwoFlowBridge();

			const result = apply({
				kind: "addObjects",
				objects: [
					{ type: "rect", flow: { flowId: "flow-1" } },
					{ type: "rect", flow: { flowId: "flow-2" } },
					{ type: "rect", flow: { flowId: "flow-1" } },
				],
			});

			expect(placeInFlow).toHaveBeenCalledTimes(3);
			expect(result.text).toBe(
				'added 3 objects: rect "rect-1" (in flow "flow-1" at index 0), rect "rect-2" (in flow "flow-2" at index 0), rect "rect-3" (in flow "flow-1" at index 1)',
			);
			expect(flowChildIds(currentDoc())).toEqual(["rect-1", "rect-3"]);
			expect(flowChildIds(currentDoc(), "flow-2")).toEqual(["rect-2"]);
		});

		it("a new call where an index comes after none, none after one, or an index does not follow on", () => {
			const { apply, currentDoc, placeInFlow } = createTwoFlowBridge();

			const result = apply({
				kind: "addObjects",
				objects: [
					{ type: "rect", flow: { flowId: "flow-1" } },
					{ type: "rect", flow: { flowId: "flow-1", index: 0 } },
					{ type: "rect", flow: { flowId: "flow-1" } },
					{ type: "rect", flow: { flowId: "flow-1", index: 1 } },
					{ type: "rect", flow: { flowId: "flow-1", index: 1 } },
				],
			});

			expect(placeInFlow).toHaveBeenCalledTimes(5);
			expect(flowChildIds(currentDoc())).toEqual([
				"rect-2",
				"rect-5",
				"rect-4",
				"rect-1",
				"rect-3",
			]);
			expect(result.text).toBe(
				'added 5 objects: rect "rect-1" (in flow "flow-1" at index 3), rect "rect-2" (in flow "flow-1" at index 0), rect "rect-3" (in flow "flow-1" at index 4), rect "rect-4" (in flow "flow-1" at index 2), rect "rect-5" (in flow "flow-1" at index 1)',
			);
		});

		it("names the entry of a run that is refused, not the run's first", () => {
			const { apply } = createTwoFlowBridge();

			expect(
				apply({
					kind: "addObjects",
					objects: [
						{ type: "rect", flow: { flowId: "flow-1" } },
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
		expect(childOf(currentDoc(), "figure-1")).toMatchObject({
			x: 24,
			width: 352,
			height: 240,
			children: [],
		});
		expect(childOf(currentDoc(), "figure-2")).toMatchObject({ height: 80 });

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
		expect(childOf(currentDoc(), "figure-2")).toMatchObject({ height: 120 });
	});

	it("refuses a flow entry with another home, a flow put into a flow, and an entry with no place", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());
		const before = currentDoc();

		expect(
			apply({
				kind: "addObjects",
				objects: [
					{ type: "rect", x: 0, y: 0 },
					{ type: "rect", flow: { flowId: "flow-1" } },
				],
				parentGroupId: "figure",
			}),
		).toEqual({
			ok: false,
			text: "entries[1].flow and parentGroupId ask for two different homes; give only one",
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

	it("adds into a flow's group, and points at the flow tools when named a flow as a group", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());

		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", x: 50, y: 30 }],
				parentGroupId: "figure",
			}),
		).toMatchObject({ ok: true });
		expect(
			(
				(currentDoc().root[0] as unknown as { children: ObjectDoc[] })
					.children[3] as unknown as { children: ObjectDoc[] }
			).children.map(({ id }) => id),
		).toEqual(["a", "b", "rect-1"]);

		expect(
			apply({
				kind: "addObjects",
				objects: [{ type: "rect", x: 0, y: 0 }],
				parentGroupId: "flow-1",
			}),
		).toEqual({
			ok: false,
			text: 'flow-1 is "flow", not a group; place_in_flow puts objects into a flow, and an add_objects entry\'s flow creates one there',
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
		expect(
			apply({ kind: "addToGroup", groupId: "flow-1", ids: ["outside"] }),
		).toEqual({
			ok: false,
			text: 'flow-1 is "flow", not a group; place_in_flow puts objects into a flow, and an add_objects entry\'s flow creates one there',
		});
		expect(apply({ kind: "getGroupMembers", groupId: "box" })).toEqual({
			ok: false,
			text: 'box is "rect", not a group',
		});
	});

	it("places, reorders and takes out, and says where", () => {
		const { apply, currentDoc } = createBridge(flowToolsDoc());

		const placed = apply({
			kind: "placeInFlow",
			flowId: "flow-1",
			ids: ["outside", "last"],
			index: 1,
		});
		expect(placed).toEqual({
			ok: true,
			text: 'placed "outside", "last" in flow "flow-1" from index 1 of its 5 children (0 is the top); the flow decides their y, so read get_flow_outline for where each one is',
		});
		expect(flowChildIds(currentDoc())).toEqual([
			"para",
			"outside",
			"last",
			"box",
			"figure",
		]);
		expect(childOf(currentDoc(), "outside").x).toBe(24);

		const boxBefore = { ...childOf(currentDoc(), "box") };
		const removed = apply({ kind: "removeFromFlow", ids: ["box"] });
		expect(removed).toEqual({
			ok: true,
			text: 'took "box" out of its flow onto the top level, where it stays; the flow closes up behind it',
		});
		expect(currentDoc().root.at(-1)).toEqual(boxBefore);
	});

	it("reads a flow's outline and who stacks a child", () => {
		const { apply } = createBridge(flowToolsDoc());

		const outline = apply({ kind: "getFlowOutline", flowId: "flow-1" });

		expect(outline.ok).toBe(true);
		expect(outline.text.split("\n")).toEqual([
			'flow "flow-1" stacks 4 object(s), top to bottom:',
			expect.stringMatching(
				/^0\. text "para" at \(24, 24\) 352 x \d+ px: "Short\."$/,
			),
			expect.stringMatching(/^1\. rect "box" at \(100, \d+\) 100 x 60 px: ""$/),
			expect.stringMatching(/^2\. rect "last" at /),
			expect.stringMatching(/^3\. group "figure" at \(50, \d+\) 50 x 20 px$/),
		]);
		expect(apply({ kind: "getParentGroup", id: "box" })).toEqual({
			ok: true,
			text: '"box" is in no group: flow "flow-1" stacks it as one of its own children (get_flow_outline lists them)',
		});
		expect(apply({ kind: "getParentGroup", id: "a" }).text).toBe(
			'"a" is held by group "figure"',
		);
		expect(apply({ kind: "getParentGroup", id: "outside" }).text).toBe(
			'"outside" sits at the top level of the canvas, in no group',
		);
	});

	it("points a refusal to reorder or group a flow's children at the flow tools", () => {
		const { apply } = createBridge(flowToolsDoc());
		const pointer =
			"; place_in_flow reorders a flow's own children and puts objects in, and remove_from_flow takes them out";

		expect(
			apply({ kind: "reorderObjects", ids: ["box"], placement: "front" }).text,
		).toMatch(new RegExp(`^box: sits directly in a flow.*${pointer}$`));
		expect(apply({ kind: "groupObjects", ids: ["box", "last"] }).text).toMatch(
			new RegExp(`${pointer}$`),
		);
		expect(apply({ kind: "dissolveGroups", ids: ["figure"] }).text).toMatch(
			new RegExp(`${pointer}$`),
		);
		expect(apply({ kind: "removeFromGroup", ids: ["box"] }).text).toBe(
			"box: is not inside a group, so there is nothing to take it out of; remove_from_flow takes a flow's own children out",
		);
		expect(apply({ kind: "removeFromGroup", ids: ["outside"] }).text).toBe(
			"outside: is not inside a group, so there is nothing to take it out of",
		);
	});

	it("undoes each flow write back to the laid-out document it started from", () => {
		const writes: AiDocOp[] = [
			{ kind: "addObjects", objects: [{ type: "flow", x: 0, y: 600 }] },
			{
				kind: "addObjects",
				objects: [{ type: "rect", flow: { flowId: "flow-1" } }],
			},
			{ kind: "placeInFlow", flowId: "flow-1", ids: ["outside"], index: 0 },
			{ kind: "placeInFlow", flowId: "flow-1", ids: ["figure"], index: 0 },
			{ kind: "removeFromFlow", ids: ["para", "box"] },
		];
		for (const write of writes) {
			const startDoc = flowToolsDoc();
			const { apply, currentDoc } = createBridge(startDoc);

			expect(apply(write).ok).toBe(true);
			expect(docOps.layoutFlows(currentDoc())).toBe(currentDoc());
			expect(apply({ kind: "undo" }).ok).toBe(true);
			expect(currentDoc()).toEqual(startDoc);
		}
	});
});
