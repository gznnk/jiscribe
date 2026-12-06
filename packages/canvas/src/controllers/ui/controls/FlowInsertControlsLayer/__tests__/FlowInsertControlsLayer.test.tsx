// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { Viewport } from "../../../../../rendering/Viewport";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import {
	createCanvasRegistries,
	createTestRegistries,
} from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { CanvasSelection } from "../../../../selection/CanvasSelection";
import { FlowInsertControlsLayer } from "../FlowInsertControlsLayer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// Flow `f`, 300 wide at (0, 0), holding the texts `a` and `b`; flow `g` beside it.
const flowDoc = {
	version: 1,
	root: [
		{
			id: "f",
			type: "flow",
			x: 0,
			y: 0,
			width: 300,
			children: [
				{ id: "a", type: "text", x: 0, y: 0, text: "First" },
				{ id: "b", type: "text", x: 0, y: 0, text: "Second" },
			],
		},
		{ id: "g", type: "flow", x: 400, y: 0, width: 300, children: [] },
	],
} as unknown as CanvasDoc;

const { objects } = createTestState(flowDoc);

const wideView: Viewport = {
	minX: -100,
	minY: -100,
	width: 1200,
	height: 800,
	zoom: 1,
};

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

type RenderOptions = {
	selection?: CanvasSelection;
	viewport?: Viewport;
	isTextEditing?: boolean;
	isDragging?: boolean;
	registries?: CanvasRegistries;
	renderedObjects?: Record<string, ObjectState>;
};

/** Renders the layer and returns the `data-action` of every "+" drawn. */
const renderActions = ({
	selection = selectionOf(["f"]),
	viewport = wideView,
	isTextEditing = false,
	isDragging = false,
	registries = createTestRegistries(),
	renderedObjects = objects,
}: RenderOptions = {}): string[] => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<svg>
					<FlowInsertControlsLayer
						selection={selection}
						objects={renderedObjects}
						viewport={viewport}
						isTextEditing={isTextEditing}
						isDragging={isDragging}
					/>
				</svg>
			</CanvasRegistriesContext.Provider>,
		);
	});
	return [...container.querySelectorAll('[data-kind="control"]')].map(
		(element) =>
			`${element.getAttribute("data-id")}/${element.getAttribute("data-action")}`,
	);
};

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("FlowInsertControlsLayer", () => {
	it("draws one named button per place of a sole selected flow", () => {
		expect(renderActions()).toEqual([
			"f/flow-insert:0",
			"f/flow-insert:1",
			"f/flow-insert:2",
		]);
		const button = container?.querySelector('[data-kind="control"]');
		expect(button?.getAttribute("aria-label")).toBe("Insert here");
		expect(button?.getAttribute("role")).toBe("button");
	});

	it("draws one button for an empty flow", () => {
		expect(renderActions({ selection: selectionOf(["g"]) })).toEqual([
			"g/flow-insert:0",
		]);
	});

	it("puts every button fully outside the flow's left edge", () => {
		renderActions();
		for (const circle of container?.querySelectorAll("circle") ?? []) {
			const cx = Number(circle.getAttribute("cx"));
			const r = Number(circle.getAttribute("r"));
			expect(cx + r).toBeLessThan(0);
		}
	});

	it("draws nothing for a selected child, a multi-selection or no selection", () => {
		expect(renderActions({ selection: selectionOf(["a"]) })).toEqual([]);
		expect(renderActions({ selection: selectionOf(["f", "g"]) })).toEqual([]);
		expect(renderActions({ selection: selectionOf([]) })).toEqual([]);
	});

	it("draws nothing while a text edit is open or a drag is under way", () => {
		expect(renderActions({ isTextEditing: true })).toEqual([]);
		expect(renderActions({ isDragging: true })).toEqual([]);
	});

	it("draws nothing when the canvas registers neither type it puts in", () => {
		const registries = createCanvasRegistries({
			objectTypes: ["flow", "rect"],
		});
		expect(renderActions({ registries })).toEqual([]);
	});

	it("draws nothing when the canvas registers neither command putting a type in", () => {
		const registries = createCanvasRegistries({ commands: ["delete"] });
		expect(renderActions({ registries })).toEqual([]);
	});

	it("draws the buttons when the canvas registers one type together with its command", () => {
		const registries = createCanvasRegistries({
			objectTypes: ["flow", "text"],
			commands: ["insertFlowParagraph"],
		});
		expect(renderActions({ registries })).toEqual([
			"f/flow-insert:0",
			"f/flow-insert:1",
			"f/flow-insert:2",
		]);
	});

	it("draws nothing when the one registered type's command is left out", () => {
		const registries = createCanvasRegistries({
			objectTypes: ["flow", "text"],
			commands: ["insertFlowFigure"],
		});
		expect(renderActions({ registries })).toEqual([]);
	});

	it("draws only the buttons in view", () => {
		// The view starts below the first child's top place.
		const lowered = { ...wideView, minY: 40 };
		expect(renderActions({ viewport: lowered })).toEqual([
			"f/flow-insert:1",
			"f/flow-insert:2",
		]);
		const elsewhere = { ...wideView, minX: 2000 };
		expect(renderActions({ viewport: elsewhere })).toEqual([]);
	});

	it("thins out the buttons zoomed out, keeping the last", () => {
		expect(renderActions({ viewport: { ...wideView, zoom: 0.1 } })).toEqual([
			"f/flow-insert:2",
		]);
	});
});
