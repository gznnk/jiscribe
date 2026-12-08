// @vitest-environment jsdom

import { ConnectorFeatures } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { RectFeatures } from "@jiscribe/doc/model/objects/primitives/RectDoc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { defaultCanvasRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { readSelectionStyle } from "../../../../../style/walk/readSelectionStyle";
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
const renderedActions = (canvasState: CanvasControllerState): string[] => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<SelectionStyleReaderContext.Provider
				value={(kind) =>
					readSelectionStyle(canvasState, kind, defaultCanvasRegistries)
				}
			>
				<TextFormatItem
					canvasState={canvasState}
					onStyleIntent={vi.fn()}
					onTransformUpdate={vi.fn()}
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

describe("TextFormatItem", () => {
	it("draws all four formats for a shape whose text takes them", () => {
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
		]);
	});

	it("draws all four formats for a connector's label, which takes every one", () => {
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
		]);
	});
});
