import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { selectRequestedIds } from "../selectRequestedIds";

const rect = (id: string, parentId?: string): ObjectState =>
	({
		id,
		parentId,
		type: "rect",
		cx: 0,
		cy: 0,
		width: 10,
		height: 10,
	}) as unknown as ObjectState;

const group = (
	id: string,
	childIds: string[],
	parentId?: string,
): ObjectState =>
	({
		id,
		parentId,
		type: "group",
		childIds,
	}) as unknown as ObjectState;

// source / target are what isConnectorState checks for besides the type
const connector = (id: string): ObjectState =>
	({
		id,
		type: "connector",
		source: { objectId: "rect-1" },
		target: { objectId: "rect-2" },
		points: [
			{ x: 0, y: 0 },
			{ x: 10, y: 10 },
		],
	}) as unknown as ObjectState;

const objects: Record<string, ObjectState> = {
	"rect-1": rect("rect-1"),
	"rect-2": rect("rect-2"),
	"conn-1": connector("conn-1"),
	"conn-2": connector("conn-2"),
	"group-1": group("group-1", ["inner-group", "child-1"]),
	"inner-group": group("inner-group", ["grandchild-1"], "group-1"),
	"child-1": rect("child-1", "group-1"),
	"grandchild-1": rect("grandchild-1", "inner-group"),
};

describe("selectRequestedIds", () => {
	it("keeps the requested order and collapses duplicates", () => {
		expect(selectRequestedIds(["rect-2", "rect-1", "rect-2"], objects)).toEqual(
			{
				selectedIds: ["rect-2", "rect-1"],
				ignoredIds: [],
			},
		);
	});

	it("clears the selection for an empty list", () => {
		expect(selectRequestedIds([], objects)).toEqual({
			selectedIds: [],
			ignoredIds: [],
		});
	});

	it("drops ids that are not on the canvas", () => {
		expect(selectRequestedIds(["rect-1", "nope"], objects)).toEqual({
			selectedIds: ["rect-1"],
			ignoredIds: ["nope"],
		});
	});

	it("selects a lone connector", () => {
		expect(selectRequestedIds(["conn-1"], objects)).toEqual({
			selectedIds: ["conn-1"],
			ignoredIds: [],
		});
	});

	it("drops a connector asked for together with a shape", () => {
		// A connector is selected on its own, so the pair cannot be selected at once.
		expect(selectRequestedIds(["rect-1", "conn-1"], objects)).toEqual({
			selectedIds: ["rect-1"],
			ignoredIds: ["conn-1"],
		});
	});

	it("drops what lies inside a group asked for as well, at any depth and in any order", () => {
		expect(
			selectRequestedIds(
				["grandchild-1", "group-1", "rect-1", "child-1"],
				objects,
			),
		).toEqual({
			selectedIds: ["group-1", "rect-1"],
			ignoredIds: ["grandchild-1", "child-1"],
		});
	});

	it("selects shapes inside a group that is not asked for itself", () => {
		expect(selectRequestedIds(["child-1", "grandchild-1"], objects)).toEqual({
			selectedIds: ["child-1", "grandchild-1"],
			ignoredIds: [],
		});
	});

	it("drops every connector when several are asked for", () => {
		expect(selectRequestedIds(["conn-1", "conn-2"], objects)).toEqual({
			selectedIds: [],
			ignoredIds: ["conn-1", "conn-2"],
		});
	});
});
