// @vitest-environment jsdom

import type { RichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { RichTextContent } from "../RichTextContent";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let unmount: (() => void) | null = null;

afterEach(() => {
	unmount?.();
	unmount = null;
});

/** Renders `text` into a div of its own and returns the div. */
const renderContent = (text: RichText): HTMLDivElement => {
	const container = document.createElement("div");
	const root = createRoot(container);
	act(() => root.render(<RichTextContent text={text} />));
	unmount = () => act(() => root.unmount());
	return container;
};

describe("RichTextContent", () => {
	it("puts a break right after a plain body ending in a newline", () => {
		const container = renderContent("R\n");

		expect(Array.from(container.childNodes, (node) => node.nodeName)).toEqual([
			"#text",
			"BR",
		]);
		expect(container.textContent).toBe("R\n");
	});

	it("puts the break inside the last run's span in the run form", () => {
		const container = renderContent([
			{ text: "a" },
			{ text: "R\n", fontSize: 40 },
		]);

		const spans = container.querySelectorAll("span");
		expect(container.childNodes.length).toBe(2);
		expect(spans[0].querySelector("br")).toBeNull();
		expect(spans[1].lastChild?.nodeName).toBe("BR");
		expect(container.querySelectorAll("br").length).toBe(1);
		expect(spans[1].textContent).toBe("R\n");
	});

	it("draws no break for a body not ending in a newline, nor for an empty one", () => {
		for (const text of ["R\na", [{ text: "R\n" }, { text: "a" }], "", []]) {
			expect(renderContent(text).querySelector("br")).toBeNull();
			unmount?.();
		}
	});
});
