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
 * content carries `contentStyle` and draws one span per entry of `runs`, its text
 * in an `<a>` where the entry has an `href`.
 */
const mountOverlay = (
	contentStyle: string,
	runs: { text: string; style: string; href?: string }[],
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
		if (run.href === undefined) {
			span.textContent = run.text;
		} else {
			const anchor = document.createElementNS(XHTML_NS, "a");
			anchor.setAttribute("href", run.href);
			anchor.textContent = run.text;
			span.append(anchor);
		}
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

describe("foreignObjectToSvgText grounds", () => {
	const HIGHLIGHT = "background-color: rgb(255, 224, 138)";

	/** The width a text is laid out at, read off the line it is exported as. */
	const widthOf = (text: string): number => exportedLines(text)[0].textLength;

	/** Exports a 200 x 40 box of 16px text, 6px padded at the sides and 2px above and below. */
	const exportBox = (
		contentStyle: string,
		runs: { text: string; style: string }[],
		alignItems = "center",
	): { rects: Element[]; lineBaselines: number[]; group: Element } => {
		const foreignObject = mountOverlay(
			`font-size: 16px; padding: 2px 6px; ${contentStyle}`,
			runs,
			`align-items: ${alignItems}`,
		);
		const group = foreignObjectToSvgText(
			foreignObject,
			foreignObject.cloneNode(true) as Element,
			measureContext,
		);
		if (group === null) {
			throw new Error("the box exported nothing");
		}
		return {
			rects: Array.from(group.querySelectorAll("rect")),
			lineBaselines: Array.from(
				group.querySelectorAll("text > tspan"),
				(line) => Number(line.getAttribute("y")),
			),
			group,
		};
	};

	const numbersOf = (element: Element, names: string[]): number[] =>
		names.map((name) => Number(element.getAttribute(name)));

	it.each([
		["left", (_lineWidth: number) => 6],
		["center", (lineWidth: number) => 100 - lineWidth / 2],
		["right", (lineWidth: number) => 194 - lineWidth],
	])(
		"puts a run's ground behind that run in %s-aligned text",
		(textAlign, calcLineLeft) => {
			const { rects } = exportBox(`text-align: ${textAlign}`, [
				{ text: "ab ", style: "" },
				{ text: "cd", style: HIGHLIGHT },
				{ text: " ef", style: "" },
			]);

			expect(rects).toHaveLength(1);
			const [x, width] = numbersOf(rects[0], ["x", "width"]);
			const lineWidth = widthOf("ab ") + widthOf("cd") + widthOf(" ef");
			expect(x).toBeCloseTo(calcLineLeft(lineWidth) + widthOf("ab "), 5);
			expect(width).toBeCloseTo(widthOf("cd"), 5);
			expect(rects[0].getAttribute("fill")).toBe("rgb(255, 224, 138)");
			expect(rects[0].hasAttribute("rx")).toBe(false);
		},
	);

	it.each(["flex-start", "center", "flex-end"])(
		"makes the ground as tall as the font on the line's baseline, placed %s",
		(alignItems) => {
			const { rects, lineBaselines } = exportBox(
				"",
				[
					{ text: "ab", style: HIGHLIGHT },
					{ text: "cd", style: `${HIGHLIGHT}; font-size: 32px` },
				],
				alignItems,
			);

			// The metrics measureContext leaves out: 0.8 and 0.2 of the type size.
			const [small, large] = rects.map((rect) =>
				numbersOf(rect, ["y", "height"]),
			);
			expect(small[0]).toBeCloseTo(lineBaselines[0] - 16 * 0.8, 5);
			expect(small[1]).toBeCloseTo(16, 5);
			expect(large[0]).toBeCloseTo(lineBaselines[0] - 32 * 0.8, 5);
			expect(large[1]).toBeCloseTo(32, 5);
		},
	);

	it("draws one ground per line a run is wrapped over, the hanging space on it", () => {
		const word = "wwwwwwwwwwww";
		const { rects, lineBaselines } = exportBox("text-align: center", [
			{ text: `${word} ${word}`, style: HIGHLIGHT },
		]);

		expect(rects).toHaveLength(2);
		expect(lineBaselines[1]).toBeGreaterThan(lineBaselines[0]);
		const [first, second] = rects.map((rect) =>
			numbersOf(rect, ["x", "y", "width"]),
		);
		// Aligned by the word, the space the break fell behind hanging past it.
		expect(first[0]).toBeCloseTo(100 - widthOf(word) / 2, 5);
		expect(first[2]).toBeCloseTo(widthOf(`${word} `), 5);
		expect(second[0]).toBeCloseTo(first[0], 5);
		expect(second[2]).toBeCloseTo(widthOf(word), 5);
		expect(second[1] - first[1]).toBeCloseTo(
			lineBaselines[1] - lineBaselines[0],
			5,
		);
	});

	it("cuts a ground off at the box's right edge, as the overlay does its hanging spaces", () => {
		const word = "wwwwwwwwwwww";
		const { rects } = exportBox("text-align: left", [
			{ text: `${word}${" ".repeat(60)}${word}`, style: HIGHLIGHT },
		]);

		const [x, width] = numbersOf(rects[0], ["x", "width"]);
		expect(x + width).toBe(200);
	});

	it("rounds the ground of inline code, writing a color(srgb …) as rgb() and an opacity", () => {
		// The form Chrome computes color-mix() to.
		const { rects } = exportBox("", [
			{
				text: "npm",
				style:
					"background-color: color(srgb 0 0 0 / 0.1); border-top-left-radius: 3px",
			},
		]);

		expect(rects).toHaveLength(1);
		expect(rects[0].getAttribute("fill")).toBe("rgb(0, 0, 0)");
		expect(rects[0].getAttribute("fill-opacity")).toBe("0.1");
		expect(rects[0].getAttribute("rx")).toBe("3");
		expect(rects[0].getAttribute("ry")).toBe("3");
	});

	it("draws the grounds before the text, and none for a text without one", () => {
		const { group } = exportBox("", [{ text: "ab", style: HIGHLIGHT }]);
		expect(Array.from(group.children, (child) => child.tagName)).toEqual([
			"rect",
			"text",
		]);
		expect(exportBox("", [{ text: "ab", style: "" }]).rects).toEqual([]);
	});
});

describe("foreignObjectToSvgText links", () => {
	/** The exported `<a>` elements of a body. */
	const exportedAnchors = (
		runs: { text: string; style: string; href?: string }[],
		contentStyle = "",
	): Element[] => {
		const foreignObject = mountOverlay(contentStyle, runs);
		const group = foreignObjectToSvgText(
			foreignObject,
			foreignObject.cloneNode(true) as Element,
			measureContext,
		);
		return Array.from(group?.querySelectorAll("a") ?? []);
	};

	it("wraps the run's tspan in an <a> opening in a new tab, underlined", () => {
		const [anchor] = exportedAnchors([
			{ text: "docs", style: "", href: "https://example.com/" },
		]);

		expect(anchor.namespaceURI).toBe(SVG_NS);
		expect(anchor.parentElement?.tagName).toBe("tspan");
		expect(anchor.getAttribute("href")).toBe("https://example.com/");
		expect(anchor.getAttribute("target")).toBe("_blank");
		expect(anchor.getAttribute("rel")).toBe("noopener noreferrer");
		expect(anchor.firstElementChild?.textContent).toBe("docs");
		expect(anchor.firstElementChild?.getAttribute("text-decoration")).toBe(
			"underline",
		);
	});

	it("underlines a link beside the line its run draws", () => {
		const [anchor] = exportedAnchors([
			{
				text: "docs",
				style: "text-decoration-line: line-through",
				href: "https://example.com/",
			},
		]);
		expect(anchor.firstElementChild?.getAttribute("text-decoration")).toBe(
			"line-through underline",
		);
	});

	it("wraps a link once per line it is wrapped over", () => {
		const word = "wwwwwwwwwwwwwwwwwwww";
		expect(
			exportedAnchors([
				{ text: `${word} ${word}`, style: "", href: "https://example.com/" },
			]).map((anchor) => anchor.textContent),
		).toEqual([word, word]);
	});

	it("draws no <a> for an address that may not be opened", () => {
		expect(
			exportedAnchors([
				{ text: "docs", style: "", href: "javascript:alert(1)" },
			]),
		).toEqual([]);
	});

	it("draws no <a> for a link in a block that is no run, a flattened Markdown body's", () => {
		const foreignObject = mountOverlay("", []);
		const block = document.createElementNS(XHTML_NS, "div");
		block.innerHTML = '<a href="https://example.com/">docs</a> and more';
		foreignObject.firstElementChild?.firstElementChild?.append(block);
		const group = foreignObjectToSvgText(
			foreignObject,
			foreignObject.cloneNode(true) as Element,
			measureContext,
		);
		expect(group?.textContent).toBe("docs and more");
		expect(group?.querySelector("a")).toBeNull();
	});
});
