// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";

import {
	connectorLabelToSvgGroup,
	isConnectorLabelForeignObject,
} from "../foreignObjectToSvgText";

const SVG_NS = "http://www.w3.org/2000/svg";
const XHTML_NS = "http://www.w3.org/1999/xhtml";

/** jsdom has no 2D context; nothing here asserts on the measured widths. */
const measureContext = {
	measureText: () => ({ width: 0 }),
} as unknown as CanvasRenderingContext2D;

/**
 * A connector label's foreignObject in the ConnectorLabel DOM (`foreignObject >
 * LabelBox > LabelTextBlock > content`), its LabelBox carrying `boxStyle`
 * inline and its text block holding `content` as markup.
 */
const mountLabel = (boxStyle: string, content = "label"): Element => {
	const svg = document.createElementNS(SVG_NS, "svg");
	const foreignObject = document.createElementNS(SVG_NS, "foreignObject");
	foreignObject.setAttribute("width", "80");
	foreignObject.setAttribute("height", "24");
	const labelBox = document.createElementNS(XHTML_NS, "div");
	labelBox.setAttribute("style", boxStyle);
	const textBlock = document.createElementNS(XHTML_NS, "div");
	textBlock.innerHTML = content;
	labelBox.append(textBlock);
	foreignObject.append(labelBox);
	svg.append(foreignObject);
	document.body.append(svg);
	return foreignObject;
};

const convertLabel = (
	boxStyle: string,
	content?: string,
): SVGGElement | null => {
	const foreignObject = mountLabel(boxStyle, content);
	return connectorLabelToSvgGroup(
		foreignObject,
		foreignObject.cloneNode(true) as Element,
		measureContext,
	);
};

const boxRectOf = (boxStyle: string): Element | null =>
	convertLabel(boxStyle)?.querySelector("rect") ?? null;

afterEach(() => {
	document.body.innerHTML = "";
});

describe("connectorLabelToSvgGroup box rect", () => {
	// The last channel of an opaque rgb() is blue, not alpha.
	it("fills the box with an opaque background whose blue is 0", () => {
		const rect = boxRectOf("background-color: rgb(255, 255, 0)");
		expect(rect?.getAttribute("fill")).toBe("rgb(255, 255, 0)");
	});

	it("strokes the box with an opaque border whose blue is 0", () => {
		const rect = boxRectOf("border: 2px solid rgb(255, 255, 0)");
		expect(rect?.getAttribute("stroke")).toBe("rgb(255, 255, 0)");
	});

	it("draws no box for a background and border with zero alpha", () => {
		expect(
			boxRectOf(
				"background-color: rgba(255, 255, 0, 0); border: 2px solid rgba(255, 255, 0, 0)",
			),
		).toBeNull();
	});
});

describe("connectorLabelToSvgGroup text", () => {
	it("draws each run of the label in a tspan carrying what it overrides", () => {
		const text = convertLabel(
			"",
			'a <span style="font-weight: bold">b</span>',
		)?.querySelector("text");
		const runSpans = [...(text?.querySelectorAll("tspan > tspan") ?? [])];
		expect(runSpans.map((span) => span.textContent)).toEqual(["a ", "b"]);
		expect(runSpans[0].getAttribute("font-weight")).toBeNull();
		// The computed weight, as getComputedStyle reports `bold`.
		expect(runSpans[1].getAttribute("font-weight")).toBe("700");
	});

	it("draws a highlight between the label's box and its text, and a link as an <a>", () => {
		const group = convertLabel(
			"background-color: rgb(255, 255, 255); font-size: 16px; text-align: center",
			'see <span style="background-color: rgb(255, 224, 138)"><a href="https://example.com/">b</a></span>',
		);
		const children = [...(group?.children ?? [])];
		expect(children.map((child) => child.tagName)).toEqual([
			"rect",
			"rect",
			"text",
		]);
		const [box, ground] = children;
		expect(box.getAttribute("fill")).toBe("rgb(255, 255, 255)");
		expect(ground.getAttribute("fill")).toBe("rgb(255, 224, 138)");
		// The last run of a centered line, so it ends where the line does.
		const lineWidth = Number(
			group?.querySelector("tspan")?.getAttribute("textLength"),
		);
		expect(
			Number(ground.getAttribute("x")) + Number(ground.getAttribute("width")),
		).toBeCloseTo(40 + lineWidth / 2, 5);
		expect(group?.querySelector("a")?.getAttribute("href")).toBe(
			"https://example.com/",
		);
	});

	it.each([
		["left", "start"],
		["center", "middle"],
		["right", "end"],
	])("anchors text-align %s, read off the box, as %s", (textAlign, anchor) => {
		const text = convertLabel(`text-align: ${textAlign}`)?.querySelector(
			"text",
		);
		expect(text?.getAttribute("text-anchor")).toBe(anchor);
	});

	it("draws nothing for a box with no text block in it", () => {
		const foreignObject = mountLabel("");
		foreignObject.firstElementChild?.replaceChildren("label");
		expect(
			connectorLabelToSvgGroup(
				foreignObject,
				foreignObject.cloneNode(true) as Element,
				measureContext,
			),
		).toBeNull();
	});
});

describe("isConnectorLabelForeignObject", () => {
	const foreignObjectWith = (attributes: Record<string, string>): Element => {
		const foreignObject = document.createElementNS(SVG_NS, "foreignObject");
		for (const [name, value] of Object.entries(attributes)) {
			foreignObject.setAttribute(name, value);
		}
		return foreignObject;
	};

	it("holds for the box a connector's label is drawn in, read off its kind and part address", () => {
		expect(
			isConnectorLabelForeignObject(
				foreignObjectWith({
					"data-kind": "connector",
					"data-part": "textSlot:label",
				}),
			),
		).toBe(true);
	});

	it("does not hold for a shape's text box or a connector element without the label's address", () => {
		expect(
			isConnectorLabelForeignObject(
				foreignObjectWith({
					"data-kind": "object",
					"data-part": "textSlot:label",
				}),
			),
		).toBe(false);
		expect(
			isConnectorLabelForeignObject(
				foreignObjectWith({ "data-kind": "connector", "data-action": "label" }),
			),
		).toBe(false);
	});
});
