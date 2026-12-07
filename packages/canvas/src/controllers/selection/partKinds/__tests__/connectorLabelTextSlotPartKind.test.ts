import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { ConnectorLabel } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	listConnectorDrawnLinePoints,
	resolveConnectorPoints,
} from "../../../../rendering/objects/connector/geometry/endpoints";
import { calcConnectorLabelAnchor } from "../../../../rendering/objects/connector/geometry/label/calcConnectorLabelAnchor";
import {
	calcConnectorLabelRect,
	resolveConnectorLabelBox,
} from "../../../../rendering/objects/connector/geometry/label/connectorLabelLayout";
import {
	IDENTITY_PART_PLACEMENT_TRANSFORM,
	TEXT_SLOT_PART_KIND,
} from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import { type ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import { createCanvasRegistries } from "../../../registries/createCanvasRegistries";
import { TEXT_STYLE_INTENT_KINDS } from "../../../style/StyleIntent";
import { CONNECTOR_STYLE_TABLE } from "../../../style/tables/connectorStyleTable";

const connectorWith = (
	label: ConnectorLabel | undefined,
	overrides: Record<string, unknown> = {},
): ConnectorState =>
	({
		id: "c1",
		type: "connector",
		points: [],
		routing: "straight",
		source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
		target: { anchor: { kind: "free", point: { x: 200, y: 0 } } },
		...connectorLabelToState(label),
		...overrides,
	}) as unknown as ConnectorState;

const registries = createCanvasRegistries();
const labelKind = registries.objectPartKind.get(
	"connector",
	TEXT_SLOT_PART_KIND,
)!;

/** The objects a connector's label is routed between, the connector alone for free ends. */
const contextOf = (connector: ConnectorState) => ({
	objects: { [connector.id]: connector } as Record<string, ObjectState>,
});

describe("the connector's text slot part kind", () => {
	it("is registered for the connector, with the label's text style defaults", () => {
		expect(labelKind).toBeDefined();
		expect(
			registries.objectTextStyleDefaults.get(
				"connector",
				CONNECTOR_LABEL_TEXT_SLOT_ID,
			),
		).toEqual({
			fontColor: "auto",
			fontSize: 16,
			fontWeight: "normal",
			fontStyle: "normal",
			textDecoration: "none",
			textAlign: "center",
		});
	});

	it("names the label by its slot id while it has text", () => {
		expect(
			labelKind.has(
				connectorWith({ text: "Yes" }),
				CONNECTOR_LABEL_TEXT_SLOT_ID,
			),
		).toBe(true);
	});

	it("names nothing under any other id", () => {
		for (const partId of ["", "0", "Label", "label:", "body"]) {
			expect(
				labelKind.has(connectorWith({ text: "Yes" }), partId),
				JSON.stringify(partId),
			).toBe(false);
		}
	});

	it("names nothing on a connector with no label, or one emptied and kept for its styles", () => {
		expect(
			labelKind.has(connectorWith(undefined), CONNECTOR_LABEL_TEXT_SLOT_ID),
		).toBe(false);
		expect(
			labelKind.has(
				connectorWith({ text: "", fill: "#fff" }),
				CONNECTOR_LABEL_TEXT_SLOT_ID,
			),
		).toBe(false);
	});

	it("lists the label as its one slot only while it has text, as `has` names it", () => {
		expect(labelKind.list?.(connectorWith({ text: "Yes" }))).toEqual([
			CONNECTOR_LABEL_TEXT_SLOT_ID,
		]);
		expect(labelKind.list?.(connectorWith(undefined))).toEqual([]);
		expect(labelKind.list?.(connectorWith({ text: "", fill: "#fff" }))).toEqual(
			[],
		);
	});

	it("receives the label rows of the connector's style table and the text kinds", () => {
		const labelStyleIntentKinds = Object.keys(CONNECTOR_STYLE_TABLE).filter(
			(styleIntentKind) => styleIntentKind.startsWith("label."),
		);
		expect(labelStyleIntentKinds.length).toBeGreaterThan(0);
		expect([...(labelKind.styleIntentKinds ?? [])].sort()).toEqual(
			[...labelStyleIntentKinds, ...TEXT_STYLE_INTENT_KINDS].sort(),
		);
		expect(labelKind.styleIntentKinds?.has("stroke")).toBe(false);
	});

	it("deletes a label by emptying its text, keeping its styles and dropping its placement", () => {
		const deletion = labelKind.delete?.(
			connectorWith({
				text: "Yes",
				position: 0.25,
				offset: 12,
				fill: "#dc2626",
				fontWeight: "bold",
			}),
			[CONNECTOR_LABEL_TEXT_SLOT_ID],
		);
		const deleted = deletion?.object as ConnectorState;
		expect(deleted.text).toEqual({
			label: { text: "", fill: "#dc2626", fontWeight: "bold" },
		});
		expect(deletion?.connectPointRemap).toBeUndefined();
	});
});

describe("the connector label's place", () => {
	it("is the label's box inside its border, in world coordinates under the identity transform", () => {
		const connector = connectorWith({ text: "Yes", strokeWidth: 3 });
		const borderBox = calcConnectorLabelRect(
			{ x: 100, y: 0 },
			resolveConnectorLabelBox(connector.text.label),
		);

		const placement = labelKind.place?.(
			connector,
			CONNECTOR_LABEL_TEXT_SLOT_ID,
			contextOf(connector),
		);

		expect(placement?.region).toEqual({
			x: borderBox.x + 3,
			y: borderBox.y + 3,
			width: borderBox.width - 6,
			height: borderBox.height - 6,
		});
		expect(placement?.transform).toBe(IDENTITY_PART_PLACEMENT_TRANSFORM);
	});

	it("follows the label's placement along the path", () => {
		const connector = connectorWith({
			text: "Yes",
			position: 0.25,
			offset: 10,
		});
		const region = labelKind.place?.(
			connector,
			CONNECTOR_LABEL_TEXT_SLOT_ID,
			contextOf(connector),
		)?.region;
		expect(region).toBeDefined();
		expect(region!.x + region!.width / 2).toBeCloseTo(50);
	});

	it("follows a curved line's curve, not its vertices", () => {
		// (0,0) to (200,0) curving through (100,100).
		const connector = connectorWith(
			{ text: "Yes", position: 0.25 },
			{ routing: "curved", points: [{ x: 100, y: 100 }] },
		);
		const resolved = resolveConnectorPoints(connector, null, null);
		if (resolved === null) {
			throw new Error("the curve does not resolve");
		}
		const onCurve = calcConnectorLabelAnchor(
			listConnectorDrawnLinePoints(resolved),
			0.25,
			0,
		) as Point;
		const region = labelKind.place?.(
			connector,
			CONNECTOR_LABEL_TEXT_SLOT_ID,
			contextOf(connector),
		)?.region;
		expect(region).toBeDefined();
		expect(region!.x + region!.width / 2).toBeCloseTo(onCurve.x, 6);
		expect(region!.y + region!.height / 2).toBeCloseTo(onCurve.y, 6);
		// A quarter of the way along the vertices is (50,50); the curve is elsewhere there.
		expect(Math.hypot(onCurve.x - 50, onCurve.y - 50)).toBeGreaterThan(1);
	});

	it("is the minimum box for an empty label, where an editor opens on one being created", () => {
		const connector = connectorWith(undefined);
		const emptyBox = resolveConnectorLabelBox({ text: "" });

		const region = labelKind.place?.(
			connector,
			CONNECTOR_LABEL_TEXT_SLOT_ID,
			contextOf(connector),
		)?.region;

		expect(region?.width).toBeCloseTo(emptyBox.width);
		expect(region?.height).toBeCloseTo(emptyBox.height);
	});

	it("is null for any other slot, and for a path that does not resolve", () => {
		const connector = connectorWith({ text: "Yes" });
		expect(
			labelKind.place?.(connector, "body", contextOf(connector)),
		).toBeNull();
		const unrouted = connectorWith(
			{ text: "Yes" },
			{ source: { owner: { id: "gone" }, anchor: { kind: "center" } } },
		);
		expect(
			labelKind.place?.(
				unrouted,
				CONNECTOR_LABEL_TEXT_SLOT_ID,
				contextOf(unrouted),
			),
		).toBeNull();
	});

	it("declares no box inside the connector's own, so the drawing side's region / regions are not asked of it", () => {
		expect(labelKind.region).toBeUndefined();
		expect(labelKind.regions).toBeUndefined();
	});
});
