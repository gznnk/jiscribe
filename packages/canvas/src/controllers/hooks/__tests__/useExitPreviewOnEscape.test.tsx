// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasAction } from "../../reducer/CanvasActions";
import { useExitPreviewOnEscape } from "../useExitPreviewOnEscape";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const unmounts: (() => void)[] = [];

afterEach(() => {
	unmounts.splice(0).forEach((unmount) => unmount());
	document.body.innerHTML = "";
});

/** Mounts the hook on a root holding a focusable child, the way the canvas root holds the viewport. */
const mountOnRoot = (
	isActive: boolean,
	isPressHeld: () => boolean = () => false,
) => {
	const rootElement = document.createElement("div");
	const childElement = document.createElement("button");
	rootElement.appendChild(childElement);
	document.body.appendChild(rootElement);
	const dispatch = vi.fn<(action: CanvasAction) => void>();
	const rootListener = vi.fn();
	rootElement.addEventListener("keydown", rootListener);

	const Probe = () => {
		useExitPreviewOnEscape(
			{ current: rootElement },
			isActive,
			dispatch,
			isPressHeld,
		);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	act(() => root.render(<Probe />));
	unmounts.push(() => act(() => root.unmount()));

	const pressInChild = (init: KeyboardEventInit) => {
		const event = new KeyboardEvent("keydown", {
			bubbles: true,
			cancelable: true,
			...init,
		});
		childElement.dispatchEvent(event);
		return event;
	};
	return { dispatch, rootListener, pressInChild };
};

describe("useExitPreviewOnEscape", () => {
	it("leaves preview on Escape and keeps the key from the canvas's shortcuts", () => {
		const { dispatch, rootListener, pressInChild } = mountOnRoot(true);
		const event = pressInChild({ key: "Escape" });
		expect(dispatch).toHaveBeenCalledWith({
			type: "COMMAND",
			commandId: "togglePreview",
		});
		expect(event.defaultPrevented).toBe(true);
		expect(rootListener).not.toHaveBeenCalled();
	});

	it("leaves an Escape that ends an IME composition alone", () => {
		const { dispatch, rootListener, pressInChild } = mountOnRoot(true);
		const event = pressInChild({ key: "Escape", isComposing: true });
		expect(dispatch).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
		expect(rootListener).toHaveBeenCalled();
	});

	it("ignores other keys", () => {
		const { dispatch, rootListener, pressInChild } = mountOnRoot(true);
		pressInChild({ key: "a" });
		expect(dispatch).not.toHaveBeenCalled();
		expect(rootListener).toHaveBeenCalled();
	});

	it("keeps Escape from the shortcuts without leaving preview while a press is held", () => {
		const { dispatch, rootListener, pressInChild } = mountOnRoot(
			true,
			() => true,
		);
		const stopImmediatePropagation = vi.spyOn(
			KeyboardEvent.prototype,
			"stopImmediatePropagation",
		);
		const event = pressInChild({ key: "Escape" });
		expect(dispatch).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(true);
		expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);
		expect(rootListener).not.toHaveBeenCalled();
		stopImmediatePropagation.mockRestore();
	});

	/** Inactive covers the host's preview, an open modal and a drag under way alike. */
	it("listens to nothing while inactive, letting the key through", () => {
		const { dispatch, rootListener, pressInChild } = mountOnRoot(false);
		const event = pressInChild({ key: "Escape" });
		expect(dispatch).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
		expect(rootListener).toHaveBeenCalled();
	});
});
