import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * A move drag started with Alt held (duplicateSelectionOnAltDrag) as the
 * reducer runs it: what only the settling and the history recording decide.
 */

const reducer = createCanvasReducer(createTestRegistries());

/** Folds the actions through the reducer. Unfrozen: a mid-drag state holds a copy-on-write view. */
const applyActions = (
	state: CanvasControllerState,
	actions: CanvasAction[],
): CanvasControllerState => actions.reduce(reducer, state);

/** An Alt drag frame on `targetId`, `delta` from where it started; Ctrl keeps snapping out of it. */
const altDrag = (
	type: "dragStart" | "drag" | "dragEnd",
	targetId: string,
	delta: { x: number; y: number },
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "object",
			targetId,
			start: { x: 0, y: 0 },
			last: delta,
			clientLast: delta,
			delta,
			clientDelta: delta,
			mods: { shift: false, alt: true, ctrl: true, meta: false },
		},
	}) as unknown as CanvasAction;

/** The IDs `after` holds that `before` did not. */
const addedIds = (
	before: CanvasControllerState,
	after: CanvasControllerState,
): string[] =>
	Object.keys(after.objects).filter((id) => !(id in before.objects));

const edgesOf = (state: CanvasControllerState, id: string) => {
	const { cx, cy, width, height } = state.objects[id] as unknown as {
		cx: number;
		cy: number;
		width: number;
		height: number;
	};
	return {
		left: cx - width / 2,
		right: cx + width / 2,
		top: cy - height / 2,
		bottom: cy + height / 2,
	};
};

/** g1 holding r1 (0..40) and r2 (100..140), both on y 0..40. */
const groupDoc = {
	version: 1,
	root: [
		{
			id: "g1",
			type: "group",
			children: [rectDoc("r1", 0, 0, 40), rectDoc("r2", 100, 0, 40)],
		},
	],
} as unknown as CanvasDoc;

describe("canvasReducer: Alt drag duplicate", () => {
	it("leaves one history entry, whose undo takes the copy away", () => {
		const state = createTestState(
			{ version: 1, root: [rectDoc("r1", 0, 0, 40)] } as unknown as CanvasDoc,
			{ selection: selectionOf(["r1"]) },
		);
		const started = applyActions(state, [
			altDrag("dragStart", "r1", { x: 10, y: 10 }),
		]);
		const released = applyActions(started, [
			altDrag("drag", "r1", { x: 60, y: 0 }),
			altDrag("dragEnd", "r1", { x: 60, y: 0 }),
		]);

		expect(started.history.past).toHaveLength(0);
		expect(addedIds(state, released)).toHaveLength(1);
		expect(released.history.past).toHaveLength(1);

		const undone = applyActions(released, [
			{ type: "COMMAND", commandId: "undo" },
		]);
		expect(Object.keys(undone.objects)).toEqual(["r1"]);
		expect(undone.rootIds).toEqual(["r1"]);
		expect(edgesOf(undone, "r1")).toEqual(edgesOf(state, "r1"));
	});

	it("puts the copy into the snapshot every frame is drawn and rebuilt from, untouched by the settling", () => {
		const state = createTestState(groupDoc, { selection: selectionOf(["r1"]) });
		const started = applyActions(state, [
			altDrag("dragStart", "r1", { x: 10, y: 10 }),
		]);

		const [copyId] = addedIds(state, started);
		const startObjects = started.drag!.startSnapshot.objects;
		expect(startObjects[copyId]).toBeDefined();
		expect(startObjects.g1).toBe(started.objects.g1);
		expect((startObjects.g1 as GroupState).childIds).toEqual([
			"r1",
			copyId,
			"r2",
		]);
		const movePreview =
			started.drag?.kind === "move" ? started.drag.movePreview : undefined;
		expect(movePreview?.translatedIds.has(copyId)).toBe(true);
		expect(movePreview?.startObjects).toBe(startObjects);
	});

	it("fits the group's frame to a copy moved outside it, on release", () => {
		const state = createTestState(groupDoc, { selection: selectionOf(["r1"]) });
		const loadedEdges = edgesOf(state, "g1");
		const released = applyActions(state, [
			altDrag("dragStart", "r1", { x: 10, y: 10 }),
			altDrag("drag", "r1", { x: 0, y: 100 }),
			altDrag("dragEnd", "r1", { x: 0, y: 100 }),
		]);

		const [copyId] = addedIds(state, released);
		expect(released.objects[copyId].parentId).toBe("g1");
		expect(edgesOf(released, "r1")).toEqual(edgesOf(state, "r1"));
		expect(edgesOf(released, "g1")).toEqual({ ...loadedEdges, bottom: 140 });
	});

	describe("a release that leaves the copies where they started", () => {
		/** Alt drag of `targetId` going far, then released back where it started. */
		const releaseUnmoved = (state: CanvasControllerState, targetId: string) =>
			applyActions(state, [
				altDrag("dragStart", targetId, { x: 10, y: 10 }),
				altDrag("drag", targetId, { x: 60, y: 60 }),
				altDrag("dragEnd", targetId, { x: 0, y: 0 }),
			]);

		/** What the release must leave as the drag found it, once every settle step has run. */
		const expectUntouched = (
			released: CanvasControllerState,
			state: CanvasControllerState,
		) => {
			expect(released.objects).toBe(state.objects);
			expect(released.rootIds).toEqual(state.rootIds);
			expect(released.history.present).toBe(state.history.present);
			expect(released.saveRequest.version).toBe(state.saveRequest.version);
			expect(released.commitVersion).toBe(state.commitVersion);
		};

		it("puts the document back and records nothing", () => {
			const state = createTestState(
				{ version: 1, root: [rectDoc("r1", 0, 0, 40)] } as unknown as CanvasDoc,
				{ selection: selectionOf(["r1"]) },
			);
			expectUntouched(releaseUnmoved(state, "r1"), state);
		});

		it("leaves the group around a grouped shape as it was", () => {
			const state = createTestState(groupDoc, {
				selection: selectionOf(["r1"]),
			});
			const released = releaseUnmoved(state, "r1");

			expectUntouched(released, state);
			expect(released.objects.g1).toBe(state.objects.g1);
		});

		it("keeps a group holding the shape alone", () => {
			const state = createTestState(
				{
					version: 1,
					root: [
						{ id: "g1", type: "group", children: [rectDoc("r1", 0, 0, 40)] },
					],
				} as unknown as CanvasDoc,
				{ selection: selectionOf(["r1"]) },
			);
			expect((state.objects.g1 as GroupState).childIds).toEqual(["r1"]);
			const released = releaseUnmoved(state, "r1");

			expectUntouched(released, state);
			expect(released.objects.g1).toBe(state.objects.g1);
		});

		it("keeps a group holding the shape alone when the objects are no longer the ones history records", () => {
			const loaded = createTestState(
				{
					version: 1,
					root: [
						{ id: "g1", type: "group", children: [rectDoc("r1", 0, 0, 40)] },
					],
				} as unknown as CanvasDoc,
				{ selection: selectionOf(["r1"]) },
			);
			// As a rewrite that is no commit leaves it (REMEASURE_TEXT, a preview).
			const state = { ...loaded, objects: { ...loaded.objects } };
			expect(state.objects).not.toBe(state.history.present.source.objects);
			const released = releaseUnmoved(state, "r1");

			expectUntouched(released, state);
			expect(released.objects.g1).toBe(state.objects.g1);
		});
	});
});
