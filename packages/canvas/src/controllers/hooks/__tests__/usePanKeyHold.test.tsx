// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasGestureHandling } from "../../CanvasGestureHandling";
import type { CanvasAction } from "../../reducer/CanvasActions";
import { usePanKeyHold } from "../usePanKeyHold";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const unmounts: (() => void)[] = [];

afterEach(() => {
	unmounts.splice(0).forEach((unmount) => unmount());
	document.body.innerHTML = "";
});

const RAISE: CanvasAction = { type: "SET_PAN_KEY_HELD", isHeld: true };
const LOWER: CanvasAction = { type: "SET_PAN_KEY_HELD", isHeld: false };

/**
 * Mounts the hook on a canvas root, with `focusedElement` placed inside it
 * (under `wrapperAttributes` when given) and a focusable element outside it.
 */
const mountOnRoot = ({
	focusedElement = document.createElement("div"),
	wrapperAttributes = {},
	gestureHandling = "greedy",
	listenerBefore,
}: {
	focusedElement?: HTMLElement;
	wrapperAttributes?: Record<string, string>;
	gestureHandling?: CanvasGestureHandling;
	/** A keydown listener attached to the root ahead of the hook's, as useKeyboardShortcuts' is. */
	listenerBefore?: (event: KeyboardEvent) => void;
} = {}) => {
	const rootElement = document.createElement("div");
	rootElement.tabIndex = 0;
	const wrapperElement = document.createElement("div");
	for (const [name, value] of Object.entries(wrapperAttributes)) {
		wrapperElement.setAttribute(name, value);
	}
	wrapperElement.appendChild(focusedElement);
	rootElement.appendChild(wrapperElement);
	const outsideElement = document.createElement("button");
	document.body.append(rootElement, outsideElement);
	if (listenerBefore) {
		rootElement.addEventListener("keydown", listenerBefore);
	}
	const dispatch = vi.fn<(action: CanvasAction) => void>();
	const processPendingGestures = vi.fn();

	const Probe = () => {
		usePanKeyHold(
			{ current: rootElement },
			gestureHandling,
			dispatch,
			processPendingGestures,
		);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	act(() => root.render(<Probe />));
	unmounts.push(() => act(() => root.unmount()));

	const pressSpace = (init: KeyboardEventInit = {}) => {
		const event = new KeyboardEvent("keydown", {
			code: "Space",
			key: " ",
			bubbles: true,
			cancelable: true,
			...init,
		});
		focusedElement.dispatchEvent(event);
		return event;
	};
	const releaseSpace = () => {
		window.dispatchEvent(
			new KeyboardEvent("keyup", { code: "Space", key: " " }),
		);
	};
	return {
		dispatch,
		processPendingGestures,
		rootElement,
		focusedElement,
		outsideElement,
		pressSpace,
		releaseSpace,
	};
};

/** A div jsdom reports as editable; it does not implement isContentEditable itself. */
const createEditableElement = (): HTMLElement => {
	const editableElement = document.createElement("div");
	editableElement.contentEditable = "true";
	Object.defineProperty(editableElement, "isContentEditable", { value: true });
	return editableElement;
};

describe("usePanKeyHold", () => {
	it("raises on Space after draining the pending gestures, keeping the page from scrolling", () => {
		const { dispatch, processPendingGestures, pressSpace } = mountOnRoot();

		const event = pressSpace();

		expect(dispatch).toHaveBeenCalledExactlyOnceWith(RAISE);
		expect(processPendingGestures).toHaveBeenCalledOnce();
		expect(processPendingGestures.mock.invocationCallOrder[0]).toBeLessThan(
			dispatch.mock.invocationCallOrder[0],
		);
		expect(event.defaultPrevented).toBe(true);
	});

	it("does not dispatch again on a key repeat, but still keeps it from the page", () => {
		const { dispatch, pressSpace } = mountOnRoot();

		pressSpace();
		const repeat = pressSpace({ repeat: true });

		expect(dispatch).toHaveBeenCalledOnce();
		expect(repeat.defaultPrevented).toBe(true);
	});

	it("ignores other keys", () => {
		const { dispatch, pressSpace } = mountOnRoot();

		pressSpace({ code: "KeyA", key: "a" });

		expect(dispatch).not.toHaveBeenCalled();
	});

	it.each([
		["an input", () => document.createElement("input")],
		["a textarea", () => document.createElement("textarea")],
		["a select", () => document.createElement("select")],
		["an editable surface", createEditableElement],
	])("leaves Space to %s", (_label, createElement) => {
		const { dispatch, pressSpace } = mountOnRoot({
			focusedElement: createElement(),
		});

		const event = pressSpace();

		expect(dispatch).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it("leaves Space to an element opted out of gestures", () => {
		const { dispatch, pressSpace } = mountOnRoot({
			focusedElement: document.createElement("button"),
			wrapperAttributes: { "data-gesture": "none" },
		});

		const event = pressSpace();

		expect(dispatch).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it.each([
		["a menu's button", { "data-kind": "menu" }],
		[
			"a button in the stencil bar",
			{ "data-kind": "menu", "data-gesture": "native-wheel" },
		],
		[
			"a button in a dialog",
			{ "data-kind": "menu", role: "dialog", "data-gesture": "native-pointer" },
		],
	])("takes Space from %s left focused by a click", (_label, attributes) => {
		const { dispatch, pressSpace } = mountOnRoot({
			focusedElement: document.createElement("button"),
			wrapperAttributes: attributes,
		});

		const event = pressSpace();

		expect(dispatch).toHaveBeenCalledExactlyOnceWith(RAISE);
		expect(event.defaultPrevented).toBe(true);
	});

	it.each([
		["Ctrl", { ctrlKey: true }],
		["Meta", { metaKey: true }],
		["Alt", { altKey: true }],
		["Shift", { shiftKey: true }],
		["an IME composing", { isComposing: true }],
	])("leaves Space alone with %s", (_label, init) => {
		const { dispatch, pressSpace } = mountOnRoot();

		const event = pressSpace(init);

		expect(dispatch).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it("leaves Space to the page under cooperative gesture handling", () => {
		const { dispatch, pressSpace } = mountOnRoot({
			gestureHandling: "cooperative",
		});

		const event = pressSpace();

		expect(dispatch).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it("leaves Space to a command that took it first", () => {
		const { dispatch, pressSpace } = mountOnRoot({
			listenerBefore: (event) => event.preventDefault(),
		});

		pressSpace();

		expect(dispatch).not.toHaveBeenCalled();
	});

	it("lowers on Space's keyup, once", () => {
		const { dispatch, pressSpace, releaseSpace } = mountOnRoot();

		pressSpace();
		releaseSpace();
		releaseSpace();

		expect(dispatch.mock.calls).toEqual([[RAISE], [LOWER]]);
	});

	it("dispatches nothing on a Space keyup it never raised for", () => {
		const { dispatch, releaseSpace } = mountOnRoot();

		releaseSpace();

		expect(dispatch).not.toHaveBeenCalled();
	});

	it("lowers when the window loses focus", () => {
		const { dispatch, pressSpace } = mountOnRoot();

		pressSpace();
		window.dispatchEvent(new FocusEvent("blur"));

		expect(dispatch).toHaveBeenLastCalledWith(LOWER);
	});

	it("lowers when focus moves outside the root", () => {
		const { dispatch, pressSpace, focusedElement, outsideElement } =
			mountOnRoot();

		pressSpace();
		focusedElement.dispatchEvent(
			new FocusEvent("focusout", {
				bubbles: true,
				relatedTarget: outsideElement,
			}),
		);

		expect(dispatch).toHaveBeenLastCalledWith(LOWER);
	});

	it("stays raised when focus moves inside the root or falls with an unmounted element", () => {
		const { dispatch, pressSpace, focusedElement, rootElement } = mountOnRoot();

		pressSpace();
		focusedElement.dispatchEvent(
			new FocusEvent("focusout", { bubbles: true, relatedTarget: rootElement }),
		);
		focusedElement.dispatchEvent(
			new FocusEvent("focusout", { bubbles: true, relatedTarget: null }),
		);

		expect(dispatch).toHaveBeenCalledExactlyOnceWith(RAISE);
	});
});
