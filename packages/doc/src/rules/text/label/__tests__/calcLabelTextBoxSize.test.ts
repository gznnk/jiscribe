import { describe, expect, it, vi } from "vitest";

import type { TextSlot } from "../../../../model/objects/types/text/TextSlot";
import * as textBlock from "../../block/calcTextBlockSize";
import { calcLabelTextBoxSize } from "../calcLabelTextBoxSize";

// Passed through, so the sizes stay real while the measurements can be counted.
vi.mock("../../block/calcTextBlockSize", async (importOriginal) => {
	const original = await importOriginal<typeof textBlock>();
	return { ...original, calcTextBlockSize: vi.fn(original.calcTextBlockSize) };
});

describe("calcLabelTextBoxSize", () => {
	it("measures on every call, the same body included", () => {
		const body: Partial<TextSlot> = { text: "Customer" };
		const size = calcLabelTextBoxSize(body, undefined);
		expect(calcLabelTextBoxSize(body, undefined)).toEqual(size);
		expect(textBlock.calcTextBlockSize).toHaveBeenCalledTimes(2);
	});
});
