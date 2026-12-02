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

afterEach(() => {
	document.body.innerHTML = "";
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
