// @vitest-environment jsdom

import type { RichText } from "@jiscribe/doc";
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

	it("draws a linked run in an <a> of its own inside the run's span, opening in a new tab", () => {
		const container = renderContent([
			{ text: "see " },
			{ text: "docs", link: "https://example.com/", fontWeight: "bold" },
		]);

		const anchor = container.querySelector("a");
		expect(anchor?.textContent).toBe("docs");
		expect(anchor?.parentElement?.style.fontWeight).toBe("bold");
		expect(anchor?.getAttribute("href")).toBe("https://example.com/");
		expect(anchor?.getAttribute("target")).toBe("_blank");
		expect(anchor?.getAttribute("rel")).toBe("noopener noreferrer");
		expect(anchor?.getAttribute("draggable")).toBe("false");
		expect(anchor?.getAttribute("tabindex")).toBe("-1");
		// Underlined, in the color and the font of the text it sits in.
		expect(anchor?.style.textDecoration).toBe("underline");
		expect(anchor?.style.color).toBe("inherit");
		expect(anchor?.style.font).toBe("inherit");
	});

	it("draws a link that may not be opened as text alone", () => {
		for (const link of ["javascript:alert(1)", "/settings", "https:settings"]) {
			const container = renderContent([{ text: "docs", link }]);

			expect(container.querySelector("a")).toBeNull();
			expect(container.textContent).toBe("docs");
			unmount?.();
		}
	});

	it("puts the break of a body ending in a newline outside its link", () => {
		const container = renderContent([
			{ text: "docs\n", link: "https://example.com/" },
		]);

		const span = container.querySelector("span");
		expect(Array.from(span?.childNodes ?? [], (node) => node.nodeName)).toEqual(
			["A", "BR"],
		);
	});
});
