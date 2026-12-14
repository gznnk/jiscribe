import type { ConnectorLabel } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import {
	connectorToDoc,
	connectorLabelToState,
} from "../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import type { PolylineState } from "../../../../states/objects/primitives/polyline/PolylineState";
import { createTestPathDrawMode } from "../../../__tests__/support/createTestPathDraw";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../selection/__tests__/support/vertexPartSelection";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { fitGroupFrames } from "../../../settle/utils/fitGroupFrames";
import { DeleteCommand } from "../DeleteCommand";

const registries = createTestRegistries();

const makeRect = (id: string, parentId?: string): ObjectState =>
	({
		id,
		type: "rect",
		parentId,
		cx: 0,
		cy: 0,
		width: 100,
		height: 100,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as ObjectState;

const makePolyline = (
	id: string,
	points: { x: number; y: number }[],
	parentId?: string,
): PolylineState =>
	({ id, type: "polyline", points, parentId }) as unknown as PolylineState;

const makeGroup = (id: string, childIds: string[]): GroupState =>
	({
		id,
		type: "group",
		childIds,
		cx: 0,
		cy: 0,
		width: 100,
		height: 100,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as GroupState;

const makeState = (params: {
	selection: CanvasSelection;
	objects: Record<string, ObjectState>;
	rootIds: string[];
	lastDuplicate?: CanvasControllerState["lastDuplicate"];
	mode?: CanvasControllerState["mode"];
}): CanvasControllerState =>
	({
		objectMenuOpenId: null,
		lastDuplicate: null,
		commitVersion: 0,
		mode: { kind: "normal" },
		...params,
	}) as unknown as CanvasControllerState;

describe("DeleteCommand", () => {
	describe("object deletion", () => {
		it("removes selected objects from objects and rootIds and clears the selection", () => {
			const state = makeState({
				selection: selectionOf(["b"]),
				objects: { a: makeRect("a"), b: makeRect("b") },
				rootIds: ["a", "b"],
			});
			const next = DeleteCommand.execute(state, registries);
			expect(next.objects["b"]).toBeUndefined();
			expect(next.rootIds).toEqual(["a"]);
			expect(next.selection.objectIds).toEqual([]);
			expect(next.commitVersion).toBe(1);
		});

		it("recursively deletes descendants when a group is selected", () => {
			const state = makeState({
				selection: selectionOf(["g"]),
				objects: {
					g: makeGroup("g", ["c1", "c2"]),
					c1: makeRect("c1", "g"),
					c2: makeRect("c2", "g"),
				},
				rootIds: ["g"],
			});
			const next = DeleteCommand.execute(state, registries);
			expect(next.objects["g"]).toBeUndefined();
			expect(next.objects["c1"]).toBeUndefined();
			expect(next.objects["c2"]).toBeUndefined();
			expect(next.rootIds).toEqual([]);
		});

		it("deleting one child in a group removes it from the parent's childIds", () => {
			// 2 children remain, so the group is not dissolved
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: {
					g: makeGroup("g", ["c1", "c2", "c3"]),
					c1: makeRect("c1", "g"),
					c2: makeRect("c2", "g"),
					c3: makeRect("c3", "g"),
				},
				rootIds: ["g"],
			});
			const next = DeleteCommand.execute(state, registries);
			expect(next.objects["c1"]).toBeUndefined();
			expect((next.objects["g"] as GroupState).childIds).toEqual(["c2", "c3"]);
		});
	});

	describe("vertex deletion", () => {
		it("deletes the specified vertex from a polyline above the minimum vertex count", () => {
			const poly = makePolyline("p", [
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
				{ x: 20, y: 0 },
			]);
			const state = makeState({
				selection: selectionOf(["p"], vertexPartSelection(1)),
				objects: { p: poly },
				rootIds: ["p"],
			});
			const next = DeleteCommand.execute(state, registries);
			const updated = next.objects["p"] as PolylineState;
			expect(updated.points).toEqual([
				{ x: 0, y: 0 },
				{ x: 20, y: 0 },
			]);
			expect(next.selection.part).toBeNull();
			// the object itself remains (vertex deletion takes priority)
			expect(next.objects["p"]).toBeDefined();
		});

		it("at the minimum vertex count (2 for a polyline), does not delete a vertex and leaves state unchanged", () => {
			const poly = makePolyline("p", [
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
			]);
			const state = makeState({
				selection: selectionOf(["p"], vertexPartSelection(1)),
				objects: { p: poly },
				rootIds: ["p"],
			});
			expect(DeleteCommand.execute(state, registries)).toBe(state);
		});

		it("ignores a vertex selection on a type with no vertex kind and goes on to the object", () => {
			// A rect has no vertices, so the field names nothing: it is no selection,
			// and the key belongs to the selected objects.
			const state = makeState({
				selection: selectionOf(["r"], vertexPartSelection(0)),
				objects: { r: makeRect("r") },
				rootIds: ["r"],
			});
			const next = DeleteCommand.execute(state, registries);
			expect(next.selection.part).toBeNull();
			expect(next.objects["r"]).toBeUndefined();
			expect(next.selection.objectIds).toEqual([]);
		});

		it("lets a stale vertex index fall through to the object the key then takes", () => {
			const polyline = makePolyline("p", [
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
			]);
			const state = makeState({
				selection: selectionOf(["p"], vertexPartSelection(7)),
				objects: { p: polyline },
				rootIds: ["p"],
			});
			const next = DeleteCommand.execute(state, registries);
			expect(next.selection.part).toBeNull();
			expect(next.objects["p"]).toBeUndefined();
		});

		it("commits the edit, forgets the last duplicate, and leaves other objects as they were", () => {
			const other = makeRect("r");
			const state = makeState({
				selection: selectionOf(["p"], vertexPartSelection(1)),
				objects: {
					p: makePolyline("p", [
						{ x: 0, y: 0 },
						{ x: 10, y: 0 },
						{ x: 20, y: 0 },
					]),
					r: other,
				},
				rootIds: ["p", "r"],
				lastDuplicate: {
					newIds: ["p"],
					cx: 0,
					cy: 0,
					offset: { x: 10, y: 10 },
				},
			});
			const next = DeleteCommand.execute(state, registries);
			expect(next.commitVersion).toBe(1);
			// A deletion is not something a duplicate can be offset from any more.
			expect(next.lastDuplicate).toBeNull();
			expect(next.objects["r"]).toBe(other);
		});

		it("leaves a frame the settling refits to the group the polyline sits in", () => {
			const state = makeState({
				selection: selectionOf(["p"], vertexPartSelection(2)),
				objects: {
					g: makeGroup("g", ["p"]),
					p: makePolyline(
						"p",
						[
							{ x: 0, y: 0 },
							{ x: 10, y: 10 },
							{ x: 20, y: 20 },
						],
						"g",
					),
				},
				rootIds: ["g"],
			});
			const next = DeleteCommand.execute(state, registries);
			// What the reducer's frame step does after a command (groupFrameSettleStep).
			const group = fitGroupFrames(next, state.objects).objects[
				"g"
			] as GroupState;
			expect(group.cx).toBe(5);
			expect(group.cy).toBe(5);
			expect(group.width).toBe(10);
			expect(group.height).toBe(10);
		});
	});

	describe("connector label deletion", () => {
		const labeledConnector = (label: ConnectorLabel): ConnectorState =>
			({
				id: "c1",
				type: "connector",
				points: [],
				source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
				target: { anchor: { kind: "free", point: { x: 200, y: 0 } } },
				...connectorLabelToState(label),
			}) as unknown as ConnectorState;

		it("takes the picked label away in one commit, leaving the connector selected with nothing picked", () => {
			const state = makeState({
				objects: {
					c1: labeledConnector({ text: "Yes", position: 0.25, fill: "#fff" }),
				},
				rootIds: ["c1"],
				selection: selectionOf(["c1"], connectorLabelPartSelection()),
			});

			expect(DeleteCommand.canExecute(state, registries)).toBe(true);
			const next = DeleteCommand.execute(state, registries);

			expect(
				connectorToDoc(next.objects["c1"] as ConnectorState).label,
			).toEqual({ text: "", fill: "#fff" });
			expect(next.rootIds).toEqual(["c1"]);
			expect(next.selection).toEqual(selectionOf(["c1"]));
			expect(next.commitVersion).toBe(1);
		});

		it("removes a label left with no style outright", () => {
			const state = makeState({
				objects: { c1: labeledConnector({ text: "Yes" }) },
				rootIds: ["c1"],
				selection: selectionOf(["c1"], connectorLabelPartSelection()),
			});
			const next = DeleteCommand.execute(state, registries);
			expect(next.objects["c1"]).toBeDefined();
			expect(
				connectorToDoc(next.objects["c1"] as ConnectorState),
			).not.toHaveProperty("label");
		});
	});

	describe("canExecute", () => {
		it("is not executable while a path is open, even over a selection", () => {
			const state = makeState({
				selection: selectionOf(["a"]),
				objects: { a: makeRect("a") },
				rootIds: ["a"],
				mode: createTestPathDrawMode(),
			});
			expect(DeleteCommand.canExecute(state, registries)).toBe(false);
		});

		it("is executable when there is an object selection", () => {
			const state = makeState({
				selection: selectionOf(["a"]),
				objects: { a: makeRect("a") },
				rootIds: ["a"],
			});
			expect(DeleteCommand.canExecute(state, registries)).toBe(true);
		});

		it("is executable when there is a vertex selection", () => {
			const poly = makePolyline("p", [
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
				{ x: 20, y: 0 },
			]);
			const state = makeState({
				selection: selectionOf(["p"], vertexPartSelection(0)),
				objects: { p: poly },
				rootIds: ["p"],
			});
			expect(DeleteCommand.canExecute(state, registries)).toBe(true);
		});

		it("lets the key mean object deletion while the selected vertex's kind registers none", () => {
			// Omitting `delete` is the kind saying Delete is not about its parts, so
			// the object the vertex sits in is what goes.
			const pinRegistries = createTestRegistries();
			pinRegistries.objectPartKind.register("pin", [
				{ kind: "vertex", has: () => true },
			]);
			const pin = { id: "n", type: "pin" } as unknown as ObjectState;
			const state = makeState({
				selection: selectionOf(["n"], vertexPartSelection(0)),
				objects: { n: pin },
				rootIds: ["n"],
			});

			expect(DeleteCommand.canExecute(state, pinRegistries)).toBe(true);
			const next = DeleteCommand.execute(state, pinRegistries);
			expect(next.objects["n"]).toBeUndefined();
			expect(next.selection.part).toBeNull();
		});

		it("holds the key over a picked part whose kind declares a deletion that refuses", () => {
			// `delete: () => null` is how a kind keeps Delete from reaching the object
			// while one of its parts is picked: executable, yet nothing is removed.
			const pinRegistries = createTestRegistries();
			pinRegistries.objectPartKind.register("pin", [
				{ kind: "vertex", has: () => true, delete: () => null },
			]);
			const pin = { id: "n", type: "pin" } as unknown as ObjectState;
			const state = makeState({
				selection: selectionOf(["n"], vertexPartSelection(0)),
				objects: { n: pin },
				rootIds: ["n"],
			});

			expect(DeleteCommand.canExecute(state, pinRegistries)).toBe(true);
			expect(DeleteCommand.execute(state, pinRegistries)).toBe(state);
		});

		it("removes every part a range covers, not only its focus", () => {
			type TrackState = ObjectState & { items: string[] };
			const trackRegistries = createTestRegistries();
			let deletedPartIds: readonly string[] = [];
			trackRegistries.objectPartKind.register<TrackState>("pin", [
				{
					kind: "track",
					has: (object, partId) => Number(partId) < object.items.length,
					list: (object) => object.items.map((_, index) => String(index)),
					delete: (object, partIds) => {
						deletedPartIds = partIds;
						return { object: { ...object, items: [] } };
					},
				},
			]);
			const pin = {
				id: "n",
				type: "pin",
				items: ["a", "b", "c", "d"],
			} as unknown as TrackState;
			const state = makeState({
				selection: selectionOf(["n"], {
					kind: "track",
					ranges: [{ anchorId: "2", focusId: "0" }],
				}),
				objects: { n: pin },
				rootIds: ["n"],
			});

			const next = DeleteCommand.execute(state, trackRegistries);

			expect(deletedPartIds).toEqual(["0", "1", "2"]);
			expect(next.selection.part).toBeNull();
		});

		it("moves the ends on the connect points the deletion's `connectPointRemap` names, in the same commit", () => {
			const rowRegistries = createTestRegistries();
			rowRegistries.objectPartKind.register("pin", [
				{
					kind: "row",
					has: () => true,
					delete: (object) => ({
						object,
						connectPointRemap: {
							"row:1": { kind: "connectPoint", id: "row:0" },
							"row:0": { kind: "edge", side: "left", t: 0.25 },
						},
					}),
				},
			]);
			const connectorTo = (
				id: string,
				ownerId: string,
				anchor: ConnectorState["target"]["anchor"],
			): ConnectorState =>
				({
					id,
					type: "connector",
					points: [],
					source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
					target: { owner: { id: ownerId }, anchor },
				}) as unknown as ConnectorState;
			const onRow0 = connectorTo("c0", "n", {
				kind: "connectPoint",
				id: "row:0",
			});
			const onRow1 = connectorTo("c1", "n", {
				kind: "connectPoint",
				id: "row:1",
			});
			const onCenter = connectorTo("c2", "n", { kind: "center" });
			const onOtherOwner = connectorTo("c3", "m", {
				kind: "connectPoint",
				id: "row:1",
			});
			const pin = { id: "n", type: "pin" } as unknown as ObjectState;
			const state = makeState({
				selection: selectionOf(["n"], {
					kind: "row",
					ranges: [{ anchorId: "0", focusId: "0" }],
				}),
				objects: {
					n: pin,
					c0: onRow0,
					c1: onRow1,
					c2: onCenter,
					c3: onOtherOwner,
				},
				rootIds: ["n", "c0", "c1", "c2", "c3"],
			});

			const next = DeleteCommand.execute(state, rowRegistries);

			// Both ends looked up against the ids they had before: row:1 lands on row:0
			// without then being carried on to the edge.
			expect((next.objects["c0"] as ConnectorState).target.anchor).toEqual({
				kind: "edge",
				side: "left",
				t: 0.25,
			});
			expect((next.objects["c1"] as ConnectorState).target.anchor).toEqual({
				kind: "connectPoint",
				id: "row:0",
			});
			expect(next.objects["c2"]).toBe(onCenter);
			expect(next.objects["c3"]).toBe(onOtherOwner);
			expect(next.commitVersion).toBe(1);
		});

		it("is executable when there is a connector selection", () => {
			const state = makeState({
				objects: {},
				rootIds: [],
				selection: selectionOf(["c1"]),
			});
			expect(DeleteCommand.canExecute(state, registries)).toBe(true);
		});

		it("is not executable when nothing is selected", () => {
			expect(
				DeleteCommand.canExecute(
					makeState({ selection: selectionOf([]), objects: {}, rootIds: [] }),
					registries,
				),
			).toBe(false);
		});
	});
});
