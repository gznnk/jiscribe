import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type {
	ObjectPartKindDefinition,
	ObjectPartPlacementTransform,
} from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import {
	createObjectPartKindRegistry,
	TEXT_SLOT_PART_KIND,
} from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { createTextSlotPartRegistry } from "../../../parts/kinds/__tests__/support/textSlotPartRegistry";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { EMPTY_SELECTION } from "../../../utils/uiState/emptySelection";
import { collectOutlinedPartRegions } from "../collectOutlinedPartRegions";

/** Slot order is the key order of `text`: name → attributes → operations. */
const record = {
	id: "rec-1",
	type: "record",
	cx: 0,
	cy: 0,
	width: 120,
	height: 80,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
	text: {
		name: { text: "User" },
		attributes: { text: [] },
		operations: { text: [] },
	},
} as unknown as ObjectState;

const objects: Readonly<Record<string, ObjectState>> = { "rec-1": record };

/** With no text-region calculator, every slot's box is the record's whole box. */
const WHOLE_BOX: Rect = { x: -60, y: -40, width: 120, height: 80 };

const selectionOf = (
	kind: string,
	anchorId: string,
	focusId = anchorId,
): CanvasSelection => ({
	objectIds: ["rec-1"],
	part: { kind, ranges: [{ anchorId, focusId }] },
});

const registryWith = (...parts: ObjectPartKindDefinition[]) => {
	const registry = createObjectPartKindRegistry();
	registry.register("record", parts);
	return registry;
};

describe("collectOutlinedPartRegions", () => {
	it("is empty where nothing is selected below the object", () => {
		expect(
			collectOutlinedPartRegions(
				objects,
				createTextSlotPartRegistry("record"),
				EMPTY_SELECTION,
			),
		).toEqual([]);
	});

	it("is empty when the selection names an object that is gone", () => {
		expect(
			collectOutlinedPartRegions(
				{},
				createTextSlotPartRegistry("record"),
				selectionOf(TEXT_SLOT_PART_KIND, "name"),
			),
		).toEqual([]);
	});

	// A part the shape is grabbed by rather than an area of it — a callout's tail tip.
	it("is empty for a kind that declares neither place nor region", () => {
		const pointLike: ObjectPartKindDefinition = {
			kind: "tail",
			has: () => true,
		};
		expect(
			collectOutlinedPartRegions(
				objects,
				registryWith(pointLike),
				selectionOf("tail", "tip"),
			),
		).toEqual([]);
	});

	it("is empty for a kind the owner's type never declared", () => {
		expect(
			collectOutlinedPartRegions(
				objects,
				createTextSlotPartRegistry("record"),
				selectionOf("tail", "tip"),
			),
		).toEqual([]);
	});

	it("drops a part whose region answers null and keeps the rest", () => {
		const partial: ObjectPartKindDefinition = {
			kind: "cell",
			has: () => true,
			list: () => ["a", "b", "c"],
			region: (_object, partId) => (partId === "b" ? null : WHOLE_BOX),
		};
		expect(
			collectOutlinedPartRegions(
				objects,
				registryWith(partial),
				selectionOf("cell", "a", "c"),
			),
		).toEqual([
			{ partId: "a", region: WHOLE_BOX, transform: record },
			{ partId: "c", region: WHOLE_BOX, transform: record },
		]);
	});

	it("outlines every slot a Shift range runs over, in list order", () => {
		expect(
			collectOutlinedPartRegions(
				objects,
				createTextSlotPartRegistry("record"),
				selectionOf(TEXT_SLOT_PART_KIND, "operations", "name"),
			),
		).toEqual([
			{ partId: "name", region: WHOLE_BOX, transform: record },
			{ partId: "attributes", region: WHOLE_BOX, transform: record },
			{ partId: "operations", region: WHOLE_BOX, transform: record },
		]);
	});

	it("places every part by the owner's transform handed in, on the owner handed in", () => {
		const ownerTransform: ObjectPartPlacementTransform = {
			cx: 0,
			cy: 0,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		};

		const outlined = collectOutlinedPartRegions(
			{},
			createTextSlotPartRegistry("record"),
			selectionOf(TEXT_SLOT_PART_KIND, "name", "operations"),
			{ object: record, transform: ownerTransform },
		);

		expect(outlined.map(({ partId }) => partId)).toEqual([
			"name",
			"attributes",
			"operations",
		]);
		for (const { transform } of outlined) {
			expect(transform).toBe(ownerTransform);
		}
	});

	it("outlines a kind declaring `place` alone, handed the objects, for an owner without a transformed box", () => {
		const seen: unknown[] = [];
		const labelTransform: ObjectPartPlacementTransform = {
			cx: 0,
			cy: 0,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		};
		const registry = createObjectPartKindRegistry();
		registry.register("line", [
			{
				kind: "label",
				has: () => true,
				place: (_object, _partId, context) => {
					seen.push(context);
					return {
						region: { x: 10, y: 20, width: 30, height: 40 },
						transform: labelTransform,
					};
				},
			},
		]);
		const line = { id: "line-1", type: "line" } as unknown as ObjectState;
		const lineObjects = { "line-1": line };

		expect(
			collectOutlinedPartRegions(lineObjects, registry, {
				objectIds: ["line-1"],
				part: { kind: "label", ranges: [{ anchorId: "a", focusId: "a" }] },
			}),
		).toEqual([
			{
				partId: "a",
				region: { x: 10, y: 20, width: 30, height: 40 },
				transform: labelTransform,
			},
		]);
		expect(seen).toEqual([{ objects: lineObjects }]);
	});
});
