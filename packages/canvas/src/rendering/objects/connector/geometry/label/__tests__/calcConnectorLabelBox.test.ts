import { CONNECTOR_LABEL_DEFAULTS } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { TEXT_BLOCK_MIN_WIDTH } from "@jiscribe/doc/rules/text/block/calcTextBlockSize";
import type { TextMeasureFont } from "@jiscribe/doc/rules/text/measure/TextMeasureFont";
import { createEstimateTextMeasurement } from "@jiscribe/doc/rules/text/measure/TextMeasurement";
import {
	offerTextMeasurement,
	resetTextMeasurementForTests,
} from "@jiscribe/doc/rules/text/measure/textMeasurementSlot";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { calcConnectorLabelAnchor } from "../calcConnectorLabelAnchor";
import {
	calcConnectorLabelBox,
	calcConnectorLabelRect,
	resolveConnectorLabelAnchor,
	resolveConnectorLabelBox,
	resolveConnectorLabelRect,
	type ConnectorLabelFont,
} from "../connectorLabelLayout";

const font: ConnectorLabelFont = {
	fontSize: 16,
	fontFamily: "Noto Sans JP",
	fontWeight: "normal",
};

describe("calcConnectorLabelBox", () => {
	it("an empty string yields the minimum width and a positive height", () => {
		const box = calcConnectorLabelBox("", font);
		expect(box.width).toBe(TEXT_BLOCK_MIN_WIDTH);
		expect(box.height).toBeGreaterThan(0);
	});

	it("grows sideways with the line however long it gets, rather than wrapping", () => {
		const long = calcConnectorLabelBox("x".repeat(500), font);
		const longer = calcConnectorLabelBox("x".repeat(1000), font);
		expect(longer.width).toBeGreaterThan(long.width);
		expect(longer.height).toBe(long.height);
	});

	it("height increases as the line count increases", () => {
		const single = calcConnectorLabelBox("A", font);
		const triple = calcConnectorLabelBox("A\nB\nC", font);
		expect(triple.height).toBeGreaterThan(single.height);
	});

	it("the border width is added to the dimensions on all four sides (2×borderWidth)", () => {
		// for short text that does not wrap, the increase is purely the border amount.
		const noBorder = calcConnectorLabelBox("Yes", font, 0);
		const border3 = calcConnectorLabelBox("Yes", font, 3);
		expect(border3.width - noBorder.width).toBe(6);
		expect(border3.height - noBorder.height).toBe(6);
	});

	it("returns finite positive dimensions", () => {
		const box = calcConnectorLabelBox("Label", font);
		expect(Number.isFinite(box.width)).toBe(true);
		expect(Number.isFinite(box.height)).toBe(true);
		expect(box.width).toBeGreaterThan(0);
		expect(box.height).toBeGreaterThan(0);
	});
});

describe("resolveConnectorLabelBox", () => {
	it("an unstyled label resolves to the default font and no border", () => {
		expect(resolveConnectorLabelBox({ text: "Yes" })).toEqual(
			calcConnectorLabelBox(
				"Yes",
				{
					fontSize: CONNECTOR_LABEL_DEFAULTS.fontSize,
					fontFamily: CONNECTOR_LABEL_DEFAULTS.fontFamily,
					fontWeight: CONNECTOR_LABEL_DEFAULTS.fontWeight,
				},
				0,
			),
		);
	});

	it("styled values from the label win over the defaults", () => {
		const styled = resolveConnectorLabelBox({
			text: "Yes",
			fontFamily: "Courier New",
			fontSize: 32,
			fontWeight: "bold",
			strokeWidth: 3,
		});

		expect(styled).toEqual(
			calcConnectorLabelBox(
				"Yes",
				{
					fontSize: 32,
					fontFamily: "Courier New",
					fontWeight: "bold",
				},
				3,
			),
		);
		expect(styled.height).toBeGreaterThan(
			resolveConnectorLabelBox({ text: "Yes" }).height,
		);
	});
});

describe("calcConnectorLabelRect", () => {
	it("centers the box on the anchor, unrotated", () => {
		expect(
			calcConnectorLabelRect({ x: 100, y: 40 }, { width: 30, height: 20 }),
		).toEqual({ x: 85, y: 30, width: 30, height: 20 });
	});
});

describe("resolveConnectorLabelAnchor", () => {
	const path = [
		{ x: 0, y: 0 },
		{ x: 200, y: 0 },
	];

	it("reads the label's own placement along the path", () => {
		expect(
			resolveConnectorLabelAnchor(path, {
				position: 0.25,
				offset: 10,
			}),
		).toEqual(calcConnectorLabelAnchor(path, 0.25, 10));
	});

	it("puts a label without a placement at the default one, the path's midpoint on the line", () => {
		expect(resolveConnectorLabelAnchor(path, {})).toEqual({ x: 100, y: 0 });
	});

	it("is null for an empty path", () => {
		expect(resolveConnectorLabelAnchor([], { position: 0.25 })).toBeNull();
	});
});

describe("resolveConnectorLabelRect", () => {
	it("centers the label's measured box, border included, on the anchor", () => {
		const label = { text: "Yes", fontSize: 20, strokeWidth: 2 };
		expect(resolveConnectorLabelRect({ x: 100, y: 40 }, label)).toEqual(
			calcConnectorLabelRect(
				{ x: 100, y: 40 },
				resolveConnectorLabelBox(label),
			),
		);
	});
});

describe("the label's fontStyle in its box", () => {
	beforeEach(() => {
		// Italic is charged wider than upright, so a font that reaches the
		// measurer with its style shows in the width.
		resetTextMeasurementForTests();
		offerTextMeasurement({
			source: "estimate",
			createMeasurer: (measureFont: TextMeasureFont) => (text) =>
				text.length *
				measureFont.fontSize *
				(measureFont.fontStyle === "italic" ? 0.9 : 0.6),
		});
	});

	afterEach(() => {
		resetTextMeasurementForTests();
		offerTextMeasurement(createEstimateTextMeasurement());
	});

	it("calcConnectorLabelBox measures in the fontStyle it is given", () => {
		expect(
			calcConnectorLabelBox("on failure", { ...font, fontStyle: "italic" })
				.width,
		).toBeGreaterThan(calcConnectorLabelBox("on failure", font).width);
	});

	it("resolveConnectorLabelBox measures in the label's own fontStyle", () => {
		expect(
			resolveConnectorLabelBox({ text: "on failure", fontStyle: "italic" })
				.width,
		).toBeGreaterThan(resolveConnectorLabelBox({ text: "on failure" }).width);
	});
});
