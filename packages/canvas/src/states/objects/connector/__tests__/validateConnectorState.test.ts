import { describe, expect, it } from "vitest";

import {
	isValidConnectorState,
	isValidConnectorTextState,
} from "../validateConnectorState";

// Colours are the "auto" sentinel: a real colour would reach isCssColor
// (CSS.supports), which the node test environment has no CSS for. Real colours
// are covered by the paste e2e.
const ownedRef = {
	owner: { id: "r1" },
	anchor: { kind: "center" },
};
const freeRef = { anchor: { kind: "free", point: { x: 0, y: 0 } } };

const validConnector = {
	id: "c1",
	type: "connector",
	points: [],
	stroke: "auto",
	source: ownedRef,
	target: freeRef,
	text: { label: { text: "" } },
};

describe("isValidConnectorState", () => {
	it("owned + free / owned + owned is true", () => {
		expect(isValidConnectorState(validConnector)).toBe(true);
		expect(isValidConnectorState({ ...validConnector, target: ownedRef })).toBe(
			true,
		);
	});

	it("intermediate waypoints (points) are true whether empty array or populated", () => {
		expect(isValidConnectorState({ ...validConnector, points: [] })).toBe(true);
		expect(
			isValidConnectorState({ ...validConnector, points: [{ x: 5, y: 5 }] }),
		).toBe(true);
	});

	it("both ends free is false (at least one must be owned)", () => {
		expect(
			isValidConnectorState({
				...validConnector,
				source: freeRef,
				target: freeRef,
			}),
		).toBe(false);
	});

	it("missing source / target is false", () => {
		expect(
			isValidConnectorState({ ...validConnector, source: undefined }),
		).toBe(false);
		expect(
			isValidConnectorState({ ...validConnector, target: undefined }),
		).toBe(false);
	});

	it("endpoint whose owner.id is not a string is false", () => {
		const badRef = {
			owner: { id: 123 },
			anchor: { kind: "center" },
		};
		expect(isValidConnectorState({ ...validConnector, source: badRef })).toBe(
			false,
		);
	});

	it("invalid ArrowType is false", () => {
		expect(
			isValidConnectorState({ ...validConnector, endArrow: "diamond" }),
		).toBe(false);
	});

	it("routing allows omitted, straight, and orthogonal", () => {
		expect(isValidConnectorState(validConnector)).toBe(true);
		expect(
			isValidConnectorState({ ...validConnector, routing: "straight" }),
		).toBe(true);
		expect(
			isValidConnectorState({ ...validConnector, routing: "orthogonal" }),
		).toBe(true);
	});

	it("unknown routing value is false", () => {
		expect(
			isValidConnectorState({ ...validConnector, routing: "diagonal" }),
		).toBe(false);
	});

	it("connector with a malformed label slot is false (verifies the slot is checked)", () => {
		expect(
			isValidConnectorState({
				...validConnector,
				text: { label: { text: 123 } },
			}),
		).toBe(false);
		expect(
			isValidConnectorState({
				...validConnector,
				text: { label: { text: "Yes", position: 5 } },
			}),
		).toBe(false);
		expect(
			isValidConnectorState({
				...validConnector,
				text: { label: { text: "Yes", fontSize: 14, position: 0.5 } },
			}),
		).toBe(true);
	});

	it("a label in styled runs is true and one in rows is false, the label being one body (pathLabel)", () => {
		expect(
			isValidConnectorState({
				...validConnector,
				text: { label: { text: [{ text: "x", fontWeight: "bold" }] } },
			}),
		).toBe(true);
		expect(
			isValidConnectorState({
				...validConnector,
				text: {
					label: { text: [{ text: "x", fontColor: "red;}body{display:none" }] },
				},
			}),
		).toBe(false);
		expect(
			isValidConnectorState({
				...validConnector,
				text: { label: { text: ["a", "b"] } },
			}),
		).toBe(false);
	});

	it("a shape slot's styling fields on the label are held to a shape slot's checks", () => {
		const injection = "red;}body{display:none";
		const withSlotField = (field: Record<string, unknown>) =>
			isValidConnectorState({
				...validConnector,
				text: { label: { text: "x", ...field } },
			});
		expect(withSlotField({ textAlign: "justify" })).toBe(false);
		expect(withSlotField({ verticalAlign: "baseline" })).toBe(false);
		expect(withSlotField({ fontStyle: injection })).toBe(false);
		expect(withSlotField({ textDecoration: injection })).toBe(false);
		expect(withSlotField({ verticalAlign: "top" })).toBe(true);
		expect(withSlotField({ fontStyle: "italic" })).toBe(true);
	});

	it("connector missing its label slot is false", () => {
		const { text: _text, ...withoutText } = validConnector;
		expect(isValidConnectorState(withoutText)).toBe(false);
	});

	it("refuses a top-level label", () => {
		expect(
			isValidConnectorState({
				...validConnector,
				label: {},
			}),
		).toBe(false);
		expect(
			isValidConnectorState({
				...validConnector,
				label: { position: 0.5, fill: "auto" },
			}),
		).toBe(false);
	});

	it("refuses a top-level label with no slot", () => {
		const { text: _text, ...withoutText } = validConnector;
		expect(
			isValidConnectorState({
				...withoutText,
				label: { text: "Yes", position: 0.5 },
			}),
		).toBe(false);
	});
});

