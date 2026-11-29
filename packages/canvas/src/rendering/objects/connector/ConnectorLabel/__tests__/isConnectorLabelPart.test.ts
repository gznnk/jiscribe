import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { describe, expect, it } from "vitest";

import { textSlotPart, vertexPart } from "../../../utils/partAddress";
import { isConnectorLabelPart } from "../isConnectorLabelPart";

describe("isConnectorLabelPart", () => {
	it("holds for a connector carrying its label's text slot address", () => {
		expect(
			isConnectorLabelPart(
				"connector",
				textSlotPart(CONNECTOR_LABEL_TEXT_SLOT_ID),
			),
		).toBe(true);
	});

	it("does not hold for another kind carrying the same address", () => {
		expect(
			isConnectorLabelPart(
				"object",
				textSlotPart(CONNECTOR_LABEL_TEXT_SLOT_ID),
			),
		).toBe(false);
		expect(isConnectorLabelPart(undefined, "textSlot:label")).toBe(false);
	});

	it("does not hold for the bare line, another slot or another part kind", () => {
		expect(isConnectorLabelPart("connector", undefined)).toBe(false);
		expect(isConnectorLabelPart("connector", textSlotPart("body"))).toBe(false);
		expect(isConnectorLabelPart("connector", vertexPart(0))).toBe(false);
		expect(isConnectorLabelPart("connector", "label")).toBe(false);
	});
});
