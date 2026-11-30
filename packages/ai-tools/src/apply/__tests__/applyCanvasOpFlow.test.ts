import {
	builtinObjectDocDefinitions,
	createDocOps,
	settleFlows,
	type CanvasDoc,
	type ObjectDocDefinition,
} from "@jiscribe/doc";
import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/doc/unstable";
import { beforeAll, describe, expect, it } from "vitest";

import type { AiDocOp } from "../../canvasOps";
import { createCanvasToolSet } from "../../canvasToolSet";
import { applyCanvasOp } from "../applyCanvasOp";
import { createCanvasOpHistory } from "../canvasOpHistory";
import type { AiDocBridge } from "../docBridge";

const docOps = createDocOps();
const toolSet = createCanvasToolSet(null, []);

// A flow lays its texts out at its inner width, which measures them
beforeAll(() => {
	offerTextMeasurement(createEstimateTextMeasurement());
});

type Json = Record<string, unknown>;

/** A document holding one empty flow, "spec", at (80, 80) and 720 wide */
const flowDoc = (children: Json[] = [], extraRoot: Json[] = []): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "spec",
				type: "flow",
				x: 80,
				y: 80,
				width: 720,
				height: 88,
				padding: 24,
				gap: 16,
				children,
			},
			...extraRoot,
		],
	}) as unknown as CanvasDoc;

const rect = (id: string, x = 0, y = 0): Json => ({
	id,
	type: "rect",
	x,
	y,
	width: 100,
	height: 50,
});

const builtinDefinitions: ReadonlyMap<string, ObjectDocDefinition> = new Map(
	Object.entries(builtinObjectDocDefinitions),
);

/** Drives applyCanvasOp on `initialDoc`, settled first as a host reading it from a file would */
const createHarness = (initialDoc: CanvasDoc) => {
	settleFlows(initialDoc, builtinDefinitions);
	let doc = initialDoc;
	const bridge: AiDocBridge = {
		getDoc: () => doc,
		replaceDoc: (nextDoc) => {
			doc = nextDoc;
		},
	};
	const history = createCanvasOpHistory();
	return {
		currentDoc: () => doc,
		apply: (op: AiDocOp) => applyCanvasOp(op, bridge, history, docOps, toolSet),
	};
};

const flowOf = (doc: CanvasDoc): Json & { children: Json[] } =>
	(doc.root as unknown as Json[]).find(
		(object) => object.id === "spec",
	) as Json & {
		children: Json[];
	};

const childIdsOf = (doc: CanvasDoc): unknown[] =>
	flowOf(doc).children.map((child) => child.id);

describe("add_objects with flow", () => {
	it("stacks the entries in the flow, without x / y, and names the flow's new height", () => {
		const { apply, currentDoc } = createHarness(flowDoc());

		const result = apply({
			kind: "addObjects",
			objects: [
				{ type: "text", text: "Intro", flow: { id: "spec" } },
				{ type: "rect", flow: { id: "spec", index: 0 } },
			],
		});

		expect(result.ok).toBe(true);
		expect(childIdsOf(currentDoc())).toEqual(["rect-1", "text-1"]);
		const height = flowOf(currentDoc()).height as number;
		expect(height).toBeGreaterThan(88);
		expect(result.text).toBe(
			`added 2 objects: text "text-1", rect "rect-1"; flow "spec" is now ${height} px tall`,
		);
	});

	it("wraps flow entries in one group stacked in the flow with groupNewObjects", () => {
		const { apply, currentDoc } = createHarness(flowDoc());

		const result = apply({
			kind: "addObjects",
			objects: [
				{ type: "rect", flow: { id: "spec" } },
				{ type: "ellipse", flow: { id: "spec" } },
			],
			groupNewObjects: true,
		});

		expect(result.ok).toBe(true);
		expect(childIdsOf(currentDoc())).toEqual(["group-1"]);
	});

	it("refuses flow together with parentGroupId, leaving the document as it was", () => {
		const initialDoc = flowDoc(
			[],
			[{ id: "g", type: "group", children: [rect("a"), rect("b", 200)] }],
		);
		const { apply, currentDoc } = createHarness(initialDoc);

		const result = apply({
			kind: "addObjects",
			objects: [{ type: "rect", flow: { id: "spec" } }],
			parentGroupId: "g",
		});

		expect(result).toEqual({
			ok: false,
			text: "objects[0] (rect): flow and parentGroupId ask for two different homes; give only one",
		});
		expect(currentDoc()).toBe(initialDoc);
	});

	it("refuses an entry with neither a position nor a flow", () => {
		const initialDoc = flowDoc();
		const { apply, currentDoc } = createHarness(initialDoc);

		const result = apply({
			kind: "addObjects",
			objects: [{ type: "rect", x: 10 }],
		});

		expect(result).toEqual({
			ok: false,
			text: "objects[0] (rect): x and y are required unless flow names the flow that places it",
		});
		expect(currentDoc()).toBe(initialDoc);
	});

	it("names a flow it creates with its height", () => {
		const { apply } = createHarness({ version: 1, root: [] });

		const result = apply({
			kind: "addObjects",
			objects: [{ type: "flow", x: 0, y: 0 }],
		});

		expect(result.text).toBe(
			'added 1 objects: flow "flow-1"; flow "flow-1" is now 88 px tall',
		);
	});
});

