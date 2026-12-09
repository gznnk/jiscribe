import { describe, expect, it } from "vitest";

import { TEXT_SLOT_PART_KIND } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import { vertexPartSelection } from "../../__tests__/support/vertexPartSelection";
import { isTextSlotPart } from "../isTextSlotPart";

describe("isTextSlotPart", () => {
	it("holds for a pick of the slot kind", () => {
		expect(
			isTextSlotPart({
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			}),
		).toBe(true);
	});

	it("does not hold while nothing is picked", () => {
		expect(isTextSlotPart(null)).toBe(false);
	});

	it("does not hold for a pick of another kind", () => {
		expect(isTextSlotPart(vertexPartSelection(0))).toBe(false);
	});
});
