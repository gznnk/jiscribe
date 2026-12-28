// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../../../CanvasTypes";
import { buildChainDoc } from "../../../../commands/arrange/layout/__tests__/support/layoutFixtures";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import {
	createCanvasRegistries,
	defaultCanvasRegistries,
} from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { ContextMenu } from "../ContextMenu";

/**
 * Which commands the menu lists: the canvas's own over an empty selection, the
 * selection's otherwise, less those this canvas cannot offer. Read off the
 * rendered rows in order.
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

type MenuSetup = {
	callbacks?: Partial<Record<string, () => void>>;
	registries?: CanvasRegistries;
	previewOwner?: CanvasControllerState["previewOwner"];
};

const renderMenu = (
	selectedObjectIds: string[],
	{
		callbacks = { paste: () => {} },
		registries = defaultCanvasRegistries,
		previewOwner = null,
	}: MenuSetup = {},
): HTMLElement => {
	const canvasState: CanvasControllerState = {
		...createInitialControllerState(buildChainDoc(), registries),
		previewOwner,
		selection: selectionOf(selectedObjectIds),
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	act(() => {
		root.render(
			<CanvasRegistriesContext value={registries}>
				<ContextMenu
					position={{ clientX: 10, clientY: 10 }}
					canvasState={canvasState}
					callbacks={callbacks}
				/>
			</CanvasRegistriesContext>,
		);
	});
	return container;
};

/** Every row in order: a command's id, or "---" for a separator. */
const readRows = (container: HTMLElement): string[] =>
	Array.from(container.firstElementChild!.children).map((row) => {
		if (!(row instanceof HTMLButtonElement)) {
			return "---";
		}
		return (
			row.dataset.action?.replace(/^command:/, "") ??
			row.dataset.testid?.replace(/^context-menu-callback:/, "") ??
			""
		);
	});

const readCommandIds = (container: HTMLElement): string[] =>
	readRows(container).filter((row) => row !== "---");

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

	it("offers adding an image over the canvas alone, and runs what it was given", () => {
		const addImage = vi.fn();
		const callbacks = { paste: () => {}, addImage };

		expect(readRows(renderMenu(["rect-1"], { callbacks }))).not.toContain(
			"addImage",
		);
		const menu = renderMenu([], { callbacks });
		expect(readRows(menu)).toEqual([
			"undo",
			"redo",
			"---",
			"paste",
			"selectAll",
			"---",
			"addImage",
			"---",
			"export",
		]);

		document.body.append(menu);
		const item = menu.querySelector<HTMLButtonElement>(
			'[data-testid="context-menu-callback:addImage"]',
		)!;
		act(() => item.click());
		menu.remove();
		expect(addImage).toHaveBeenCalledTimes(1);
	});

	it("disables adding an image in preview", () => {
		const menu = renderMenu([], {
			callbacks: { addImage: () => {} },
			previewOwner: "toggle",
		});

		expect(
			menu.querySelector<HTMLButtonElement>(
				'[data-testid="context-menu-callback:addImage"]',
			)!.disabled,
		).toBe(true);
	});

	it("leaves out an item it was given nothing to run for", () => {
		expect(readCommandIds(renderMenu([], { callbacks: {} }))).not.toContain(
			"paste",
		);
		expect(
			readCommandIds(renderMenu(["rect-1"], { callbacks: {} })),
		).not.toContain("paste");
	});

	it.each<[string, string[], string[], string[]]>([
		[
			"the canvas's menu, at both ends and side by side",
			[],
			["selectAll"],
			["selectAll"],
		],
		[
			"the canvas's menu, between what is left",
			[],
			["undo", "export"],
			["undo", "---", "export"],
		],
		[
			"the selection's menu, at both ends and side by side",
			["rect-1"],
			["deselectAll", "ungroup"],
			["deselectAll", "---", "ungroup"],
		],
	])(
		"draws no separator with nothing to separate: %s",
		(_name, selectedObjectIds, commandIds, expectedRows) => {
			const registries = createCanvasRegistries({ commands: commandIds });

			expect(readRows(renderMenu(selectedObjectIds, { registries }))).toEqual(
				expectedRows,
			);
		},
	);

	it("is a menu target as a whole, so a press between its items stays with it", () => {
		const menu = renderMenu([]).firstElementChild as HTMLElement;

		expect(menu.dataset.kind).toBe("menu");
		expect(menu.dataset.id).toBe("context-menu");
		expect(menu.dataset.action).toBeUndefined();
	});
});
