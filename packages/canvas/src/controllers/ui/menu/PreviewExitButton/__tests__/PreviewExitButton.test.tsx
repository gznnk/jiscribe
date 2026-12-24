// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { PreviewExitButton } from "../PreviewExitButton";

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

const renderExit = (): HTMLElement => {
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	act(() => {
		root.render(<PreviewExitButton />);
	});
	return container;
};

describe("PreviewExitButton", () => {
	it("is one button named after leaving, carrying its own menu target and the togglePreview action", () => {
		const container = renderExit();
		expect(container.childElementCount).toBe(1);
		const button = container.firstElementChild;
		expect(button?.tagName).toBe("BUTTON");
		expect(button?.hasAttribute("aria-pressed")).toBe(false);
		expect(button?.getAttribute("data-kind")).toBe("menu");
		expect(button?.getAttribute("data-id")).toBe("preview-exit");
		expect(button?.getAttribute("data-action")).toBe("command:togglePreview");
		expect(button?.getAttribute("title")).toBe("Exit preview");
		expect(button?.getAttribute("aria-label")).toBe("Exit preview");
		// The button resolves its own target: nothing inside carries another.
		expect(
			container.querySelectorAll("[data-kind], [data-action]"),
		).toHaveLength(1);
	});
});
