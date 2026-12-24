// @vitest-environment jsdom

import type { TextSlotContent } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../../../../../CanvasTypes";
import { defaultCanvasRegistries } from "../../../../../../registries/createCanvasRegistries";
import {
	connectorOf,
	editingStateOf,
	stateOf,
	textRectOf,
} from "../../../../../../style/__tests__/support/styleFixtures";
import { readSelectionStyle } from "../../../../../../style/walk/readSelectionStyle";
import { SelectionStyleReaderContext } from "../../../../SelectionStyleReaderContext";
import { TextFormatMenu } from "../TextFormatMenu";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const URL = "https://example.com/";

const withOverrides = (
	state: CanvasControllerState,
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState => ({
	...state,
	objectMenuOpenId: null,
	linkFieldFocusRequest: null,
	...overrides,
});

const rectState = (
	text: TextSlotContent,
	overrides?: Partial<CanvasControllerState>,
): CanvasControllerState =>
	withOverrides(
		stateOf(["a"], { a: textRectOf("a", { body: { text } }) }),
		overrides,
	);

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const onSectionClose = vi.fn();
const onLinkFieldFocus = vi.fn();

/** Renders the item for `canvasState`, under the reader the ObjectMenu provides. */
const render = (canvasState: CanvasControllerState): HTMLDivElement => {
	if (!container) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root;
	act(() => {
		mounted?.render(
			<SelectionStyleReaderContext.Provider
				value={(kind) =>
					readSelectionStyle(canvasState, kind, defaultCanvasRegistries)
				}
			>
				<TextFormatMenu
					selection={canvasState.selection}
					openSectionId={canvasState.objectMenuOpenId}
					isLinkFieldFocusRequested={canvasState.linkFieldFocusRequest !== null}
					onStyleIntent={vi.fn()}
					onSectionClose={onSectionClose}
					onLinkFieldFocus={onLinkFieldFocus}
				/>
			</SelectionStyleReaderContext.Provider>,
		);
	});
	return container;
};

const buttonActions = (rendered: HTMLElement): (string | null)[] =>
	Array.from(rendered.querySelectorAll("button[data-action]"), (button) =>
		button.getAttribute("data-action"),
	);

const linkButton = (rendered: HTMLElement): Element | null =>
	rendered.querySelector('button[title="Link"]');

/** What the highlight button's icon paints behind its letter, left to right. */
const paintedHighlights = (rendered: HTMLElement): string[] =>
	Array.from(
		rendered.querySelectorAll<SVGRectElement>('button[title="Highlight"] rect'),
		(rect) => rect.style.fill,
	).filter((fill) => fill !== "");

afterEach(() => {
	act(() => {
		root?.unmount();
	});
	container?.remove();
	container = null;
	root = null;
	vi.clearAllMocks();
});

describe("TextFormatMenu", () => {
	it("draws bold, the highlight and the link for text, and bold alone where there is no character", () => {
		expect(buttonActions(render(rectState("hello")))).toEqual([
			"command:toggleBold",
			"toggle:highlight",
			"command:editLink",
		]);
		expect(buttonActions(render(rectState("")))).toEqual([
			"command:toggleBold",
		]);
		expect(
			buttonActions(
				render(withOverrides(stateOf(["c"], { c: connectorOf("c") }))),
			),
		).toEqual(["command:toggleBold"]);
	});

	describe("the highlight", () => {
		it("opens the colors, the button's icon showing the one in place", () => {
			const rendered = render(
				rectState([{ text: "hi", highlight: "#ff0000" }], {
					objectMenuOpenId: "highlight",
				}),
			);
			expect(paintedHighlights(rendered)).toEqual(["rgb(255, 0, 0)"]);
			expect(
				rendered.querySelectorAll('[data-action^="set:highlight:"]'),
			).toHaveLength(7);
		});

		it("shows each highlight of a text that disagrees, the unhighlighted part included", () => {
			expect(
				paintedHighlights(
					render(
						rectState([
							{ text: "a", highlight: "#ff0000" },
							{ text: "b" },
							{ text: "c", highlight: "#0000ff" },
						]),
					),
				),
			).toEqual(["rgb(255, 0, 0)", "transparent", "rgb(0, 0, 255)"]);
		});
	});

	describe("the link", () => {
		it("is lit while any of the text is a link", () => {
			const isLit = (text: TextSlotContent) =>
				linkButton(render(rectState(text)))?.getAttribute("aria-pressed");
			expect(isLit("hello")).toBe("false");
			expect(isLit([{ text: "hello", link: URL }])).toBe("true");
			expect(isLit([{ text: "he", link: URL }, { text: "llo" }])).toBe("true");
		});

		it("opens through the command and closes as any other section, the field shown in between", () => {
			const closed = render(rectState([{ text: "hello", link: URL }]));
			expect(linkButton(closed)?.getAttribute("data-action")).toBe(
				"command:editLink",
			);
			expect(closed.querySelector("input")).toBeNull();

			const opened = render(
				rectState([{ text: "hello", link: URL }], { objectMenuOpenId: "link" }),
			);
			expect(linkButton(opened)?.getAttribute("data-action")).toBe(
				"toggle:link",
			);
			expect(opened.querySelector("input")?.value).toBe(URL);
			expect(document.activeElement).not.toBe(opened.querySelector("input"));
			expect(onLinkFieldFocus).not.toHaveBeenCalled();
		});

		it("hands the focus to the field on a standing request, reporting it", () => {
			const state = rectState("hello", { objectMenuOpenId: "link" });
			const rendered = render({
				...state,
				linkFieldFocusRequest: state.selection,
			});
			expect(document.activeElement).toBe(rendered.querySelector("input"));
			expect(onLinkFieldFocus).toHaveBeenCalledTimes(1);
		});
	});

	it.each([
		["highlight", "Highlight"],
		["link", "Link"],
	])(
		"closes the %s section once the text being edited is emptied",
		(sectionId, buttonTitle) => {
			const a = textRectOf("a", { body: { text: "h" } });
			const editing = (draft: string) =>
				withOverrides(editingStateOf({ a }, "a", draft), {
					objectMenuOpenId: sectionId,
				});
			render(editing("h"));
			expect(onSectionClose).not.toHaveBeenCalled();

			const emptied = render(editing(""));
			expect(
				emptied.querySelector(`button[title="${buttonTitle}"]`),
			).toBeNull();
			expect(onSectionClose).toHaveBeenCalledTimes(1);
		},
	);
});
