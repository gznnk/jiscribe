import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { deepFreezeState } from "../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { MULTI_SELECT_GROUP } from "../../../selection/readers/createMultiSelectGroup";
import { listObjectBBoxEntries } from "../../../utils/extent/listObjectBBoxEntries";
import type { Gesture } from "../../recognizer/GestureRecognizerTypes";
import type { Mods } from "../../registry/ObjectBehaviorTypes";
import { handleGesture } from "../handleGesture";

/**
 * A move drag started with Alt held copies the selection and moves the copies
 * (duplicateSelectionOnAltDrag), as handleGesture runs it.
 */

const registries = createTestRegistries();

const NO_MODS: Mods = { shift: false, alt: false, ctrl: false, meta: false };
const ALT: Partial<Mods> = { alt: true };

const rect = (id: string, cx: number, cy: number, parentId?: string) =>
	({
		id,
		type: "rect",
		parentId,
		cx,
		cy,
		width: 40,
		height: 40,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as ObjectState;

const group = (id: string, childIds: string[], cx: number, cy: number) =>
	({
		id,
		type: "group",
		childIds,
		cx,
		cy,
		width: 140,
		height: 40,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as ObjectState;

/** A connector between two shapes, or from one to a free point when `targetOwnerId` is null. */
const connector = (
	id: string,
	sourceOwnerId: string,
	targetOwnerId: string | null,
) =>
	({
		id,
		type: "connector",
		points: [],
		source: { owner: { id: sourceOwnerId }, anchor: { kind: "center" } },
		target:
			targetOwnerId === null
				? { anchor: { kind: "free", point: { x: 700, y: 300 } } }
				: { owner: { id: targetOwnerId }, anchor: { kind: "center" } },
	}) as unknown as ObjectState;

const stateOf = (
	objects: ObjectState[],
	rootIds: string[],
	selectedIds: string[],
	extra: Partial<CanvasControllerState> = {},
): CanvasControllerState => {
	const base = createInitialControllerState(
		{ version: 1, root: [] } as unknown as CanvasDoc,
		registries,
	);
	return deepFreezeState({
		...base,
		objects: Object.fromEntries(objects.map((object) => [object.id, object])),
		rootIds,
		selection: selectionOf(selectedIds),
		...extra,
	});
};

/** A drag on the object `targetId` that has come `delta` from where it started. */
const dragGesture = (
	type: "dragStart" | "drag" | "dragEnd",
	targetId: string,
	delta: { x: number; y: number },
	mods: Partial<Mods> = {},
	pointerType = "mouse",
): Gesture =>
	({
		type,
		button: 0,
		pointerType,
		targetKind: "object",
		targetId,
		start: { x: 0, y: 0 },
		last: delta,
		clientLast: delta,
		delta,
		clientDelta: delta,
		mods: { ...NO_MODS, ...mods },
	}) as unknown as Gesture;

/** Runs the gestures in order, each from the state the previous one left. */
const run = (state: CanvasControllerState, ...gestures: Gesture[]) =>
	gestures.reduce(
		(current, gesture) => handleGesture(current, gesture, registries),
		state,
	);

const centerOf = (state: CanvasControllerState, id: string) => {
	const { cx, cy } = state.objects[id] as unknown as { cx: number; cy: number };
	return { cx, cy };
};

/** The IDs `after` holds that `before` did not. */
const addedIds = (
	before: CanvasControllerState,
	after: CanvasControllerState,
): string[] =>
	Object.keys(after.objects).filter((id) => !(id in before.objects));

/** 50 px right and 30 px down: far from every edge and center of the originals, so nothing snaps. */
const FAR = { x: 50, y: 30 };

describe("handleGesture - Alt drag duplicates the selection", () => {
	it("leaves the original where it was and moves a selected copy by the drag", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("drag", "r1", FAR, ALT),
			dragGesture("dragEnd", "r1", FAR, ALT),
		);

		const [copyId] = addedIds(state, released);
		expect(addedIds(state, released)).toHaveLength(1);
		expect(released.objects.r1).toBe(state.objects.r1);
		expect(centerOf(released, copyId)).toEqual({ cx: 150, cy: 130 });
		expect(released.rootIds).toEqual(["r1", copyId]);
		expect(released.selection.objectIds).toEqual([copyId]);
	});

	it("moves the original and copies nothing without Alt", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }),
			dragGesture("dragEnd", "r1", FAR),
		);

		expect(addedIds(state, released)).toEqual([]);
		expect(centerOf(released, "r1")).toEqual({ cx: 150, cy: 130 });
	});

	it("decides at dragStart alone: releasing Alt mid-drag keeps the copy", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("drag", "r1", FAR),
			dragGesture("dragEnd", "r1", FAR),
		);

		const [copyId] = addedIds(state, released);
		expect(released.objects.r1).toBe(state.objects.r1);
		expect(centerOf(released, copyId)).toEqual({ cx: 150, cy: 130 });
	});

	it("decides at dragStart alone: pressing Alt mid-drag copies nothing", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }),
			dragGesture("drag", "r1", FAR, ALT),
			dragGesture("dragEnd", "r1", FAR, ALT),
		);

		expect(addedIds(state, released)).toEqual([]);
		expect(centerOf(released, "r1")).toEqual({ cx: 150, cy: 130 });
	});

	it("copies nothing on a touch drag", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT, "touch"),
			dragGesture("dragEnd", "r1", FAR, ALT, "touch"),
		);

		expect(addedIds(state, released)).toEqual([]);
		expect(centerOf(released, "r1")).toEqual({ cx: 150, cy: 130 });
	});

	it("selects an unselected shape first and copies that alone", () => {
		const state = stateOf(
			[rect("r1", 100, 100), rect("r2", 300, 100)],
			["r1", "r2"],
			["r2"],
		);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("dragEnd", "r1", FAR, ALT),
		);

		const [copyId] = addedIds(state, released);
		expect(addedIds(state, released)).toHaveLength(1);
		expect(released.objects[copyId]).toMatchObject({ type: "rect" });
		expect(centerOf(released, copyId)).toEqual({ cx: 150, cy: 130 });
		expect(released.objects.r1).toBe(state.objects.r1);
		expect(released.objects.r2).toBe(state.objects.r2);
		expect(released.selection.objectIds).toEqual([copyId]);
	});

	it("copies a group with its children and a shape beside it, at the root", () => {
		const state = stateOf(
			[
				group("g1", ["a", "b"], 150, 100),
				rect("a", 100, 100, "g1"),
				rect("b", 200, 100, "g1"),
				rect("r3", 100, 300),
			],
			["g1", "r3"],
			["g1", "r3"],
		);
		const released = run(
			state,
			dragGesture("dragStart", "r3", { x: 10, y: 10 }, ALT),
			dragGesture("dragEnd", "r3", FAR, { alt: true, ctrl: true }),
		);

		expect(addedIds(state, released)).toHaveLength(4);
		const [groupCopyId, rectCopyId] = released.rootIds.slice(2);
		expect(released.rootIds.slice(0, 2)).toEqual(["g1", "r3"]);
		expect(released.selection.objectIds).toEqual([groupCopyId, rectCopyId]);
		const groupCopy = released.objects[groupCopyId] as GroupState;
		expect(groupCopy.parentId).toBeUndefined();
		expect(groupCopy.childIds).toHaveLength(2);
		expect(groupCopy.childIds).not.toContain("a");
		expect(centerOf(released, groupCopy.childIds[0])).toEqual({
			cx: 150,
			cy: 130,
		});
		expect(centerOf(released, rectCopyId)).toEqual({ cx: 150, cy: 330 });
		for (const id of ["g1", "a", "b", "r3"]) {
			expect(released.objects[id]).toBe(state.objects[id]);
		}
	});

	it("puts the copy of a grouped shape inside the same group, right after it", () => {
		const state = stateOf(
			[
				group("g1", ["a", "b"], 150, 100),
				rect("a", 100, 100, "g1"),
				rect("b", 200, 100, "g1"),
			],
			["g1"],
			["a"],
		);
		const released = run(
			state,
			dragGesture("dragStart", "a", { x: 10, y: 10 }, ALT),
			dragGesture("dragEnd", "a", FAR, { alt: true, ctrl: true }),
		);

		const [copyId] = addedIds(state, released);
		expect(released.rootIds).toEqual(["g1"]);
		expect((released.objects.g1 as GroupState).childIds).toEqual([
			"a",
			copyId,
			"b",
		]);
		expect(released.objects[copyId].parentId).toBe("g1");
		expect(centerOf(released, "a")).toEqual({ cx: 100, cy: 100 });
		expect(centerOf(released, copyId)).toEqual({ cx: 150, cy: 130 });
	});

	it("copies a connector between copied shapes, its ends on the copies, and not one leading to an uncopied shape", () => {
		const state = stateOf(
			[
				rect("r1", 100, 100),
				rect("r2", 300, 100),
				rect("r3", 500, 100),
				connector("c12", "r1", "r2"),
				connector("c23", "r2", "r3"),
			],
			["r1", "r2", "r3", "c12", "c23"],
			["r1", "r2"],
		);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("dragEnd", "r1", FAR, { alt: true, ctrl: true }),
		);

		const copiedConnectors = addedIds(state, released)
			.map((id) => released.objects[id])
			.filter(
				(object): object is ConnectorState => object.type === "connector",
			);
		expect(copiedConnectors).toHaveLength(1);
		const [copiedConnector] = copiedConnectors;
		const [copyOfR1, copyOfR2] = released.selection.objectIds;
		expect(copiedConnector.source).toMatchObject({ owner: { id: copyOfR1 } });
		expect(copiedConnector.target).toMatchObject({ owner: { id: copyOfR2 } });
		expect(released.objects.c12).toBe(state.objects.c12);
		expect(released.objects.c23).toBe(state.objects.c23);
	});

	it("copies a connector from a copied shape to a free point, its free end left where it was", () => {
		const state = stateOf(
			[rect("r1", 100, 100), connector("c1", "r1", null)],
			["r1", "c1"],
			["r1"],
		);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("dragEnd", "r1", FAR, { alt: true, ctrl: true }),
		);

		const copiedConnectors = addedIds(state, released)
			.map((id) => released.objects[id])
			.filter(
				(object): object is ConnectorState => object.type === "connector",
			);
		expect(copiedConnectors).toHaveLength(1);
		const [copiedConnector] = copiedConnectors;
		expect(copiedConnector.source).toMatchObject({
			owner: { id: released.selection.objectIds[0] },
		});
		expect(copiedConnector.target).toEqual(
			(state.objects.c1 as ConnectorState).target,
		);
		expect(released.objects.c1).toBe(state.objects.c1);
	});

	it("rebuilds the drag's start snapshot over the copies", () => {
		const state = stateOf(
			[rect("r1", 100, 100), rect("r2", 300, 100)],
			["r1", "r2"],
			["r1", "r2"],
			{
				multiSelectGroup: {
					...(group(MULTI_SELECT_GROUP.ID, [], 200, 100) as GroupState),
					lockAspectRatio: false,
				},
			},
		);
		const started = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
		);

		const snapshot = started.drag!.startSnapshot;
		const copyIds = started.selection.objectIds;
		expect(copyIds).toHaveLength(2);
		// What the drag opened on is kept apart from the snapshot, copies left out.
		expect(started.drag?.objectsBeforeDrag).toBe(state.objects);
		expect(snapshot.objects).not.toBe(state.objects);
		expect(snapshot.objects).toBe(
			started.drag?.kind === "move"
				? started.drag.movePreview?.startObjects
				: undefined,
		);
		expect(Object.keys(snapshot.objects).sort()).toEqual(
			[...Object.keys(state.objects), ...copyIds].sort(),
		);
		expect(snapshot.selectedIds).toEqual(copyIds);
		expect([...snapshot.selectedIdsWithDescendants].sort()).toEqual(
			[...copyIds].sort(),
		);
		expect(snapshot.keyPoints[copyIds[0]]).toBe(snapshot.keyPoints.r1);
		expect(snapshot.bboxes[copyIds[1]]).toBe(snapshot.bboxes.r2);
		expect(snapshot.bboxEntries).toContainEqual({
			id: copyIds[1],
			bbox: snapshot.bboxes.r2,
		});
		expect(snapshot.bboxEntries).toEqual(
			listObjectBBoxEntries(snapshot.bboxes),
		);
		expect(snapshot.multiSelectGroup).toMatchObject({
			cx: 200,
			cy: 100,
			lockAspectRatio: false,
		});
		expect(started.multiSelectGroup).toMatchObject({
			cx: 210,
			cy: 110,
			lockAspectRatio: false,
		});
		expect(snapshot.keyPoints[MULTI_SELECT_GROUP.ID].topLeft).toEqual({
			x: 80,
			y: 80,
		});
	});

	it("takes the copy back, uncommitted, when it snaps back onto the original it starts over", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 4, y: 3 }, ALT),
			dragGesture("dragEnd", "r1", { x: 4, y: 3 }, ALT),
		);

		expect(released.objects).toBe(state.objects);
		expect(released.rootIds).toBe(state.rootIds);
		expect(released.selection.objectIds).toEqual(["r1"]);
		expect(released.commitVersion).toBe(state.commitVersion);
		expect(released.drag).toBeNull();
	});

	it("takes the copy back when snapped back with float residue, off whole coordinates", () => {
		// Left edge at 100: 3.2 right snaps back by 100 - 103.2, which leaves
		// a delta a few 1e-15 off zero.
		const state = stateOf([rect("r1", 120, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 3.2, y: 0 }, ALT),
			dragGesture("dragEnd", "r1", { x: 3.2, y: 0 }, ALT),
		);

		expect(released.objects).toBe(state.objects);
		expect(released.commitVersion).toBe(state.commitVersion);
	});

	it("takes the copy back when released where it started after going far", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("drag", "r1", FAR, ALT),
			dragGesture("dragEnd", "r1", { x: 0, y: 0 }, { alt: true, ctrl: true }),
		);

		expect(released.objects).toBe(state.objects);
		expect(released.selection.objectIds).toEqual(["r1"]);
		expect(released.commitVersion).toBe(state.commitVersion);
	});

	it("keeps a copy released 1px off its original, snapping off", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("dragEnd", "r1", { x: 1, y: 0 }, { alt: true, ctrl: true }),
		);

		const [copyId] = addedIds(state, released);
		expect(centerOf(released, copyId)).toEqual({ cx: 101, cy: 100 });
		expect(released.objects.r1).toBe(state.objects.r1);
		expect(released.commitVersion).toBe(state.commitVersion + 1);
	});

	it("puts the multi-selection and its group back when the copies end where they started", () => {
		const multiSelectGroup = {
			...(group(MULTI_SELECT_GROUP.ID, [], 200, 100) as GroupState),
			lockAspectRatio: false,
		};
		const state = stateOf(
			[rect("r1", 100, 100), rect("r2", 300, 100)],
			["r1", "r2"],
			["r1", "r2"],
			{ multiSelectGroup },
		);
		const released = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
			dragGesture("dragEnd", "r1", { x: 0, y: 0 }, { alt: true, ctrl: true }),
		);

		expect(released.objects).toBe(state.objects);
		expect(released.selection.objectIds).toEqual(["r1", "r2"]);
		expect(released.multiSelectGroup).toBe(state.multiSelectGroup);
	});

	it("commits once, at the release", () => {
		const state = stateOf([rect("r1", 100, 100)], ["r1"], ["r1"]);
		const started = run(
			state,
			dragGesture("dragStart", "r1", { x: 10, y: 10 }, ALT),
		);
		const released = run(started, dragGesture("dragEnd", "r1", FAR, ALT));

		expect(started.commitVersion).toBe(state.commitVersion);
		expect(released.commitVersion).toBe(state.commitVersion + 1);
	});
});
