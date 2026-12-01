import type { ConnectorDoc } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { describe, expect, it } from "vitest";

import {
	connectorToDoc,
	connectorToState,
	connectorLabelToState,
} from "../ConnectorMapper";
import type { ConnectorState } from "../ConnectorState";

describe("ConnectorMapper", () => {
	describe("connectorToState", () => {
		it("should convert ConnectorDoc to ConnectorState with all properties", () => {
			const doc: ConnectorDoc = {
				id: "connector-1",
				type: "connector",
				points: [
					{ x: 0, y: 0 },
					{ x: 100, y: 50 },
					{ x: 200, y: 0 },
				],
				stroke: "#000000",
				strokeWidth: 2,
				source: {
					owner: { id: "rect-1" },
					anchor: { kind: "center" },
				},
				target: {
					owner: { id: "rect-2" },
					anchor: { kind: "center" },
				},
				startArrow: "OpenArrow",
				endArrow: "Circle",
			} as unknown as ConnectorDoc;

			const state = connectorToState(doc);

			expect(state.id).toBe("connector-1");
			expect(state.type).toBe("connector");
			// points (intermediate waypoints) are carried over as-is on load.
			expect(state.points).toEqual([
				{ x: 0, y: 0 },
				{ x: 100, y: 50 },
				{ x: 200, y: 0 },
			]);
			// routing stays undefined and is carried over when unspecified.
			expect(state.routing).toBeUndefined();
			expect(state.stroke).toBe("#000000");
			expect(state.strokeWidth).toBe(2);
			expect(state.source).toEqual({
				owner: { id: "rect-1" },
				anchor: { kind: "center" },
			});
			expect(state.target).toEqual({
				owner: { id: "rect-2" },
				anchor: { kind: "center" },
			});
			expect(state.startArrow).toBe("OpenArrow");
			expect(state.endArrow).toBe("Circle");
		});

		it("should handle connector with free endpoints", () => {
			const doc: ConnectorDoc = {
				id: "connector-2",
				type: "connector",
				points: [
					{ x: 0, y: 0 },
					{ x: 50, y: 50 },
				],
				stroke: "#000000",
				source: {
					anchor: { kind: "free", point: { x: 0, y: 0 } },
				},
				target: {
					anchor: { kind: "free", point: { x: 50, y: 50 } },
				},
			} as unknown as ConnectorDoc;

			const state = connectorToState(doc);

			expect(state.id).toBe("connector-2");
			expect(state.type).toBe("connector");
			// points (intermediate waypoints) are carried over as-is on load.
			expect(state.points).toEqual([
				{ x: 0, y: 0 },
				{ x: 50, y: 50 },
			]);
			expect(state.source).toEqual({
				anchor: { kind: "free", point: { x: 0, y: 0 } },
			});
			expect(state.target).toEqual({
				anchor: { kind: "free", point: { x: 50, y: 50 } },
			});
			expect(state.startArrow).toBeUndefined();
			expect(state.endArrow).toBeUndefined();
		});
	});

	describe("connectorToDoc", () => {
		it("omits points entirely when there is no waypoint", () => {
			// A doc authored without `points` (engine-routed straight connector)
			// must round-trip without the key: `points: []` would read as a content
			// change (canvasToStateReusing) and trigger a needless external sync.
			const originalDoc = {
				id: "connector-straight",
				type: "connector",
				source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "free", point: { x: 50, y: 50 } } },
			} as unknown as ConnectorDoc;

			const state = connectorToState(originalDoc);
			expect(state.points).toEqual([]);
			const convertedDoc = connectorToDoc(state);
			expect("points" in convertedDoc).toBe(false);
			expect(convertedDoc).toEqual(originalDoc);
		});

		it("should convert ConnectorState to ConnectorDoc with all properties", () => {
			const state: ConnectorState = {
				...connectorLabelToState(undefined),
				id: "connector-1",
				type: "connector",
				points: [
					{ x: 0, y: 0 },
					{ x: 100, y: 50 },
					{ x: 200, y: 0 },
				],
				stroke: "#000000",
				strokeWidth: 2,
				source: {
					owner: { id: "rect-1" },
					anchor: { kind: "center" },
				},
				target: {
					owner: { id: "rect-2" },
					anchor: { kind: "center" },
				},
				startArrow: "OpenArrow",
				endArrow: "Circle",
			} as unknown as ConnectorState;

			const doc = connectorToDoc(state);

			expect(doc.id).toBe("connector-1");
			expect(doc.type).toBe("connector");
			expect(doc.points).toEqual([
				{ x: 0, y: 0 },
				{ x: 100, y: 50 },
				{ x: 200, y: 0 },
			]);
			expect(doc.stroke).toBe("#000000");
			expect(doc.strokeWidth).toBe(2);
			expect(doc.source).toEqual({
				owner: { id: "rect-1" },
				anchor: { kind: "center" },
			});
			expect(doc.target).toEqual({
				owner: { id: "rect-2" },
				anchor: { kind: "center" },
			});
			expect(doc.startArrow).toBe("OpenArrow");
			expect(doc.endArrow).toBe("Circle");
		});

		it("should handle connector with free endpoints", () => {
			const state: ConnectorState = {
				...connectorLabelToState(undefined),
				id: "connector-2",
				type: "connector",
				points: [
					{ x: 0, y: 0 },
					{ x: 50, y: 50 },
				],
				stroke: "#000000",
				source: {
					anchor: { kind: "free", point: { x: 0, y: 0 } },
				},
				target: {
					anchor: { kind: "free", point: { x: 50, y: 50 } },
				},
			} as unknown as ConnectorState;

			const doc = connectorToDoc(state);

			expect(doc.id).toBe("connector-2");
			expect(doc.type).toBe("connector");
			expect(doc.points).toEqual([
				{ x: 0, y: 0 },
				{ x: 50, y: 50 },
			]);
			expect(doc.source).toEqual({
				anchor: { kind: "free", point: { x: 0, y: 0 } },
			});
			expect(doc.target).toEqual({
				anchor: { kind: "free", point: { x: 50, y: 50 } },
			});
			expect(doc.startArrow).toBeUndefined();
			expect(doc.endArrow).toBeUndefined();
		});
	});

	describe("bidirectional conversion", () => {
		it("should maintain data integrity through round-trip conversion", () => {
			const originalDoc: ConnectorDoc = {
				id: "connector-round-trip",
				type: "connector",
				points: [
					{ x: 10, y: 20 },
					{ x: 110, y: 70 },
					{ x: 210, y: 20 },
				],
				stroke: "#000000",
				strokeWidth: 2,
				routing: "orthogonal",
				source: {
					owner: { id: "rect-1" },
					anchor: { kind: "center" },
				},
				target: {
					owner: { id: "rect-2" },
					anchor: { kind: "connectPoint", id: "topCenter" },
				},
				startArrow: "OpenArrow",
				endArrow: "Circle",
			} as unknown as ConnectorDoc;

			const state = connectorToState(originalDoc);
			const convertedDoc = connectorToDoc(state);

			expect(convertedDoc.id).toBe(originalDoc.id);
			expect(convertedDoc.type).toBe(originalDoc.type);
			// points (intermediate waypoints) are preserved across the round-trip.
			expect(convertedDoc.points).toEqual(originalDoc.points);
			// routing is also preserved across the round-trip.
			expect(convertedDoc.routing).toBe("orthogonal");
			expect(convertedDoc.stroke).toBe(originalDoc.stroke);
			expect(convertedDoc.strokeWidth).toBe(originalDoc.strokeWidth);
			expect(convertedDoc.source).toEqual(originalDoc.source);
			expect(convertedDoc.target).toEqual(originalDoc.target);
			expect(convertedDoc.startArrow).toBe(originalDoc.startArrow);
			expect(convertedDoc.endArrow).toBe(originalDoc.endArrow);
		});

		it("holds the whole label as the text slot, and writes it back as the label", () => {
			const originalDoc: ConnectorDoc = {
				id: "connector-label",
				type: "connector",
				source: {
					owner: { id: "rect-1" },
					anchor: { kind: "center" },
				},
				target: {
					anchor: { kind: "free", point: { x: 50, y: 50 } },
				},
				label: { text: "Yes", position: 0.4, offset: 6, fontSize: 14 },
			} as unknown as ConnectorDoc;

			const state = connectorToState(originalDoc);
			expect(state.text).toEqual({
				label: { text: "Yes", position: 0.4, offset: 6, fontSize: 14 },
			});
			expect(connectorToDoc(state)).toEqual(originalDoc);
		});

		it("leaves no label key on the state, though the allow-list copies the doc's", () => {
			const state = connectorToState({
				id: "connector-label",
				type: "connector",
				source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "free", point: { x: 50, y: 50 } } },
				label: { text: "Yes", fill: "#ffffff" },
			} as unknown as ConnectorDoc);
			expect("label" in state).toBe(false);
		});

		it("writes runs left styling nothing on the state back as the plain string", () => {
			const state = {
				...connectorToState({
					id: "connector-label",
					type: "connector",
					source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
					target: { anchor: { kind: "free", point: { x: 50, y: 50 } } },
				} as unknown as ConnectorDoc),
				text: { label: { text: [{ text: "Ye" }, { text: "s" }] } },
			} as unknown as ConnectorState;
			expect(connectorToDoc(state).label).toStrictEqual({ text: "Yes" });
		});

		it("builds the slot as a fresh object holding only the keys that carry a value", () => {
			const docLabel = { text: "Yes", position: undefined, fontSize: 14 };
			const { text } = connectorLabelToState(docLabel);
			expect(text.label).not.toBe(docLabel);
			expect(text.label).toStrictEqual({ text: "Yes", fontSize: 14 });
		});

		describe("leaves the doc as it was through doc → state → doc", () => {
			const docWith = (label: unknown): ConnectorDoc =>
				({
					id: "connector-label",
					type: "connector",
					source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
					target: { anchor: { kind: "free", point: { x: 50, y: 50 } } },
					...(label === undefined ? {} : { label }),
				}) as unknown as ConnectorDoc;

			it.each([
				["no label", undefined],
				[
					"an emptied label kept for its styles",
					{ text: "", fontWeight: "bold", fill: "#dc2626" },
				],
				[
					"a label with every field",
					{
						text: "Yes",
						position: 0.25,
						offset: -8,
						fontColor: "#111111",
						fontFamily: "Inter, sans-serif",
						fontSize: 14,
						fontWeight: "bold",
						fontStyle: "italic",
						textDecoration: "underline",
						textAlign: "left",
						fill: "#ffffff",
						stroke: "#000000",
						strokeWidth: 2,
						strokeDashType: "dashed",
					},
				],
				[
					"a label styled in runs",
					{
						text: [{ text: "Ye", fontWeight: "bold" }, { text: "s" }],
						position: 0.25,
					},
				],
			])("%s", (_name, label) => {
				const originalDoc = docWith(label);
				expect(connectorToDoc(connectorToState(originalDoc))).toEqual(
					originalDoc,
				);
			});

			it("except a label of empty text and nothing else, which reads back as no label", () => {
				const state = connectorToState(docWith({ text: "" }));
				expect(state.text).toEqual({ label: { text: "" } });
				expect(connectorToDoc(state)).toEqual(docWith(undefined));
			});

			it("except runs holding no character, which read as no label and lose the placement", () => {
				const state = connectorToState(
					docWith({ text: [{ text: "", fontWeight: "bold" }], position: 0.3 }),
				);
				expect(state.text).toStrictEqual({ label: { text: "" } });
				expect(connectorToDoc(state)).toEqual(docWith(undefined));
			});

			it("except runs styling nothing, which fold back into the plain string", () => {
				const state = connectorToState(docWith({ text: [{ text: "Yes" }] }));
				expect(state.text).toStrictEqual({ label: { text: "Yes" } });
				expect(connectorToDoc(state)).toEqual(docWith({ text: "Yes" }));
			});

			it("except an emptied label's placement, which the state does not hold and so the doc loses", () => {
				const state = connectorToState(
					docWith({ text: "", position: 0.3, offset: 12, fill: "#dc2626" }),
				);
				expect(state.text).toStrictEqual({
					label: { text: "", fill: "#dc2626" },
				});
				expect(connectorToDoc(state)).toEqual(
					docWith({ text: "", fill: "#dc2626" }),
				);
			});
		});

		it("drops a slot field the doc's label has no key for when writing the doc", () => {
			const state = {
				...connectorToState({
					id: "connector-label",
					type: "connector",
					source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
					target: { anchor: { kind: "free", point: { x: 50, y: 50 } } },
				} as unknown as ConnectorDoc),
				text: { label: { text: "Yes", verticalAlign: "top", fontSize: 14 } },
			} as unknown as ConnectorState;
			expect(connectorToDoc(state).label).toStrictEqual({
				text: "Yes",
				fontSize: 14,
			});
		});

		it("carries arrowScale through, and leaves it out when it was left out", () => {
			const scaledDoc = {
				id: "connector-scaled",
				type: "connector",
				source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
				target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
				endArrow: "FilledTriangle",
				arrowScale: 1.5,
			} as unknown as ConnectorDoc;
			expect(connectorToDoc(connectorToState(scaledDoc)).arrowScale).toBe(1.5);

			const { arrowScale: _omitted, ...unscaledDoc } = scaledDoc;
			expect("arrowScale" in connectorToState(unscaledDoc)).toBe(false);
			expect(
				"arrowScale" in connectorToDoc(connectorToState(unscaledDoc)),
			).toBe(false);
		});
	});
});
