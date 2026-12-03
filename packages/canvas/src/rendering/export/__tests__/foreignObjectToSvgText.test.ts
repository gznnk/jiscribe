// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";

import { foreignObjectToSvgText } from "../foreignObjectToSvgText";

const SVG_NS = "http://www.w3.org/2000/svg";
const XHTML_NS = "http://www.w3.org/1999/xhtml";

/** jsdom has no 2D context; nothing here asserts on the measured widths. */
const measureContext = {
	measureText: () => ({ width: 0 }),
} as unknown as CanvasRenderingContext2D;

/**
 * A text overlay's foreignObject (`foreignObject > wrapper > content`) whose
 * content carries `contentStyle` and draws one span per entry of `runStyles`.
 */
const mountOverlay = (
	contentStyle: string,
	runs: { text: string; style: string }[],
): Element => {
	const svg = document.createElementNS(SVG_NS, "svg");
	const foreignObject = document.createElementNS(SVG_NS, "foreignObject");
	foreignObject.setAttribute("width", "200");
	foreignObject.setAttribute("height", "40");
	const wrapper = document.createElementNS(XHTML_NS, "div");
	const content = document.createElementNS(XHTML_NS, "div");
	content.setAttribute("style", contentStyle);
	for (const run of runs) {
		const span = document.createElementNS(XHTML_NS, "span");
		span.setAttribute("style", run.style);
		span.textContent = run.text;
		content.append(span);
	}
	wrapper.append(content);
	foreignObject.append(wrapper);
	svg.append(foreignObject);
	document.body.append(svg);
	return foreignObject;
};

/** The text-decoration of each run's `<tspan>`, keyed by its text (null when it inherits). */
const runDecorations = (
	contentStyle: string,
	runs: { text: string; style: string }[],
): Record<string, string | null> => {
	const foreignObject = mountOverlay(contentStyle, runs);
	const group = foreignObjectToSvgText(
		foreignObject,
		foreignObject.cloneNode(true) as Element,
		measureContext,
	);
	const decorations: Record<string, string | null> = {};
	for (const tspan of Array.from(
		group?.querySelectorAll("tspan tspan") ?? [],
	)) {
		decorations[tspan.textContent ?? ""] =
			tspan.getAttribute("text-decoration");
	}
	return decorations;
};

/** The text of each exported line, top to bottom, of a body too wide for one line of the box. */
const lineTexts = (text: string): (string | null)[] => {
	const foreignObject = mountOverlay("font-size: 16px", [{ text, style: "" }]);
	const group = foreignObjectToSvgText(
		foreignObject,
		foreignObject.cloneNode(true) as Element,
		measureContext,
	);
	return Array.from(group?.querySelectorAll("text > tspan") ?? []).map(
		(tspan) => tspan.textContent,
	);
};

afterEach(() => {
	document.body.innerHTML = "";
});

describe("foreignObjectToSvgText whitespace", () => {
	it("keeps the spaces a line opens with, which SVG would drop by default", () => {
		const foreignObject = mountOverlay("", [
			{ text: "    indented", style: "" },
		]);
		const group = foreignObjectToSvgText(
			foreignObject,
			foreignObject.cloneNode(true) as Element,
			measureContext,
		);
		expect(group?.querySelector("text")?.getAttribute("xml:space")).toBe(
			"preserve",
		);
	});

	it("leaves out the spaces a wrap broke behind, and keeps those before a newline", () => {
		const word = "wwwwwwwwwwwwwwwwwwww";
		expect(lineTexts(`${word}  ${word}  \n${word}`)).toEqual([
			word,
			`${word}  `,
			word,
		]);
	});
});

describe("foreignObjectToSvgText run decoration", () => {
	it("keeps the box's underline on a run that sets no decoration of its own", () => {
		expect(
			runDecorations("text-decoration-line: underline", [
				{ text: "Payment", style: "font-weight: 700" },
				{ text: " failed", style: "" },
			]),
		).toEqual({ Payment: null, " failed": null });
	});

	it("adds a run's own line to the box's rather than replacing it", () => {
		expect(
			runDecorations("text-decoration-line: underline", [
				{ text: "Payment", style: "text-decoration-line: line-through" },
				{ text: " failed", style: "" },
			]),
		).toEqual({ Payment: "underline line-through", " failed": null });
	});
});
