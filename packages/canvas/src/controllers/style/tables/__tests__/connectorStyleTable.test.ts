import type { ConnectorLabel } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { describe, expect, it } from "vitest";

import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import { contextOf } from "../../__tests__/support/styleFixtures";
import { CONNECTOR_STYLE_TABLE } from "../connectorStyleTable";

const connectorWith = (label: ConnectorLabel | undefined): ConnectorState =>
	({
		id: "c1",
		type: "connector",
		points: [],
		source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
		target: { anchor: { kind: "free", point: { x: 200, y: 0 } } },
		...connectorLabelToState(label),
	}) as unknown as ConnectorState;

const { textContent } = CONNECTOR_STYLE_TABLE;

describe("CONNECTOR_STYLE_TABLE.textContent", () => {
	it("writes the label's text alone, its placement and style kept", () => {
		const connector = connectorWith({
			text: "Yes",
			position: 0.3,
			offset: 4,
			fontWeight: "bold",
			fill: "#ffffff",
		});
		expect(textContent.apply(connector, null, "No", contextOf())?.text).toEqual(
			{
				label: {
					text: "No",
					position: 0.3,
					offset: 4,
					fontWeight: "bold",
					fill: "#ffffff",
				},
			},
		);
	});

	it("takes the label away on an empty string, its placement dropped and its style kept", () => {
		const connector = connectorWith({
			text: "Yes",
			position: 0.3,
			offset: 4,
			fontWeight: "bold",
		});
		expect(textContent.apply(connector, null, "", contextOf())?.text).toEqual({
			label: { text: "", fontWeight: "bold" },
		});
	});

	it("gives a connector with no label one, at the default placement", () => {
		expect(
			textContent.apply(connectorWith(undefined), null, "Yes", contextOf())
				?.text,
		).toEqual({ label: { text: "Yes" } });
	});

	it("returns the connector itself when the text is already there", () => {
		const connector = connectorWith({ text: "Yes" });
		expect(textContent.apply(connector, null, "Yes", contextOf())).toBe(
			connector,
		);
		const unlabelled = connectorWith(undefined);
		expect(textContent.apply(unlabelled, null, "", contextOf())).toBe(
			unlabelled,
		);
	});

	it("keeps the runs of the characters a rewrite leaves, and of all of them when it writes the same characters", () => {
		const connector = connectorWith({
			text: [{ text: "Ye", fontWeight: "bold" }, { text: "s" }],
		});
		expect(textContent.apply(connector, null, "Yes", contextOf())).toBe(
			connector,
		);
		expect(
			textContent.apply(connector, null, "Yes!", contextOf())?.text,
		).toEqual({
			label: { text: [{ text: "Ye", fontWeight: "bold" }, { text: "s!" }] },
		});
	});

	it("reads the label's text as plain characters, empty for no label", () => {
		expect(
			textContent.read(
				connectorWith({
					text: [{ text: "Ye", fontWeight: "bold" }, { text: "s" }],
				}),
				null,
				contextOf(),
			),
		).toEqual(["Yes"]);
		expect(
			textContent.read(connectorWith({ text: "Yes" }), null, contextOf()),
		).toEqual(["Yes"]);
		expect(
			textContent.read(connectorWith(undefined), null, contextOf()),
		).toEqual([""]);
	});

	it("states it writes the doc's label", () => {
		expect(textContent.fields).toEqual(["label"]);
	});
});
