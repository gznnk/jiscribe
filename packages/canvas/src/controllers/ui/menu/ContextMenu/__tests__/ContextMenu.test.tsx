// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { ContextMenuPosition } from "../../../../CanvasTypes";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import {
	createCanvasRegistries,
	createTestRegistries,
} from "../../../../registries/createCanvasRegistries";
import { ContextMenu } from "../ContextMenu";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const canvasState = createTestState({ version: 1, root: [] } as CanvasDoc);

const flowInsertPosition: ContextMenuPosition = {
	clientX: 10,
	clientY: 10,
	flowInsert: { flowId: "f", index: 0 },
};

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

/** Renders the menu and returns the `data-action` of every item, with its label. */
const renderItems = (
	position: ContextMenuPosition,
	registries: CanvasRegistries = createTestRegistries(),
): string[] => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<ContextMenu
					position={position}
					canvasState={canvasState}
					callbacks={{}}
				/>
			</CanvasRegistriesContext.Provider>,
		);
	});
	return [...container.querySelectorAll('[data-id="context-menu"]')].map(
		(element) =>
			`${element.getAttribute("data-action")} ${element.textContent}`,
	);
};

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("ContextMenu opened by a flow's insert control", () => {
	it("lists only the two things a flow takes", () => {
		expect(renderItems(flowInsertPosition)).toEqual([
			"flow-insert:text Paragraph",
			"flow-insert:figure Figure",
		]);
	});

	it("leaves out a type the canvas does not register", () => {
		const registries = createCanvasRegistries({
			objectTypes: ["flow", "text", "rect"],
		});
		expect(renderItems(flowInsertPosition, registries)).toEqual([
			"flow-insert:text Paragraph",
		]);
	});

	it("lists the commands when opened without a flow's place", () => {
		const items = renderItems({ clientX: 10, clientY: 10 });
		expect(items.some((item) => item.startsWith("command:delete "))).toBe(true);
		expect(items.some((item) => item.startsWith("flow-insert:"))).toBe(false);
	});
});
