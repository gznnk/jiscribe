// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { basicStencilCategory } from "../../../objects/StencilCategory";
import { Toolbar } from "../Toolbar";
import { ToolbarCommandStateContext } from "../ToolbarCommandStateContext";
import {
	DEFAULT_TOOLBAR_SECTIONS,
	type ToolbarSection,
} from "../toolbarSections";

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

/**
 * Mounts the collapsed bar over `sections` and returns its container. The
 * command state context answers null for every command, which the buttons
 * read as runnable.
 */
const renderCollapsed = (
	sections: ToolbarSection[],
	{
		openCategoryId = null,
		isCanvasEntered = false,
	}: { openCategoryId?: string | null; isCanvasEntered?: boolean } = {},
): HTMLElement => {
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	act(() => {
		root.render(
			<ToolbarCommandStateContext value={() => null}>
				<Toolbar
					activePresetId={null}
					openCategoryId={openCategoryId}
					zoom={1}
					sections={sections}
					isStencilLibraryPanelShown={false}
					isPropertyPanelShown={false}
					isChromeExpanded={false}
					isCanvasEntered={isCanvasEntered}
				/>
			</ToolbarCommandStateContext>,
		);
	});
	return container;
};

const countPills = (container: HTMLElement, edge: "start" | "end") =>
	container.querySelectorAll(`[data-testid="toolbar-pill:${edge}"]`).length;

describe("Toolbar while the chrome is collapsed", () => {
	it("draws no top-right pill when every section goes to the top-left one", () => {
		const container = renderCollapsed([
			{ id: "file", items: [{ type: "slot", id: "file", node: null }] },
			{
				id: "settings",
				align: "end",
				collapsedAlign: "hidden",
				items: [{ type: "slot", id: "settings", node: null }],
			},
		]);
		expect(countPills(container, "start")).toBe(1);
		expect(countPills(container, "end")).toBe(0);
	});

	it("draws no top-left pill when every section goes to the top-right one", () => {
		const container = renderCollapsed([
			{
				id: "view",
				align: "end",
				items: [{ type: "slot", id: "view", node: null }],
			},
		]);
		expect(countPills(container, "start")).toBe(0);
		expect(countPills(container, "end")).toBe(1);
	});
});

describe("Toolbar's canvas presets", () => {
	const sections: ToolbarSection[] = [
		{
			id: "tools",
			items: [
				{ type: "stencilPreset", presetId: "canvas" },
				{ type: "stencilCategory", category: basicStencilCategory },
				{
					type: "stencilCategory",
					category: {
						...basicStencilCategory,
						id: "frames",
						presetIds: ["canvas"],
					},
				},
			],
		},
	];

	const actionsOf = (container: HTMLElement): (string | null)[] =>
		[...container.querySelectorAll("[data-action]")].map((element) =>
			element.getAttribute("data-action"),
		);

	it("are drawn pinned and in a flyout outside a canvas object, and nowhere inside one", () => {
		const drawnPresets = ["rect", "ellipse", "polyline", "polygon", "text"].map(
			(presetId) => `item:${presetId}`,
		);
		expect(
			actionsOf(renderCollapsed(sections, { openCategoryId: "basic" })),
		).toEqual([
			"item:canvas",
			"toggle:basic",
			...drawnPresets,
			"item:canvas",
			"toggle:frames",
		]);
		expect(
			actionsOf(
				renderCollapsed(sections, {
					openCategoryId: "basic",
					isCanvasEntered: true,
				}),
			),
		).toEqual(["toggle:basic", ...drawnPresets]);
	});
});

describe("Toolbar's preview toggle", () => {
	it("shows the toggle unpressed in the top-right pill outside preview", () => {
		const container = renderCollapsed(DEFAULT_TOOLBAR_SECTIONS);
		const toggle = container.querySelector(
			'[data-testid="toolbar-pill:end"] [data-action="command:togglePreview"]',
		);
		expect(toggle?.getAttribute("aria-pressed")).toBe("false");
	});
});
