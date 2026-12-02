import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ConnectorDoc } from "../../model/objects/connector/ConnectorDoc";
import type { TextMeasureFont } from "../../rules/text/measure/TextMeasureFont";
import { createEstimateTextMeasurement } from "../../rules/text/measure/TextMeasurement";
import {
	offerTextMeasurement,
	resetTextMeasurementForTests,
} from "../../rules/text/measure/textMeasurementSlot";
import { measureLabelBox } from "../utils/connectorLabelBox";

/** A connector holding `label` and nothing the box reads besides. */
const connectorWith = (label: ConnectorDoc["label"]): ConnectorDoc =>
	({ id: "c", type: "connector", label }) as unknown as ConnectorDoc;

describe("measureLabelBox", () => {
	beforeEach(() => {
		// Italic is charged wider than upright, so a font that reaches the
		// measurer with its style shows in the width.
		resetTextMeasurementForTests();
		offerTextMeasurement({
			source: "estimate",
			createMeasurer: (font: TextMeasureFont) => (text) =>
				text.length * font.fontSize * (font.fontStyle === "italic" ? 0.9 : 0.6),
		});
	});

	afterEach(() => {
		resetTextMeasurementForTests();
		offerTextMeasurement(createEstimateTextMeasurement());
	});

	it("measures the label in its own fontStyle", () => {
		const upright = measureLabelBox(connectorWith({ text: "on failure" }));
		const italic = measureLabelBox(
			connectorWith({ text: "on failure", fontStyle: "italic" }),
		);
		expect(italic?.width).toBeGreaterThan(upright?.width ?? Infinity);
	});

	it("has no box for runs holding no character", () => {
		expect(
			measureLabelBox(
				connectorWith({ text: [{ text: "", fontWeight: "bold" }] }),
			),
		).toBeUndefined();
	});
});
