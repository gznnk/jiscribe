import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * The group's structure settle step (groupStructureSettleStep) as the reducer
 * runs it: after every edit, whichever writer left a group with fewer than two
 * members, and never on a transition that adopts a document or a history entry.
 */

/** The id of the contributed command registered below. */
const TAKE_OUT_COMMAND_ID = "probe.takeOutLastMember";

const registries = createTestRegistries();
registries.command.register({
	id: TAKE_OUT_COMMAND_ID,
	label: "Take out the last member",
	canExecute: () => true,
	// Moves g1's last member to the root, leaving g1 itself as it is otherwise.
	execute: (state) => {
		const group = state.objects.g1 as GroupState;
		const memberId = group.childIds[group.childIds.length - 1];
		return {
			...state,
			objects: {
				...state.objects,
				g1: { ...group, childIds: group.childIds.slice(0, -1) } as GroupState,
				[memberId]: {
					...state.objects[memberId],
					parentId: undefined,
				} as ObjectState,
			},
			rootIds: [...state.rootIds, memberId],
			commitVersion: state.commitVersion + 1,
		};
	},
});
const canvasReducer = createCanvasReducer(registries);

const dispatch = (
	state: CanvasControllerState,
	...actions: CanvasAction[]
): CanvasControllerState => actions.reduce(canvasReducer, state);

const command = (commandId: string): CanvasAction => ({
	type: "COMMAND",
	commandId,
});

/** g1 holding r1 and r2, beside r3 at the root. */
const pairGroupDoc: CanvasDoc = {
	version: 1,
	root: [
		{
			id: "g1",
			type: "group",
			children: [rectDoc("r1", 0, 0), rectDoc("r2", 50, 0)],
		},
		rectDoc("r3", 200, 0),
	],
} as unknown as CanvasDoc;

/** g1 holding r1 alone, as a document may load it, beside r3 at the root. */
const singleGroupDoc: CanvasDoc = {
	version: 1,
	root: [
		{ id: "g1", type: "group", children: [rectDoc("r1", 0, 0)] },
		rectDoc("r3", 200, 0),
	],
} as unknown as CanvasDoc;

describe("canvasReducer: groups left with fewer than two members", () => {
	it("dissolves the group a deletion leaves with one member, before the entry is recorded", () => {
		const deleted = dispatch(
			createTestState(pairGroupDoc, { selection: selectionOf(["r2"]) }),
			command("delete"),
		);

		expect(deleted.objects.g1).toBeUndefined();
		expect(deleted.rootIds).toEqual(["r1", "r3"]);
		// The recorded entry is the settled state, not the command's own result.
		expect(deleted.history.present.source.objects).toBe(deleted.objects);
		expect(deleted.history.present.source.rootIds).toEqual(["r1", "r3"]);
	});

	it("dissolves the group a contributed command leaves with one member, the selection following", () => {
		const taken = dispatch(
			createTestState(pairGroupDoc, { selection: selectionOf(["g1"]) }),
			command(TAKE_OUT_COMMAND_ID),
		);

		expect(taken.objects.g1).toBeUndefined();
		expect(taken.rootIds).toEqual(["r1", "r3", "r2"]);
		expect(taken.selection).toEqual(selectionOf(["r1"]));
		expect(taken.history.past).toHaveLength(1);
	});

	it("dissolves a pasted copy of a group loaded with one member, selecting its member", () => {
		const copied = dispatch(
			createTestState(singleGroupDoc, { selection: selectionOf(["g1"]) }),
			command("copy"),
		);
		const clipboard = copied.internalClipboard;
		expect(clipboard).not.toBeNull();

		// A null text stands for an unreadable OS clipboard: the internal copy is pasted.
		const pasted = dispatch(copied, {
			type: "PASTE_CLIPBOARD",
			text: null,
			objects: null,
			partsJson: null,
			html: null,
		});

		const pastedIds = pasted.rootIds.slice(copied.rootIds.length);
		expect(pastedIds).toHaveLength(1);
		const pastedObject = pasted.objects[pastedIds[0]];
		expect(pastedObject.type).toBe("rect");
		expect(pastedObject.parentId).toBeUndefined();
		expect(pasted.selection).toEqual(selectionOf([pastedIds[0]]));
		// The loaded one is left alone: nothing changed what it holds.
		expect(pasted.objects.g1).toBe(copied.objects.g1);
	});

	it("keeps a group loaded with one member through an edit elsewhere", () => {
		const loaded = createTestState(singleGroupDoc, {
			selection: selectionOf(["r3"]),
		});

		const moved = dispatch(loaded, command("move-right"));

		expect(moved.objects.g1).toBe(loaded.objects.g1);
	});

	it("keeps a group with one member that undo brings back, matching the entry restored", () => {
		const loaded = createTestState(singleGroupDoc, {
			selection: selectionOf(["r1"]),
		});
		const deleted = dispatch(loaded, command("delete"));
		expect(deleted.objects.g1).toBeUndefined();

		const undone = dispatch(deleted, command("undo"));

		expect((undone.objects.g1 as GroupState).childIds).toEqual(["r1"]);
		expect(undone.objects).toBe(undone.history.present.source.objects);
		expect(undone.rootIds).toEqual(["g1", "r3"]);

		const redone = dispatch(undone, command("redo"));
		expect(redone.objects).toBe(redone.history.present.source.objects);
	});

	it("keeps a group with one member in a document adopted whole", () => {
		const loaded = createTestState(pairGroupDoc);
		const payload = canvasToState(
			singleGroupDoc,
			registries.objectMapper,
			registries.objectContentResizer,
		);

		for (const type of ["LOAD_DOCUMENT", "SYNC_EXTERNAL"] as const) {
			const adopted = canvasReducer(loaded, {
				type,
				payload,
				doc: singleGroupDoc,
			});
			expect((adopted.objects.g1 as GroupState).childIds).toEqual(["r1"]);
		}
	});
});
