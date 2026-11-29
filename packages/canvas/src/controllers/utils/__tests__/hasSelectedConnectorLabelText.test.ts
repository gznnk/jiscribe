import type { ConnectorLabel } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../states/objects/connector/ConnectorMapper";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { hasSelectedConnectorLabelText } from "../hasSelectedConnectorLabelText";

const objectsOf = (label: ConnectorLabel | undefined) =>
	({
		c1: { id: "c1", type: "connector", ...connectorLabelToState(label) },
	}) as unknown as Record<string, ObjectState>;

describe("hasSelectedConnectorLabelText", () => {
	it("is true for a selected connector whose label has text", () => {
		expect(
			hasSelectedConnectorLabelText({
				selection: selectionOf(["c1"]),
				objects: objectsOf({ text: "Yes" }),
			}),
		).toBe(true);
	});

	it("is false when the label's text is empty", () => {
		expect(
			hasSelectedConnectorLabelText({
				selection: selectionOf(["c1"]),
				objects: objectsOf({ text: "" }),
			}),
		).toBe(false);
	});

	it("is false for a connector carrying no label", () => {
		expect(
			hasSelectedConnectorLabelText({
				selection: selectionOf(["c1"]),
				objects: objectsOf(undefined),
			}),
		).toBe(false);
	});

	it("is false when the selected id names no object", () => {
		expect(
			hasSelectedConnectorLabelText({
				selection: selectionOf(["missing"]),
				objects: {},
			}),
		).toBe(false);
	});

	it("is false when no connector is selected", () => {
		expect(
			hasSelectedConnectorLabelText({
				selection: selectionOf([]),
				objects: objectsOf({ text: "Yes" }),
			}),
		).toBe(false);
	});
});
