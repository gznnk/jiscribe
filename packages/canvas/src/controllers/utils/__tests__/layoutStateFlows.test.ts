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

/** A text at `x`, `y`, long enough to wrap at the flow's inner width. */
const text = (id: string, x: number, y: number, extra = {}) => ({
	id,
	type: "text",
	x,
	y,
	text: "A paragraph long enough to wrap at the width the flow gives it.",
	...extra,
});

/** A figure at `x`, `y`, `width` wide and `height` tall, holding `children`. */
const figure = (
	id: string,
	x: number,
	y: number,
	width: number,
	height: number,
	children: unknown[] = [],
) => ({ id, type: "figure", x, y, width, height, children });

describe("layoutStateFlows lays a flow out as the document layer does", () => {
	it.each([
		["a text shifted across", [text("para", 120, 0)]],
		[
			"a text, turned and in the line layout",
			[text("para", 0, 0, { rotation: 20, textLayout: "line" })],
		],
		[
			"a figure off the inner width, holding a shape and a group",
			[
				figure("fig", 300, 500, 90, 120, [
					rect("a", 320, 520),
					{
						id: "grp",
						type: "group",
						children: [rect("b", 340, 560), rect("c", 360, 580)],
					},
				]),
				text("after", 0, 0),
			],
		],
		[
			"a figure holding a turned group and a polyline",
			[
				figure("fig", 0, 0, 10, 200, [
					{
						id: "grp",
						type: "group",
						rotation: 25,
						children: [
							rect("a", 80, 0, { rotation: 25 }),
							rect("b", 120, 40, { rotation: 25 }),
						],
					},
					{
						id: "line",
						type: "polyline",
						points: [
							{ x: 0, y: 0 },
							{ x: 100, y: 20 },
						],
					},
				]),
			],
		],
		[
			"texts and figures, all at zero",
			[
				text("heading", 0, 0, { text: "Heading" }),
				figure("fig", 0, 0, 10, 40, [rect("c", 0, 0)]),
				text("para", 0, 0),
				figure("empty", 0, 0, 10, 80),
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
				flowDoc([text("a", 0, 0), figure("b", 0, 0, 10, 60)]),
				registries.docDefinitions,
			),
		);
		expect(
			layoutStateFlows(state.objects, ["flow-1"], state.objects, registries),
		).toBe(state.objects);
	});

	it("writes nothing on a second pass", () => {
		const state = mapState(
			flowDoc([text("a", 0, 0), figure("b", 0, 0, 10, 60)]),
		);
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
		const state = mapState(flowDoc([text("a", 0, 0)]));
		expect(
			layoutStateFlows(
				state.objects,
				["a", "missing"],
				state.objects,
				registries,
			),
		).toBe(state.objects);
	});

	it("moves a figure's shapes with it, keeping their offsets", () => {
		const state = mapState(
			flowDoc([
				figure("fig", 0, 300, 352, 120, [
					rect("a", 80, 300),
					{
						id: "grp",
						type: "group",
						children: [rect("b", 120, 340)],
					},
				]),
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
		// Default padding 24: the figure goes to (64, 54), moving by (64, -246).
		expect(a.cx - 50).toBe(144);
		expect(a.cy - 30).toBe(54);
		expect(b.cx - a.cx).toBe(40);
		expect(b.cy - a.cy).toBe(40);
	});

	it("reads the children from the source map and puts back what it leaves unwritten", () => {
		const start = mapState(
			layoutFlows(
				flowDoc([figure("a", 64, 0, 352, 60)]),
				registries.docDefinitions,
			),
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
		const state = mapState(
			flowDoc([text("a", 0, 0), figure("b", 0, 0, 10, 60)]),
		);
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
					figure("top", 64, 0, 352, 60),
					figure("fig", 0, 0, 10, 100, [rect("a", 100, 200)]),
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
