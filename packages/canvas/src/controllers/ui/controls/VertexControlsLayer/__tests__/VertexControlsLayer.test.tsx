// @vitest-environment jsdom

import { builtinObjectDocDefinitions } from "@jiscribe/doc";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { VERTEX_PART_KIND } from "../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasSelection } from "../../../../selection/CanvasSelection";
import { VertexControlsLayer } from "../VertexControlsLayer";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

const renderLayer = (
	object: ObjectState,
	pickedVertex: number | null,
): HTMLElement => {
	const selection: CanvasSelection = {
		objectIds: ["poly"],
		part:
			pickedVertex === null
				? null
				: {
						kind: VERTEX_PART_KIND,
						ranges: [
							{ anchorId: String(pickedVertex), focusId: String(pickedVertex) },
						],
					},
	};
	const container = document.createElement("div");
	root = createRoot(container);
	act(() =>
		root?.render(
			<svg>
				<VertexControlsLayer
					selection={selection}
					objects={{ poly: object }}
					selectionDragKind={null}
				/>
			</svg>,
		),
	);
	return container;
};

/** A polyline whose vertices 1 and 2 hold handles. */
const curvedPolyline = {
	id: "poly",
	type: "polyline",
	features: builtinObjectDocDefinitions.polyline.features,
	points: [
		{ x: 0, y: 0 },
		{ x: 100, y: 0, handleIn: { x: -20, y: 10 }, handleOut: { x: 30, y: 40 } },
		{ x: 200, y: 0, handleIn: { x: -5, y: -5 } },
	],
} as unknown as ObjectState;

const handleKnobsOf = (container: HTMLElement) =>
	[...container.querySelectorAll('[data-action^="vertex-handle:"]')].map(
		(knob) => ({
			action: knob.getAttribute("data-action"),
			x:
				Number(knob.getAttribute("x")) + Number(knob.getAttribute("width")) / 2,
			y:
				Number(knob.getAttribute("y")) +
				Number(knob.getAttribute("height")) / 2,
			part: knob.getAttribute("data-part"),
		}),
	);

describe("VertexControlsLayer - curve handles", () => {
	it("draws the picked vertex's handles only, a knob at each tip", () => {
		const container = renderLayer(curvedPolyline, 1);

		expect(handleKnobsOf(container)).toEqual([
			{ action: "vertex-handle:1:in", x: 80, y: 10, part: null },
			{ action: "vertex-handle:1:out", x: 130, y: 40, part: null },
		]);
		const lines = [...container.querySelectorAll("line")].map((line) =>
			["x1", "y1", "x2", "y2"].map((name) => Number(line.getAttribute(name))),
		);
		expect(lines).toEqual([
			[100, 0, 80, 10],
			[100, 0, 130, 40],
		]);
	});

	it("draws each handle knob as wide as a vertex knob", () => {
		const container = renderLayer(curvedPolyline, 1);

		const vertexDiameter =
			Number(
				container.querySelector('[data-part="vertex:0"]')?.getAttribute("r"),
			) * 2;
		const knobs = [
			...container.querySelectorAll('[data-action^="vertex-handle:"]'),
		];
		expect(knobs).toHaveLength(2);
		knobs.forEach((knob) => {
			expect(Number(knob.getAttribute("width"))).toBe(vertexDiameter);
			expect(Number(knob.getAttribute("height"))).toBe(vertexDiameter);
		});
	});

	it("turns each handle knob into a diamond about its tip", () => {
		const container = renderLayer(curvedPolyline, 1);

		expect(
			[...container.querySelectorAll('[data-action^="vertex-handle:"]')].map(
				(knob) => knob.getAttribute("transform"),
			),
		).toEqual(["rotate(45 80 10)", "rotate(45 130 40)"]);
	});

	it("draws no handle while no vertex is picked", () => {
		const container = renderLayer(curvedPolyline, null);

		expect(handleKnobsOf(container)).toEqual([]);
		expect(container.querySelector("line")).toBeNull();
	});

	it("draws no handle for a route type", () => {
		const container = renderLayer(
			{
				...curvedPolyline,
				features: builtinObjectDocDefinitions.connector.features,
			} as ObjectState,
			1,
		);

		expect(handleKnobsOf(container)).toEqual([]);
	});

	it("draws the picked vertex above its handles, and the handles above the other vertices and the insert handles", () => {
		const container = renderLayer(curvedPolyline, 1);
		const order = [...container.querySelectorAll("[data-kind='control']")].map(
			(element) =>
				element.getAttribute("data-part") ??
				element.getAttribute("data-action"),
		);

		expect(order).toEqual([
			"vertex:0",
			"vertex:2",
			"vertex-insert:0",
			"vertex-insert:1",
			"vertex-handle:1:in",
			"vertex-handle:1:out",
			"vertex:1",
		]);
	});
});
