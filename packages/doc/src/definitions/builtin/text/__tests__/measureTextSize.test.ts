import { describe, expect, it } from "vitest";

import { measureUnder } from "../../../../rules/text/measure/__tests__/support/measureUnder";
import { createEstimateTextMeasurement } from "../../../../rules/text/measure/TextMeasurement";
import type { TextMeasurement } from "../../../../rules/text/measure/TextMeasurement";
import { advanceTextMeasurementGeneration } from "../../../../rules/text/measure/textMeasurementSlot";
import { measureTextSize, TEXT_SIZE_CACHE_CAPACITY } from "../measureTextSize";

/** The estimate, counting how many times a measurer is built for it — once per layout pass and run. */
const createCountingMeasurement = (): TextMeasurement & {
	count: () => number;
} => {
	const estimate = createEstimateTextMeasurement();
	let calls = 0;
	return {
		source: "estimate",
		createMeasurer: (font) => {
			calls += 1;
			return estimate.createMeasurer(font);
		},
		count: () => calls,
	};
};

/** A block text that wraps; built afresh per call so no two share an object. */
const blockText = (text: string): Record<string, unknown> => ({
	id: "text-1",
	type: "text",
	x: 0,
	y: 0,
	text,
	textLayout: "block",
	width: 120,
});

describe("measureTextSize", () => {
	const measurement = createCountingMeasurement();
	measureUnder(measurement);

	it("measures the same content once, whatever object it arrives in", () => {
		const first = measureTextSize(blockText("a paragraph that wraps a while"));
		const callsAfterFirst = measurement.count();

		const second = measureTextSize(
			structuredClone(blockText("a paragraph that wraps a while")),
		);

		expect(callsAfterFirst).toBeGreaterThan(0);
		expect(measurement.count()).toBe(callsAfterFirst);
		expect(second).toEqual(first);
	});

	it("measures again at another width, and once the generation moves on", () => {
		measureTextSize(blockText("measured under two generations"));
		const callsBefore = measurement.count();

		measureTextSize({
			...blockText("measured under two generations"),
			width: 80,
		});
		const callsAfterWidth = measurement.count();
		advanceTextMeasurementGeneration();
		measureTextSize(blockText("measured under two generations"));

		expect(callsAfterWidth).toBeGreaterThan(callsBefore);
		expect(measurement.count()).toBeGreaterThan(callsAfterWidth);
	});

	it("lets go of the oldest size not read again past its capacity", () => {
		measureTextSize(blockText("the oldest entry"));
		for (let index = 0; index < TEXT_SIZE_CACHE_CAPACITY; index += 1) {
			measureTextSize(blockText(`filler ${index}`));
		}
		const callsBefore = measurement.count();

		measureTextSize(blockText("the oldest entry"));

		expect(measurement.count()).toBeGreaterThan(callsBefore);
	});

	it("keeps a size read again over older ones that were not", () => {
		measureTextSize(blockText("read again"));
		measureTextSize(blockText("never read again"));
		measureTextSize(blockText("read again"));
		for (let index = 0; index < TEXT_SIZE_CACHE_CAPACITY - 1; index += 1) {
			measureTextSize(blockText(`second filler ${index}`));
		}
		const callsBefore = measurement.count();

		measureTextSize(blockText("read again"));
		const callsAfterKept = measurement.count();
		measureTextSize(blockText("never read again"));

		expect(callsAfterKept).toBe(callsBefore);
		expect(measurement.count()).toBeGreaterThan(callsAfterKept);
	});
});