describe("isValidConnectorTextState", () => {
	it("a lone label slot with its text and the caption's typography is true", () => {
		expect(isValidConnectorTextState({ label: { text: "" } })).toBe(true);
		expect(
			isValidConnectorTextState({
				label: {
					text: [{ text: "Y", fontWeight: "bold" }, { text: "es" }],
					fontColor: "auto",
					fontFamily: "Inter, sans-serif",
					fontSize: 14,
					fontWeight: "bold",
					fontStyle: "italic",
					textDecoration: "underline",
					textAlign: "left",
				},
			}),
		).toBe(true);
	});

	it("a label whose text is rows is false", () => {
		expect(isValidConnectorTextState({ label: { text: ["a", "b"] } })).toBe(
			false,
		);
	});

	it("missing, extra or other slots are false", () => {
		expect(isValidConnectorTextState(undefined)).toBe(false);
		expect(isValidConnectorTextState({})).toBe(false);
		expect(isValidConnectorTextState({ body: { text: "x" } })).toBe(false);
		expect(
			isValidConnectorTextState({
				label: { text: "x" },
				body: { text: "x" },
			}),
		).toBe(false);
	});

	it("a slot field the label has no use for passes, as it does on a shape's slot", () => {
		expect(
			isValidConnectorTextState({ label: { text: "x", verticalAlign: "top" } }),
		).toBe(true);
		expect(
			isValidConnectorTextState({ label: { text: "x", unknownField: 1 } }),
		).toBe(true);
		expect(
			isValidConnectorTextState({ label: { text: "x", constructor: 1 } }),
		).toBe(true);
	});

	it("an empty label holding a placement is false", () => {
		expect(
			isValidConnectorTextState({ label: { text: "", position: 0.3 } }),
		).toBe(false);
		expect(isValidConnectorTextState({ label: { text: "", offset: 0 } })).toBe(
			false,
		);
		expect(
			isValidConnectorTextState({
				label: { text: "", position: undefined, offset: undefined },
			}),
		).toBe(true);
		expect(
			isValidConnectorTextState({ label: { text: "", fill: "auto" } }),
		).toBe(true);
		expect(
			isValidConnectorTextState({
				label: { text: [{ text: "" }], position: 0.3 },
			}),
		).toBe(false);
	});

	it("typography fields are held as strictly as on the doc side, CSS injection included", () => {
		const injection = "red;}body{display:none";
		expect(
			isValidConnectorTextState({ label: { text: "x", fontSize: 0 } }),
		).toBe(false);
		expect(
			isValidConnectorTextState({ label: { text: "x", fontSize: "14" } }),
		).toBe(false);
		expect(
			isValidConnectorTextState({ label: { text: "x", fontWeight: 700 } }),
		).toBe(false);
		expect(
			isValidConnectorTextState({ label: { text: "x", fontColor: injection } }),
		).toBe(false);
		expect(
			isValidConnectorTextState({
				label: { text: "x", fontFamily: injection },
			}),
		).toBe(false);
		expect(
			isValidConnectorTextState({
				label: { text: "x", fontWeight: injection },
			}),
		).toBe(false);
		expect(
			isValidConnectorTextState({ label: { text: "x", fontStyle: injection } }),
		).toBe(false);
		expect(
			isValidConnectorTextState({
				label: { text: "x", textDecoration: injection },
			}),
		).toBe(false);
		expect(
			isValidConnectorTextState({ label: { text: "x", textAlign: "justify" } }),
		).toBe(false);
	});
});

describe("isValidConnectorTextState: placement and box style on the slot", () => {
	it("placement and box style are true", () => {
		expect(
			isValidConnectorTextState({
				label: {
					text: "Yes",
					position: 0.3,
					offset: -8,
					fill: "auto",
					stroke: "auto",
					strokeWidth: 2,
					strokeDashType: "dashed",
				},
			}),
		).toBe(true);
	});

	it("box fields of the wrong type or out of range are false", () => {
		const withSlotField = (field: Record<string, unknown>) =>
			isValidConnectorTextState({ label: { text: "x", ...field } });
		expect(withSlotField({ fill: 0 })).toBe(false);
		expect(withSlotField({ stroke: 1 })).toBe(false);
		expect(withSlotField({ strokeWidth: "2" })).toBe(false);
		expect(withSlotField({ strokeDashType: "double" })).toBe(false);
		expect(withSlotField({ position: "0.5" })).toBe(false);
		expect(withSlotField({ offset: "0" })).toBe(false);
		expect(withSlotField({ position: 0 })).toBe(true);
		expect(withSlotField({ position: 1 })).toBe(true);
		expect(withSlotField({ position: 5 })).toBe(false);
		expect(withSlotField({ position: -0.1 })).toBe(false);
		expect(withSlotField({ strokeWidth: -1 })).toBe(false);
	});

	it("colors carrying CSS injection are false", () => {
		const injection = "red;}body{display:none";
		expect(
			isValidConnectorTextState({ label: { text: "x", stroke: injection } }),
		).toBe(false);
		expect(
			isValidConnectorTextState({ label: { text: "x", fill: injection } }),
		).toBe(false);
	});
});
