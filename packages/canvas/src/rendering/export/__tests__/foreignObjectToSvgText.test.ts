// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import { foreignObjectToSvgText } from "../foreignObjectToSvgText";

const SVG_NS = "http://www.w3.org/2000/svg";
const XHTML_NS = "http://www.w3.org/1999/xhtml";

/**
 * jsdom has no 2D context. The conversion reads only the line box's font
 * metrics off this one; a line's width (`textLength`) comes from the doc
 * layer's own measurement instead.
 */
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
	wrapperStyle = "align-items: center",
): Element => {
	const svg = document.createElementNS(SVG_NS, "svg");
	const foreignObject = document.createElementNS(SVG_NS, "foreignObject");
	foreignObject.setAttribute("width", "200");
	foreignObject.setAttribute("height", "40");
	const wrapper = document.createElementNS(XHTML_NS, "div");
	wrapper.setAttribute("style", wrapperStyle);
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

/** Each exported line of a body, top to bottom: its text and the width it is pinned to. */
const exportedLines = (
	text: string,
): { text: string | null; textLength: number }[] => {
	const foreignObject = mountOverlay("font-size: 16px", [{ text, style: "" }]);
	const group = foreignObjectToSvgText(
		foreignObject,
		foreignObject.cloneNode(true) as Element,
		measureContext,
	);
	return Array.from(group?.querySelectorAll("text > tspan") ?? []).map(
		(tspan) => ({
			text: tspan.textContent,
			textLength: Number(tspan.getAttribute("textLength")),
		}),
	);
};

/** The baseline y of the one exported line of a box whose wrapper is given `alignItems`. */
const baselineOf = (alignItems: string): number => {
	const foreignObject = mountOverlay(
		"",
		[{ text: "aligned", style: "" }],
		`display: flex; align-items: ${alignItems}`,
	);
	const group = foreignObjectToSvgText(
		foreignObject,
		foreignObject.cloneNode(true) as Element,
		measureContext,
	);
	return Number(group?.querySelector("tspan")?.getAttribute("y"));
};

afterEach(() => {
	document.body.innerHTML = "";
	vi.unstubAllGlobals();
});

describe("foreignObjectToSvgText vertical placement", () => {
	it("places the text by the align-items the wrapper was given, whatever name it computes to", () => {
		// Chrome 158 computes flex-start / flex-end under these names.
		const computedNames: Record<string, string> = {
			"flex-start": "flow-start",
			"flex-end": "flow-end",
		};
		const readComputedStyle = getComputedStyle;
		vi.stubGlobal("getComputedStyle", (element: Element) => {
			const computed = readComputedStyle(element);
			return new Proxy(computed, {
				get: (target, key) => {
					const value: unknown = Reflect.get(target, key, target);
					if (key === "alignItems" && typeof value === "string") {
						return computedNames[value] ?? value;
					}
					return typeof value === "function" ? value.bind(target) : value;
				},
			});
		});

		const top = baselineOf("flex-start");
		const middle = baselineOf("center");
		const bottom = baselineOf("flex-end");
		expect(top).toBeLessThan(middle);
		expect(middle).toBeLessThan(bottom);
	});

	it("refuses a box whose align-items the canvas does not write, rather than exporting it in the middle", () => {
		expect(() => baselineOf("baseline")).toThrow(/align-items is "baseline"/);
	});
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
		const [cutByWrap, endedByNewline, last] = exportedLines(
			`${word}  ${word}  \n${word}`,
		);
		expect(cutByWrap.text).toBe(word);
		expect(endedByNewline.text).toBe(`${word}  `);
		// The pinned width follows the text: the cut line is as wide as the bare
		// word, the line keeping its spaces wider by them.
		expect(last.textLength).toBeGreaterThan(0);
		expect(cutByWrap.textLength).toBe(last.textLength);
		expect(endedByNewline.textLength).toBeGreaterThan(last.textLength);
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
