import { describe, expect, it } from "vitest";

import {
	CONNECTOR_DOC_DEFAULTS,
	ConnectorFeatures,
} from "../../../../model/objects/connector/ConnectorDoc";
import {
	TextFeatures,
	TEXT_DOC_DEFAULTS,
} from "../../../../model/objects/primitives/TextDoc";
import { BODY_TEXT_SLOT_ID } from "../../../../model/objects/types/text/TextSlot";
import {
	extractTextSlotStyleDefaults,
	readTextSlotStyleDefaults,
} from "../textSlotStyleDefaults";

const slotsFeatures = { ...TextFeatures, text: "slots" } as const;
const sourceFeatures = { ...TextFeatures, text: "source" } as const;
const textlessFeatures = { ...TextFeatures, text: undefined } as const;

/** A two-slot type's declaration, the shape a `"slots"` type with named slots registers. */
const SLOT_STYLE_DEFAULTS = {
	byTextSlot: {
		name: {
			textAlign: "center",
			fontWeight: "bold",
			fontFamily: "Noto Sans JP",
		},
		rows: { textAlign: "left" },
	},
} as const;

describe("extractTextSlotStyleDefaults", () => {
	it("keys a body type's creation defaults under its single slot", () => {
		expect(
			extractTextSlotStyleDefaults(TextFeatures, TEXT_DOC_DEFAULTS),
		).toEqual({
			byTextSlot: {
				[BODY_TEXT_SLOT_ID]: {
					textAlign: "left",
					verticalAlign: "top",
					fontColor: TEXT_DOC_DEFAULTS.fontColor,
					fontSize: 16,
					fontWeight: "normal",
				},
			},
		});
	});

	it("leaves the family out, so an unset one keeps falling back to the shared default", () => {
		const defaults = extractTextSlotStyleDefaults(
			TextFeatures,
			TEXT_DOC_DEFAULTS,
		);
		expect(TEXT_DOC_DEFAULTS.fontFamily).not.toBeUndefined();
		expect(
			readTextSlotStyleDefaults(defaults, BODY_TEXT_SLOT_ID),
		).not.toHaveProperty("fontFamily");
	});

	it("takes a slots type's defaults from its own per-slot declaration", () => {
		expect(
			extractTextSlotStyleDefaults(
				slotsFeatures,
				TEXT_DOC_DEFAULTS,
				SLOT_STYLE_DEFAULTS,
			),
		).toEqual({
			byTextSlot: {
				name: { textAlign: "center", fontWeight: "bold" },
				rows: { textAlign: "left" },
			},
		});
	});

	it("drops a slot whose declaration sets no style field", () => {
		expect(
			extractTextSlotStyleDefaults(slotsFeatures, undefined, {
				byTextSlot: { name: { textAlign: "center" }, rows: {} },
			}),
		).toEqual({ byTextSlot: { name: { textAlign: "center" } } });
	});

	it("returns undefined for a slots type that declares no per-slot defaults", () => {
		expect(
			extractTextSlotStyleDefaults(slotsFeatures, TEXT_DOC_DEFAULTS),
		).toBeUndefined();
	});

	it("returns undefined for a type that declares no defaults at all", () => {
		expect(
			extractTextSlotStyleDefaults(TextFeatures, undefined),
		).toBeUndefined();
	});

	it("returns undefined for a type holding no text", () => {
		expect(
			extractTextSlotStyleDefaults(
				textlessFeatures,
				TEXT_DOC_DEFAULTS,
				SLOT_STYLE_DEFAULTS,
			),
		).toBeUndefined();
	});

	it("returns undefined when the defaults set no style field", () => {
		expect(
			extractTextSlotStyleDefaults(TextFeatures, { type: "x", x: 0, y: 0 }),
		).toBeUndefined();
	});
});

describe("extractTextSlotStyleDefaults on an everyTextSlot declaration", () => {
	it("keeps both kinds, each narrowed to the style fields", () => {
		expect(
			extractTextSlotStyleDefaults(slotsFeatures, undefined, {
				byTextSlot: { r0c0: { fontWeight: "bold" } },
				everyTextSlot: { fontColor: "auto", fontFamily: "Noto Sans JP" },
			}),
		).toEqual({
			byTextSlot: { r0c0: { fontWeight: "bold" } },
			// The family is left out of defaults, as it is for a named slot.
			everyTextSlot: { fontColor: "auto" },
		});
	});

	it("drops everyTextSlot when its declaration sets no style field", () => {
		expect(
			extractTextSlotStyleDefaults(slotsFeatures, undefined, {
				byTextSlot: { r0c0: { fontWeight: "bold" } },
				everyTextSlot: {},
			}),
		).toEqual({ byTextSlot: { r0c0: { fontWeight: "bold" } } });
	});

	it("returns undefined when a slots type declares both empty", () => {
		expect(
			extractTextSlotStyleDefaults(slotsFeatures, undefined, {
				byTextSlot: {},
				everyTextSlot: {},
			}),
		).toBeUndefined();
	});
});

describe("extractTextSlotStyleDefaults for a source type", () => {
	it("keys the creation defaults under the single slot, emphasis left out", () => {
		expect(
			extractTextSlotStyleDefaults(sourceFeatures, TEXT_DOC_DEFAULTS),
		).toEqual({
			byTextSlot: {
				[BODY_TEXT_SLOT_ID]: {
					textAlign: "left",
					verticalAlign: "top",
					fontColor: TEXT_DOC_DEFAULTS.fontColor,
					fontSize: 16,
				},
			},
		});
		// The body form reads the same defaults and does take the weight.
		expect(TEXT_DOC_DEFAULTS.fontWeight).toBe("normal");
	});
});

describe("extractTextSlotStyleDefaults for a pathLabel type", () => {
	it("takes the per-slot declaration, narrowed to the fields the label takes", () => {
		expect(
			extractTextSlotStyleDefaults(ConnectorFeatures, CONNECTOR_DOC_DEFAULTS, {
				byTextSlot: {
					label: {
						fontColor: "#123456",
						fontSize: 12,
						fontWeight: "bold",
						fontFamily: "Noto Sans JP",
						textAlign: "center",
						fontStyle: "italic",
						verticalAlign: "top",
					},
				},
			}),
		).toEqual({
			byTextSlot: {
				label: {
					fontColor: "#123456",
					fontSize: 12,
					fontWeight: "bold",
					textAlign: "center",
					fontStyle: "italic",
				},
			},
		});
	});
});

describe("readTextSlotStyleDefaults with a byTextSlot map", () => {
	it("prefers the slot's own entry and otherwise falls back to everyTextSlot", () => {
		const defaults = {
			byTextSlot: { name: { textAlign: "center" } },
			everyTextSlot: { fontSize: 12 },
		} as const;
		expect(readTextSlotStyleDefaults(defaults, "name")).toBe(
			defaults.byTextSlot.name,
		);
		expect(readTextSlotStyleDefaults(defaults, "other")).toBe(
			defaults.everyTextSlot,
		);
		expect(readTextSlotStyleDefaults(undefined, "name")).toBeUndefined();
	});
});
