// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../../CanvasTypes";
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
	previewOwner: CanvasControllerState["previewOwner"] = null,
): HTMLElement => {
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	act(() => {
		root.render(
			<ToolbarCommandStateContext value={() => null}>
				<Toolbar
					activePresetId={null}
					openCategoryId={null}
					zoom={1}
					sections={sections}
					isStencilLibraryPanelShown={false}
					isPropertyPanelShown={false}
					isChromeExpanded={false}
					previewOwner={previewOwner}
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

const readActions = (element: Element): (string | null)[] =>
	Array.from(element.querySelectorAll("[data-action]")).map((button) =>
		button.getAttribute("data-action"),
	);

describe("Toolbar in preview", () => {
	it("draws the toggle's preview as one pill holding only the pressed exit", () => {
		const container = renderCollapsed(DEFAULT_TOOLBAR_SECTIONS, "toggle");
		const previewPills = container.querySelectorAll(
			'[data-testid="toolbar-pill:preview"]',
		);
		expect(previewPills).toHaveLength(1);
		expect(countPills(container, "start")).toBe(0);
		expect(countPills(container, "end")).toBe(0);
		// The only [data-kind] element drawn, still routed as the toolbar.
		expect(container.querySelectorAll("[data-kind]")).toHaveLength(1);
		expect(previewPills[0].getAttribute("data-id")).toBe("toolbar");
		expect(readActions(container)).toEqual(["command:togglePreview"]);
		const toggle = container.querySelector(
			'[data-action="command:togglePreview"]',
		);
		expect(toggle?.getAttribute("aria-pressed")).toBe("true");
		expect(toggle?.getAttribute("title")).toBe("Preview");
	});

	it("draws nothing in the toggle's preview when no section holds the toggle", () => {
		const container = renderCollapsed(
			[{ id: "file", items: [{ type: "slot", id: "file", node: null }] }],
			"toggle",
		);
		expect(container.childElementCount).toBe(0);
	});

	it("draws nothing in the host's preview, which offers no exit", () => {
		const container = renderCollapsed(DEFAULT_TOOLBAR_SECTIONS, "host");
		expect(container.childElementCount).toBe(0);
	});

	it("shows the toggle unpressed in the top-right pill outside preview", () => {
		const container = renderCollapsed(DEFAULT_TOOLBAR_SECTIONS);
		const toggle = container.querySelector(
			'[data-testid="toolbar-pill:end"] [data-action="command:togglePreview"]',
		);
		expect(toggle?.getAttribute("aria-pressed")).toBe("false");
	});
});