describe("place_in_flow", () => {
	it("stacks a top-level object at the index given and names the flow's new height", () => {
		const { apply, currentDoc } = createHarness(
			flowDoc([rect("a")], [rect("loose", 900, 900)]),
		);

		const result = apply({
			kind: "placeInFlow",
			flowId: "spec",
			ids: ["loose"],
			index: 0,
		});

		expect(result.ok).toBe(true);
		expect(childIdsOf(currentDoc())).toEqual(["loose", "a"]);
		expect(flowOf(currentDoc()).height).toBe(24 + 50 + 16 + 50 + 24);
		expect(result.text).toBe(
			'stacked "loose" in "spec" from index 0; flow "spec" is now 164 px tall',
		);
	});

	it("passes the refusal for an object inside a group through", () => {
		const { apply } = createHarness(
			flowDoc(
				[],
				[{ id: "g", type: "group", children: [rect("a"), rect("b")] }],
			),
		);

		const result = apply({ kind: "placeInFlow", flowId: "spec", ids: ["a"] });

		expect(result.ok).toBe(false);
		expect(result.text).toContain("inside a group");
	});
});

describe("remove_from_flow", () => {
	it("puts the children on the canvas beside the flow and names where they went and the flow's height", () => {
		const { apply, currentDoc } = createHarness(
			flowDoc([rect("a"), rect("b")]),
		);

		const result = apply({ kind: "removeFromFlow", ids: ["b"] });

		expect(result.ok).toBe(true);
		expect(childIdsOf(currentDoc())).toEqual(["a"]);
		// 80 + 720 + 40 to the right, at the top b had in the flow (80 + 24 + 50 + 16)
		expect(result.text).toBe(
			'took 1 object(s) out of their flow onto the canvas: "b" to (840, 170); flow "spec" is now 98 px tall',
		);
	});
});

describe("remove_from_flow at a given top-left", () => {
	it("lays the children out from the x / y given, top to bottom, and names where each went", () => {
		const { apply, currentDoc } = createHarness(
			flowDoc([rect("a"), rect("b"), rect("c")]),
		);

		const result = apply({
			kind: "removeFromFlow",
			ids: ["c", "a"],
			x: 1000,
			y: 500,
		});

		expect(result.ok).toBe(true);
		expect(childIdsOf(currentDoc())).toEqual(["b"]);
		// "a" goes gap (16) below "c", which is 50 tall
		expect(result.text).toBe(
			'took 2 object(s) out of their flow onto the canvas: "c" to (1000, 500), "a" to (1000, 566); flow "spec" is now 98 px tall',
		);
	});
});

describe("get_flow_outline", () => {
	it("lists the children top to bottom with their boxes and text", () => {
		const { apply } = createHarness(
			flowDoc([
				rect("a"),
				{
					id: "t",
					type: "text",
					x: 0,
					y: 0,
					text: "Hello",
					textLayout: "block",
					width: 672,
				},
			]),
		);
		const result = apply({ kind: "getFlowOutline", flowId: "spec" });

		expect(result.ok).toBe(true);
		const [heading, ...lines] = result.text.split("\n");
		expect(heading).toBe('flow "spec" stacks 2 object(s), top to bottom:');
		expect(lines[0]).toBe('0. rect "a" at (104, 104) 100 x 50 px');
		expect(lines[1]).toMatch(
			/^1\. text "t" at \(104, 170\) 672 x [\d.]+ px "Hello"$/,
		);
	});

	it("says an empty flow stacks nothing", () => {
		const { apply } = createHarness(flowDoc());

		expect(apply({ kind: "getFlowOutline", flowId: "spec" }).text).toBe(
			'flow "spec" stacks nothing',
		);
	});

	it("fails for an id that is not a flow", () => {
		const { apply } = createHarness(flowDoc([], [rect("r")]));

		const result = apply({ kind: "getFlowOutline", flowId: "r" });

		expect(result.ok).toBe(false);
		expect(result.text).toContain("not a flow");
	});
});

describe("the flow height note on other tools", () => {
	it("is added when an edit grows a flow's child", () => {
		const { apply, currentDoc } = createHarness(flowDoc([rect("a")]));

		const result = apply({
			kind: "resizeObjects",
			entries: [{ id: "a", height: 80 }],
		});

		expect(result.text).toBe(
			'resized 1 object(s): "a" to unchanged x 80; flow "spec" is now 128 px tall',
		);
		expect(flowOf(currentDoc()).height).toBe(128);
	});

	it("is left out when no flow changed", () => {
		const { apply } = createHarness(flowDoc([rect("a")], [rect("loose")]));

		const result = apply({
			kind: "setStyle",
			ids: ["loose"],
			style: { fill: "#fff" },
		});

		expect(result.text).toBe('styled "loose"');
	});
});

describe("get_parent_group on a flow's child", () => {
	it("says the flow stacks it", () => {
		const { apply } = createHarness(flowDoc([rect("a")]));

		expect(apply({ kind: "getParentGroup", id: "a" }).text).toBe(
			'"a" is stacked in flow "spec"',
		);
	});
});
