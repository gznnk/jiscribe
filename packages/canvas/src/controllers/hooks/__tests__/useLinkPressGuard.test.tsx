// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useLinkPressGuard } from "../useLinkPressGuard";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const unmounts: (() => void)[] = [];

afterEach(() => {
	unmounts.splice(0).forEach((unmount) => unmount());
	document.body.innerHTML = "";
});

/**
 * Mounts the hook on a focusable root holding a link, the same link on an opted-out
 * editing surface, and a plain element. The latest press reads as a drag only once
 * the pending gestures are processed, as it does while its release is queued.
 */
const mountOnRoot = ({ isDrag }: { isDrag: boolean }) => {
	const rootElement = document.createElement("div");
	rootElement.tabIndex = 0;
	rootElement.innerHTML = `
		<a id="link" href="#docs"><b id="in-link">docs</b></a>
		<div data-gesture="none"><a id="edited-link" href="#docs">docs</a></div>
		<p id="plain">docs</p>
	`;
	document.body.appendChild(rootElement);
	let hasProcessed = false;
	const processPendingGestures = vi.fn(() => {
		hasProcessed = true;
	});
	const isLatestPressDrag = () => hasProcessed && isDrag;

	const Probe = () => {
		useLinkPressGuard(
			{ current: rootElement },
			processPendingGestures,
			isLatestPressDrag,
		);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	act(() => root.render(<Probe />));
	unmounts.push(() => act(() => root.unmount()));

	/** Dispatches the event on an element: whether it was prevented, and whether the document heard of it. */
	const dispatchOn = (id: string, event: Event) => {
		const heardByDocument = vi.fn();
		document.addEventListener(event.type, heardByDocument, { once: true });
		document.getElementById(id)!.dispatchEvent(event);
		document.removeEventListener(event.type, heardByDocument);
		return {
			isPrevented: event.defaultPrevented,
			isHeard: heardByDocument.mock.calls.length > 0,
		};
	};
	return { rootElement, dispatchOn };
};

const mouseEvent = (type: string, detail = 1): MouseEvent =>
	new MouseEvent(type, { bubbles: true, cancelable: true, detail });

describe("useLinkPressGuard", () => {
	for (const type of ["click", "auxclick"]) {
		it(`keeps the ${type} a drag ends in from the link and from the host`, () => {
			const { dispatchOn } = mountOnRoot({ isDrag: true });
			expect(dispatchOn("in-link", mouseEvent(type))).toEqual({
				isPrevented: true,
				isHeard: false,
			});
		});

		it(`leaves the ${type} of a press that was no drag to the browser`, () => {
			const { dispatchOn } = mountOnRoot({ isDrag: false });
			expect(dispatchOn("in-link", mouseEvent(type))).toEqual({
				isPrevented: false,
				isHeard: true,
			});
		});
	}

	it("leaves a click no press led to alone, Enter on a focused link after a drag", () => {
		const { dispatchOn } = mountOnRoot({ isDrag: true });
		expect(dispatchOn("link", mouseEvent("click", 0)).isPrevented).toBe(false);
	});

	it("leaves the click a drag ends in alone off a link and on the editing surface", () => {
		const { dispatchOn } = mountOnRoot({ isDrag: true });
		for (const id of ["plain", "edited-link"]) {
			expect(dispatchOn(id, mouseEvent("click"))).toEqual({
				isPrevented: false,
				isHeard: true,
			});
		}
	});

	it("starts no native drag from a link, and leaves any other", () => {
		const { dispatchOn } = mountOnRoot({ isDrag: false });
		const dragStart = () =>
			new Event("dragstart", { bubbles: true, cancelable: true });
		expect(dispatchOn("in-link", dragStart()).isPrevented).toBe(true);
		expect(dispatchOn("edited-link", dragStart()).isPrevented).toBe(false);
		expect(dispatchOn("plain", dragStart()).isPrevented).toBe(false);
	});
});
