// @vitest-environment jsdom

import { ConnectorFeatures, RectFeatures } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultCanvasMessages as messages } from "../../../../../../foundation/i18n/CanvasMessages";
import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { defaultCanvasRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import {
	registriesOf,
	sourceRectOf,
} from "../../../../../style/__tests__/support/styleFixtures";
import { HIGHLIGHT_PRESET_COLORS } from "../../../../../style/highlightPresetColors";
import { readSelectionStyle } from "../../../../../style/walk/readSelectionStyle";
import type { StyleIntentRegistries } from "../../../../../style/walk/StyleIntentRegistries";
import { SelectionStyleReaderContext } from "../../../SelectionStyleReaderContext";
import { TextFormatItem } from "../TextItems";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const stateOf = (selected: ObjectState): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		selection: selectionOf([selected.id]),
		objects: { [selected.id]: selected },
	}) as unknown as CanvasControllerState;

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

/** Renders the row for `canvasState` under the reader the sidebar provides, and names the actions of the buttons drawn. */
const renderedActions = (
	canvasState: CanvasControllerState,
	registries: StyleIntentRegistries = defaultCanvasRegistries,
): string[] => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<SelectionStyleReaderContext.Provider
				value={(kind) => readSelectionStyle(canvasState, kind, registries)}
			>
				<TextFormatItem
					selection={canvasState.selection}
					isLinkFieldFocusRequested={false}
					onStyleIntent={vi.fn()}
					onLinkFieldFocus={vi.fn()}
				/>
			</SelectionStyleReaderContext.Provider>,
		);
	});
	return [...container.querySelectorAll("[data-action]")].map(
		(button) => button.getAttribute("data-action") ?? "",
	);
};

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	container = null;
	root = null;
});

/** The highlight row's actions, its last one taking the highlight off. */
const HIGHLIGHT_ACTIONS = [
	...HIGHLIGHT_PRESET_COLORS.map(({ value }) => `set:highlight:${value}`),
	"set:highlight:",
];

describe("TextFormatItem", () => {
	it("draws every format and the highlights for a shape whose text takes them", () => {
		const rect = {
			id: "r",
			type: "rect",
			features: RectFeatures,
			text: { body: { text: "hello" } },
		} as unknown as ObjectState;

		expect(renderedActions(stateOf(rect))).toEqual([
			"command:toggleBold",
			"command:toggleItalic",
			"command:toggleUnderline",
			"command:toggleStrikethrough",
			"command:toggleCode",
			...HIGHLIGHT_ACTIONS,
		]);
	});

	it("draws every format and the highlights for a connector's label, which takes every one", () => {
		const connector = {
			id: "c",
			type: "connector",
			features: ConnectorFeatures,
			points: [],
			text: { label: { text: "Yes" } },
		} as unknown as ObjectState;

		expect(renderedActions(stateOf(connector))).toEqual([
			"command:toggleBold",
			"command:toggleItalic",
			"command:toggleUnderline",
			"command:toggleStrikethrough",
			"command:toggleCode",
			...HIGHLIGHT_ACTIONS,
		]);
	});

	it("leaves out the inline code, the highlight and the link while there is no character to mark", () => {
		const blank = {
			id: "r",
			type: "rect",
			features: RectFeatures,
			text: { body: { text: "" } },
		} as unknown as ObjectState;

		expect(renderedActions(stateOf(blank))).toEqual([
			"command:toggleBold",
			"command:toggleItalic",
			"command:toggleUnderline",
			"command:toggleStrikethrough",
		]);
		expect(container?.textContent).toContain(messages.propertyPanelRowStyle);
		expect(container?.textContent).not.toContain(messages.menuHighlight);
		expect(container?.textContent).not.toContain(messages.menuLink);
	});

	it("draws no row at all for a source-language body", () => {
		const source = sourceRectOf("s", { body: { text: "# Title" } });

		expect(renderedActions(stateOf(source), registriesOf())).toEqual([]);
		expect(container?.textContent).toBe("");
	});
});
