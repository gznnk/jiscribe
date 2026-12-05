import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import { layoutFlows } from "@jiscribe/doc/rules/flow/layoutFlows";
import { describe, expect, it } from "vitest";

import {
	canvasToDoc,
	canvasToState,
} from "../../../states/canvas/CanvasMapper";
import { createCanvasRegistries } from "../../registries/createCanvasRegistries";
import { layoutStateFlows } from "../layoutStateFlows";

const registries = createCanvasRegistries();

/** A flow at (40, 30), 400 wide, holding `children` as given. */
const flowDoc = (children: unknown[], flowFields = {}): CanvasDoc => ({
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			x: 40,
			y: 30,
			width: 400,
			...flowFields,
			children,
		},
	] as unknown as ObjectDoc[],
});

const mapState = (doc: CanvasDoc) =>
	canvasToState(doc, registries.objectMapper, registries.objectContentResizer);

/** Every object of a doc by id, as the file holds it (-0 written as 0). */
const indexObjects = (doc: CanvasDoc): Map<string, unknown> => {
	const parsed = JSON.parse(JSON.stringify(doc)) as CanvasDoc;
	const byId = new Map<string, unknown>();
	const visit = (objects: readonly ObjectDoc[]): void => {
		for (const object of objects) {
			const { children, ...rest } = object as ObjectDoc & {
				children?: ObjectDoc[];
			};
			byId.set(object.id, rest);
			if (children !== undefined) {
				visit(children);
			}
		}
	};
	visit(parsed.root);
	return byId;
};

/** The doc as the canvas lays it out: mapped as it is, then layoutStateFlows. */
const layOutOnCanvas = (doc: CanvasDoc): CanvasDoc => {
	const state = mapState(doc);
	const objects = layoutStateFlows(
		state.objects,
		state.rootIds,
		state.objects,
		registries,
	);
	return canvasToDoc({ ...state, objects }, registries.objectMapper);
};

/** The doc as the document layer lays it out (layoutFlows), read back by the canvas. */
const layOutInDocLayer = (doc: CanvasDoc): CanvasDoc =>
	canvasToDoc(
		mapState(layoutFlows(doc, registries.docDefinitions)),
		registries.objectMapper,
	);

const rect = (id: string, x: number, y: number, extra = {}) => ({
	id,
	type: "rect",
	x,
	y,
	width: 100,
	height: 60,
	...extra,
});

describe("layoutStateFlows lays a flow out as the document layer does", () => {
	it.each([
		["a box shifted across", [rect("box", 120, 0)]],
		["a turned box", [rect("box", 64, 0, { rotation: 30 })]],
		[
			"a text, turned and in the line layout",
			[
				{
					id: "para",
					type: "text",
					x: 0,
					y: 0,
					rotation: 20,
					text: "A paragraph long enough to wrap at the width the flow gives it.",
				},
			],
		],
		[
			"a group",
			[
				{
					id: "grp",
					type: "group",
					children: [rect("a", 80, 0), rect("b", 120, 40)],
				},
			],
		],
		[
			"a turned group",
			[
				{
					id: "grp",
					type: "group",
					rotation: 25,
					children: [
						rect("a", 80, 0, { rotation: 25 }),
						rect("b", 120, 40, { rotation: 25 }),
					],
				},
			],
		],
		[
			"a group of two level polylines",
			[
				{
					id: "grp",
					type: "group",
					children: [
						{
							id: "l1",
							type: "polyline",
							points: [
								{ x: 70, y: 0 },
								{ x: 200, y: 0 },
							],
						},
						{
							id: "l2",
							type: "polyline",
							points: [
								{ x: 70, y: 0 },
								{ x: 260, y: 0 },
							],
						},
					],
				},
			],
		],
		[
			"a figure off the inner width, holding a shape and a group",
			[
				{
					id: "fig",
					type: "figure",
					x: 300,
					y: 500,
					width: 90,
					height: 120,
					children: [
						rect("a", 320, 520),
						{
							id: "grp",
							type: "group",
							children: [rect("b", 340, 560), rect("c", 360, 580)],
						},
					],
				},
				rect("after", 0, 0),
			],
		],
		[
			"one of each, all at zero",
			[
				{ id: "para", type: "text", x: 0, y: 0, text: "Heading" },
				rect("box", 0, 0),
				{
					id: "grp",
					type: "group",
					children: [rect("a", 0, 0), rect("b", 30, 10)],
				},
				{
					id: "fig",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: 40,
					children: [rect("c", 0, 0)],
				},
				{ id: "dot", type: "ellipse", cx: 0, cy: 0, rx: 20, ry: 10 },
				{
					id: "line",
					type: "polyline",
					points: [
						{ x: 0, y: 0 },
						{ x: 100, y: 20 },
					],
				},
			],
		],
	])("%s", (_name, children) => {
		const doc = flowDoc(children);
		expect(indexObjects(layOutOnCanvas(doc))).toEqual(
			indexObjects(layOutInDocLayer(doc)),
		);
	});
});

