import {
	type FlowDoc,
	FlowFeatures,
} from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import { readTransformedFrame } from "@jiscribe/doc/rules/geometry/readTransformedFrame";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../base/ObjectState";
import { flowToDoc, flowToState } from "../FlowMapper";
import {
	findEnclosingFlow,
	isFlowState,
	isPlacedByParentState,
} from "../FlowState";
import { isValidFlowState } from "../validateFlowState";

const flowDoc = (fields: Record<string, unknown> = {}): FlowDoc =>
	({
		id: "f",
		type: "flow",
		x: 10,
		y: 20,
		width: 300,
		height: 120,
		children: [],
		...fields,
	}) as unknown as FlowDoc;

describe("flowToState / flowToDoc", () => {
	it("maps the box to an unturned frame and back", () => {
		const state = flowToState(flowDoc({ fill: "#ffeeee", padding: 8 }));
		expect(state).toMatchObject({
			cx: 160,
			cy: 80,
			width: 300,
			height: 120,
			fill: "#ffeeee",
			padding: 8,
			childIds: [],
		});
		for (const key of ["rotation", "scaleX", "scaleY", "lockAspectRatio"]) {
			expect(state).not.toHaveProperty(key);
		}
		expect(flowToDoc(state)).toEqual(flowDoc({ fill: "#ffeeee", padding: 8 }));
	});

	it("drops a stray turn or flip, on load and on save", () => {
		const state = flowToState(flowDoc({ rotation: 30, flipX: true }));
		expect(state).not.toHaveProperty("rotation");
		expect(state).not.toHaveProperty("scaleX");
		expect(
			flowToDoc({ ...state, rotation: 30, scaleX: -1 } as typeof state),
		).toEqual(flowDoc());
	});

	it("passes a stated border through, and states none when the doc does not", () => {
		const border = {
			stroke: "#999999",
			strokeWidth: 2,
			strokeDashType: "dashed",
			strokeOpacity: 0.5,
		};
		const state = flowToState(flowDoc(border));
		expect(state).toMatchObject(border);
		expect(flowToDoc(state)).toEqual(flowDoc(border));

		const bare = flowToState(flowDoc());
		for (const key of Object.keys(border)) {
			expect(bare).not.toHaveProperty(key);
			expect(flowToDoc(bare)).not.toHaveProperty(key);
		}
	});

	it("leaves the spacing out when the doc does", () => {
		const state = flowToState(flowDoc());
		expect("padding" in state).toBe(false);
		expect("gap" in state).toBe(false);
	});

	it("floors the width at room for the padding", () => {
		expect(flowToState(flowDoc()).minWidth).toBe(88);
		expect(flowToState(flowDoc({ padding: 0 })).minWidth).toBe(80);
		expect(flowToState(flowDoc({ padding: 100 })).minWidth).toBe(240);
	});
});

describe("isValidFlowState", () => {
	const valid = flowToState(flowDoc());

	it("accepts a flow holding nothing", () => {
		expect(isValidFlowState(valid)).toBe(true);
	});

	it("accepts a border", () => {
		expect(
			isValidFlowState({
				...valid,
				// "auto" is judged without the browser's CSS parser (isValidColorValue).
				stroke: "auto",
				strokeWidth: 2,
				strokeDashType: "dotted",
				strokeOpacity: 0.5,
			}),
		).toBe(true);
	});

	it.each([
		["a turn", { rotation: 10 }],
		["a flip", { scaleX: -1 }],
	])("accepts %s, read as unturned and dropped on save", (_name, fields) => {
		const stray = { ...valid, ...fields };
		expect(isValidFlowState(stray)).toBe(true);
		// As ObjectMapperRegistry.toState stamps them.
		expect(
			readTransformedFrame({ ...stray, features: FlowFeatures }),
		).toMatchObject({
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
		});
		expect(flowToDoc(stray)).toEqual(flowDoc());
	});

	it.each([
		["a negative padding", { padding: -1 }],
		["a gap that is no number", { gap: "8" }],
		["a child id that is no string", { childIds: [1] }],
		["a minWidth that is no number", { minWidth: "88" }],
		["a negative strokeWidth", { strokeWidth: -1 }],
		["a strokeWidth that is no number", { strokeWidth: "2" }],
		["a stroke that is no color", { stroke: 3 }],
	])("rejects %s", (_name, fields) => {
		expect(isValidFlowState({ ...valid, ...fields })).toBe(false);
	});
});

describe("isFlowState / isPlacedByParentState / findEnclosingFlow", () => {
	const flow = { ...flowToState(flowDoc()), childIds: ["g", "r"] };
	const objects = {
		f: flow,
		g: { id: "g", type: "figure", parentId: "f", childIds: ["inner"] },
		inner: { id: "inner", type: "rect", parentId: "g" },
		r: { id: "r", type: "text", parentId: "f" },
		loose: { id: "loose", type: "rect" },
	} as unknown as Record<string, ObjectState>;

	it("tells a flow by its type and its child list", () => {
		expect(isFlowState(flow)).toBe(true);
		expect(isFlowState({ type: "flow" })).toBe(false);
		expect(isFlowState(objects.g)).toBe(false);
		expect(isFlowState(undefined)).toBe(false);
	});

	it("places a flow's direct children only", () => {
		expect(isPlacedByParentState(objects.r, objects)).toBe(true);
		expect(isPlacedByParentState(objects.g, objects)).toBe(true);
		expect(isPlacedByParentState(objects.inner, objects)).toBe(false);
		expect(isPlacedByParentState(objects.loose, objects)).toBe(false);
		expect(isPlacedByParentState(undefined, objects)).toBe(false);
	});

	it("finds the flow at any depth, and none for the flow itself", () => {
		expect(findEnclosingFlow(objects.inner, objects)).toBe(flow);
		expect(findEnclosingFlow(objects.r, objects)).toBe(flow);
		expect(findEnclosingFlow(objects.f, objects)).toBeUndefined();
		expect(findEnclosingFlow(objects.loose, objects)).toBeUndefined();
	});
});
