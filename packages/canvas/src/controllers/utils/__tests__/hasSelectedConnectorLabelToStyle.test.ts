import {
	CONNECTOR_LABEL_TEXT_SLOT_ID,
	type ConnectorLabel,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { describe, expect, it } from "vitest";

import { TEXT_SLOT_PART_KIND } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../states/objects/connector/ConnectorMapper";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { hasSelectedConnectorLabelToStyle } from "../hasSelectedConnectorLabelToStyle";

const objectsOf = (label: ConnectorLabel | undefined) =>
	({
		c1: { id: "c1", type: "connector", ...connectorLabelToState(label) },
	}) as unknown as Record<string, ObjectState>;

/** The label picked as a part, which is also how an open label edit names it. */
const LABEL_PART = {
	kind: TEXT_SLOT_PART_KIND,
	ranges: [
		{
			anchorId: CONNECTOR_LABEL_TEXT_SLOT_ID,
			focusId: CONNECTOR_LABEL_TEXT_SLOT_ID,
		},
	],
};

describe("hasSelectedConnectorLabelToStyle", () => {
	it("is true for a selected connector whose label has text", () => {
		expect(
			hasSelectedConnectorLabelToStyle({
				selection: selectionOf(["c1"]),
				objects: objectsOf({ text: "Yes" }),
			}),
		).toBe(true);
	});

	it("is false when the label's text is empty", () => {
		expect(
			hasSelectedConnectorLabelToStyle({
				selection: selectionOf(["c1"]),
				objects: objectsOf({ text: "" }),
			}),
		).toBe(false);
	});

	it("is true while the label is picked before the connector carries one, as it is the moment a new label is opened for editing", () => {
		expect(
			hasSelectedConnectorLabelToStyle({
				selection: selectionOf(["c1"], LABEL_PART),
				objects: objectsOf(undefined),
			}),
		).toBe(true);
	});

	it("is false for a connector carrying no label", () => {
		expect(
			hasSelectedConnectorLabelToStyle({
				selection: selectionOf(["c1"]),
				objects: objectsOf(undefined),
			}),
		).toBe(false);
	});

	it("is false when the selected id names no object", () => {
		expect(
			hasSelectedConnectorLabelToStyle({
				selection: selectionOf(["missing"]),
				objects: {},
			}),
		).toBe(false);
	});

	it("is false when no connector is selected", () => {
		expect(
			hasSelectedConnectorLabelToStyle({
				selection: selectionOf([]),
				objects: objectsOf({ text: "Yes" }),
			}),
		).toBe(false);
	});
});