describe("layoutStateFlows", () => {
	it("returns the very map when the flows are laid out already", () => {
		const state = mapState(
			layoutFlows(
				flowDoc([rect("a", 0, 0), rect("b", 0, 0)]),
				registries.docDefinitions,
			),
		);
		expect(
			layoutStateFlows(state.objects, ["flow-1"], state.objects, registries),
		).toBe(state.objects);
	});

	it("writes nothing on a second pass", () => {
		const state = mapState(flowDoc([rect("a", 0, 0), rect("b", 0, 0)]));
		const once = layoutStateFlows(
			state.objects,
			["flow-1"],
			state.objects,
			registries,
		);
		expect(once).not.toBe(state.objects);
		expect(layoutStateFlows(once, ["flow-1"], once, registries)).toBe(once);
	});

	it("skips an id naming no flow", () => {
		const state = mapState(flowDoc([rect("a", 0, 0)]));
		expect(
			layoutStateFlows(
				state.objects,
				["a", "missing"],
				state.objects,
				registries,
			),
		).toBe(state.objects);
	});

	it("moves a group's shapes with it, keeping their offsets", () => {
		const state = mapState(
			flowDoc([
				{
					id: "grp",
					type: "group",
					children: [rect("a", 80, 300), rect("b", 120, 340)],
				},
			]),
		);
		const objects = layoutStateFlows(
			state.objects,
			["flow-1"],
			state.objects,
			registries,
		);
		const a = objects.a as unknown as { cx: number; cy: number };
		const b = objects.b as unknown as { cx: number; cy: number };
		// Default padding 24: content starts at y 54.
		expect(a.cy - 30).toBe(54);
		expect(b.cx - a.cx).toBe(40);
		expect(b.cy - a.cy).toBe(40);
	});

	it("reads the children from the source map and puts back what it leaves unwritten", () => {
		const start = mapState(
			layoutFlows(flowDoc([rect("a", 64, 0)]), registries.docDefinitions),
		);
		// An earlier frame moved `a`; laid out from the start, it goes back.
		const startA = start.objects.a as unknown as { cy: number };
		const moved = {
			...start.objects,
			a: { ...startA, cy: startA.cy + 50 } as never,
		};
		const objects = layoutStateFlows(
			moved,
			["flow-1"],
			start.objects,
			registries,
		);
		expect(objects.a).toBe(start.objects.a);
	});

	it("writes into a map it may write into, and copies one it may not", () => {
		const state = mapState(flowDoc([rect("a", 0, 0), rect("b", 0, 0)]));
		const unstackedA = state.objects.a;

		const copied = layoutStateFlows(
			state.objects,
			["flow-1"],
			state.objects,
			registries,
		);
		expect(copied).not.toBe(state.objects);
		expect(state.objects.a).toBe(unstackedA);

		const owned = { ...state.objects };
		const written = layoutStateFlows(owned, ["flow-1"], owned, registries, {
			writeInPlace: true,
		});
		expect(written).toBe(owned);
		expect(owned).toEqual(copied);
	});

	it("fits a figure to a new inner width and moves it in the same pass, what it holds moving with it", () => {
		const start = mapState(
			layoutFlows(
				flowDoc([
					rect("top", 64, 0),
					{
						id: "fig",
						type: "figure",
						x: 0,
						y: 0,
						width: 10,
						height: 100,
						children: [rect("a", 100, 200)],
					},
				]),
				registries.docDefinitions,
			),
		);
		const figBefore = start.objects.fig as unknown as {
			cx: number;
			cy: number;
			width: number;
		};
		const aBefore = start.objects.a as unknown as { cx: number; cy: number };
		expect(figBefore.width).toBe(400 - 48);
		// The flow narrows to 300 about its left edge, and its first child grows by 40.
		const flow = start.objects["flow-1"] as unknown as {
			cx: number;
			width: number;
		};
		const top = start.objects.top as unknown as { height: number };
		const edited = {
			...start.objects,
			"flow-1": { ...flow, width: 300, cx: flow.cx - 50 } as never,
			top: { ...top, height: top.height + 40 } as never,
		};

		const objects = layoutStateFlows(edited, ["flow-1"], edited, registries);

		const fig = objects.fig as unknown as {
			cx: number;
			cy: number;
			width: number;
		};
		const a = objects.a as unknown as { cx: number; cy: number };
		expect(fig.width).toBe(300 - 48);
		// The left edge stays at the inner left.
		expect(fig.cx - fig.width / 2).toBe(64);
		expect(fig.cy - figBefore.cy).toBe(40);
		expect(a.cx).toBe(aBefore.cx);
		expect(a.cy - aBefore.cy).toBe(40);
	});
});
