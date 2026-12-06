// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { CanvasLocaleContext } from "../../../../../foundation/i18n/CanvasLocaleContext";
import { defaultCanvasMessages } from "../../../../../foundation/i18n/CanvasMessages";
import { CanvasMessagesContext } from "../../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesTypes";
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
	messages: CanvasMessages = defaultCanvasMessages,
	locale = "en",
): string[] => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<CanvasMessagesContext.Provider value={messages}>
					<CanvasLocaleContext.Provider value={locale}>
						<ContextMenu
							position={position}
							canvasState={canvasState}
							callbacks={{}}
						/>
					</CanvasLocaleContext.Provider>
				</CanvasMessagesContext.Provider>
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
			"command:insertFlowParagraph Paragraph",
			"command:insertFlowFigure Figure",
		]);
	});

	it("words the items in the canvas's locale", () => {
		expect(renderItems(flowInsertPosition, undefined, undefined, "ja")).toEqual(
			["command:insertFlowParagraph 段落", "command:insertFlowFigure 図"],
		);
	});

	it("takes a host's wording for an item from commandLabels", () => {
		const messages: CanvasMessages = {
			...defaultCanvasMessages,
			commandLabels: { insertFlowParagraph: "Text block" },
		};
		expect(renderItems(flowInsertPosition, undefined, messages)).toEqual([
			"command:insertFlowParagraph Text block",
			"command:insertFlowFigure Figure",
		]);
	});

	it("leaves out a type the canvas does not register", () => {
		const registries = createCanvasRegistries({
			objectTypes: ["flow", "text", "rect"],
		});
		expect(renderItems(flowInsertPosition, registries)).toEqual([
			"command:insertFlowParagraph Paragraph",
		]);
	});

	it("leaves out a type whose command the canvas does not register", () => {
		const registries = createCanvasRegistries({
			commands: ["insertFlowFigure", "delete"],
		});
		expect(renderItems(flowInsertPosition, registries)).toEqual([
			"command:insertFlowFigure Figure",
		]);
	});

	it("lists nothing on a canvas registering neither command", () => {
		const registries = createCanvasRegistries({ commands: ["delete"] });
		expect(renderItems(flowInsertPosition, registries)).toEqual([]);
	});

	it("lists the commands when opened without a flow's place", () => {
		const items = renderItems({ clientX: 10, clientY: 10 });
		expect(items.some((item) => item.startsWith("command:delete "))).toBe(true);
		expect(items.some((item) => item.startsWith("command:insertFlow"))).toBe(
			false,
		);
	});
});
