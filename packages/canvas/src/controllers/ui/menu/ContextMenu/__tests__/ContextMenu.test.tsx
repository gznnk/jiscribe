// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../../CanvasTypes";
import { buildChainDoc } from "../../../../commands/arrange/layout/__tests__/support/layoutFixtures";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import { defaultCanvasRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { ContextMenu } from "../ContextMenu";

/**
 * Which commands the menu lists: the canvas's own over an empty selection, the
 * selection's otherwise. Read off the rendered rows in order, separators left
 * out.
 */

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

const renderMenu = (selectedObjectIds: string[]): HTMLElement => {
	const canvasState: CanvasControllerState = {
		...createInitialControllerState(buildChainDoc(), defaultCanvasRegistries),
		selection: selectionOf(selectedObjectIds),
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	act(() => {
		root.render(
			<ContextMenu
				position={{ clientX: 10, clientY: 10 }}
				canvasState={canvasState}
				callbacks={{}}
			/>,
		);
	});
	return container;
};

const readCommandIds = (container: HTMLElement): string[] =>
	Array.from(container.querySelectorAll("button")).map(
		(item) =>
			item.dataset.action?.replace(/^command:/, "") ??
			item.dataset.testid?.replace(/^context-menu-callback:/, "") ??
			"",
	);

describe("ContextMenu", () => {
	it("lists the canvas's own commands while nothing is selected", () => {
		expect(readCommandIds(renderMenu([]))).toEqual([
			"undo",
			"redo",
			"paste",
			"selectAll",
			"export",
		]);
	});

	it("lists the selection's commands while something is selected", () => {
		expect(readCommandIds(renderMenu(["rect-1"]))).toEqual([
			"cut",
			"copy",
			"duplicate",
			"paste",
			"delete",
			"selectAll",
			"deselectAll",
			"bringToFront",
			"bringForward",
			"sendBackward",
			"sendToBack",
			"group",
			"ungroup",
			"export",
		]);
	});

	it("is a menu target as a whole, so a press between its items stays with it", () => {
		const menu = renderMenu([]).firstElementChild as HTMLElement;

		expect(menu.dataset.kind).toBe("menu");
		expect(menu.dataset.id).toBe("context-menu");
		expect(menu.dataset.action).toBeUndefined();
	});
});
