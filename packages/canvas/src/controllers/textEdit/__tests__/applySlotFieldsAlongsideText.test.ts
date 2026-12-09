import type { ConnectorLabel } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { describe, expect, it } from "vitest";

import { applySlotFieldsAlongsideText } from "../applySlotFieldsAlongsideText";

describe("applySlotFieldsAlongsideText", () => {
	it("replaces each named key whole and leaves the other keys as they are", () => {
		const slot: ConnectorLabel = {
			text: "Yes",
			position: 0.2,
			offset: 8,
			fill: "#ffffff",
		};
		expect(
			applySlotFieldsAlongsideText(slot, { position: 0.75 }),
		).toStrictEqual({
			text: "Yes",
			position: 0.75,
			offset: 8,
			fill: "#ffffff",
		});
		expect(slot).toStrictEqual({
			text: "Yes",
			position: 0.2,
			offset: 8,
			fill: "#ffffff",
		});
	});

	it("hands the slot itself back when there are no fields", () => {
		const slot: ConnectorLabel = { text: "Yes" };
		expect(applySlotFieldsAlongsideText(slot, undefined)).toBe(slot);
	});

	it("takes no field named `text` nor one valued undefined, the type holding both out", () => {
		applySlotFieldsAlongsideText(
			{ text: "Yes" },
			// @ts-expect-error `text` is the commit of the text's to write
			{ text: "No" },
		);
		applySlotFieldsAlongsideText(
			{ text: "Yes" },
			// @ts-expect-error a key is replaced, never taken away
			{ offset: undefined },
		);
	});
});
