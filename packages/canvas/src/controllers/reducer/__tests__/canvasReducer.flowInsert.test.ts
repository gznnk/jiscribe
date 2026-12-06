import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { FIGURE_CREATED_HEIGHT } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { FLOW_INSERT_COMMAND_IDS } from "../../commands/flow/flowInsertChildTypes";
import { flowInsertControlAction } from "../../gestures/handlers/controls/flow/flowInsertControlAction";
import { commandAction } from "../../gestures/handlers/menu/utils/menuActions";
import {
	createCanvasRegistries,
	createTestRegistries,
} from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * A flow's "+": a click on it opens the context menu for its place, and the menu's
 * items (the commands of InsertFlowChildCommands) put a paragraph (left uncommitted, with its editor open) or a figure
 * (committed and selected) in there.
 */

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const dispatch = (
	state: CanvasControllerState,
	...actions: CanvasAction[]
): CanvasControllerState => actions.reduce(reducer, state);

// Flow `f`, 300 wide at (0, 0), default padding 24 and gap 16, holding the texts
// `a` and `b`; `outside` is a rect beside it.
const flowDoc = {
	version: 1,
	root: [
		{
			id: "f",
			type: "flow",
			x: 0,
			y: 0,
			width: 300,
			children: [
				{ id: "a", type: "text", x: 0, y: 0, text: "First" },
				{ id: "b", type: "text", x: 0, y: 0, text: "Second" },
			],
		},
		{
			id: "outside",
			type: "rect",
			x: 400,
			y: 0,
			width: 40,
			height: 40,
		},
	],
} as unknown as CanvasDoc;

const NO_MODS = { shift: false, alt: false, ctrl: false, meta: false };

/** A gesture of `type` on `target`, at (10, 10) on the screen. */
const gesture = (
	type: "pressed" | "click" | "doubleClick" | "dragStart" | "drag" | "dragEnd",
	target: Record<string, unknown>,
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			...target,
			start: { x: 10, y: 10 },
			last: { x: 10, y: 10 },
			clientLast: { x: 10, y: 10 },
			delta: { x: 0, y: 0 },
			clientDelta: { x: 0, y: 0 },
			mods: NO_MODS,
		},
	}) as unknown as CanvasAction;

const plusTarget = (index: number) => ({
	targetKind: "control",
	targetId: "f",
	targetAction: flowInsertControlAction(index),
});

const menuItemTarget = (childType: "text" | "figure") => ({
	targetKind: "menu",
	targetId: "context-menu",
	targetAction: commandAction(FLOW_INSERT_COMMAND_IDS[childType]),
});

/** A press and a click on the "+" at `index`. */
const pressPlus = (index: number): CanvasAction[] => [
	gesture("pressed", plusTarget(index)),
	gesture("click", plusTarget(index)),
];

/** A press and a click on the menu item putting in `childType`. */
const chooseItem = (childType: "text" | "figure"): CanvasAction[] => [
	gesture("pressed", menuItemTarget(childType)),
	gesture("click", menuItemTarget(childType)),
];

const flowSelected = createTestState(flowDoc, {
	selection: selectionOf(["f"]),
});

const childIdsOf = (state: CanvasControllerState): string[] =>
	(state.objects.f as unknown as FlowState).childIds;

/** The id `childIds` holds now that `before` did not. */
const insertedIdOf = (
	before: CanvasControllerState,
	after: CanvasControllerState,
): string => {
	const added = childIdsOf(after).filter(
		(id) => !childIdsOf(before).includes(id),
	);
	expect(added).toHaveLength(1);
	return added[0];
};

const topOf = (state: CanvasControllerState, id: string): number => {
	const { cy, height } = state.objects[id] as unknown as {
		cy: number;
		height: number;
	};
	return cy - height / 2;
};

const bottomOf = (state: CanvasControllerState, id: string): number =>
	topOf(state, id) +
	(state.objects[id] as unknown as { height: number }).height;

/** Each child's top is one gap below the bottom of the one above. */
const expectStacked = (state: CanvasControllerState): void => {
	const ids = childIdsOf(state);
	expect(topOf(state, ids[0])).toBe(24);
	for (let i = 1; i < ids.length; i++) {
		expect(topOf(state, ids[i])).toBe(bottomOf(state, ids[i - 1]) + 16);
	}
};

describe("a flow's insert control", () => {
	it("opens the context menu for its place on a click, leaving the selection alone", () => {
		const pressed = dispatch(flowSelected, gesture("pressed", plusTarget(1)));
		expect(pressed.selection).toEqual(flowSelected.selection);
		const clicked = dispatch(pressed, gesture("click", plusTarget(1)));
		expect(clicked.contextMenuPosition).toEqual({
			clientX: 10,
			clientY: 10,
			flowInsert: { flowId: "f", index: 1 },
		});
		expect(clicked.selection).toEqual(flowSelected.selection);
		expect(clicked.objects).toBe(flowSelected.objects);
	});

	it("opens the context menu on a double click too", () => {
		const doubleClicked = dispatch(
			flowSelected,
			gesture("pressed", plusTarget(1)),
			gesture("doubleClick", plusTarget(1)),
		);
		expect(doubleClicked.contextMenuPosition?.flowInsert).toEqual({
			flowId: "f",
			index: 1,
		});
	});

	it("moves nothing when dragged", () => {
		const target = plusTarget(0);
		const released = dispatch(
			flowSelected,
			gesture("pressed", target),
			gesture("dragStart", target),
			gesture("drag", target),
			gesture("dragEnd", target),
		);
		expect(released.objects).toBe(flowSelected.objects);
		expect(released.selection).toEqual(flowSelected.selection);
		expect(released.history).toBe(flowSelected.history);
		expect(released.contextMenuPosition).toBeNull();
	});

	it("opens nothing for a place past the flow's last child", () => {
		const clicked = dispatch(flowSelected, ...pressPlus(3));
		expect(clicked.contextMenuPosition).toBeNull();
	});
});

describe("a flow's insert menu: Paragraph", () => {
	it.each([
		[0, ["new", "a", "b"]],
		[1, ["a", "new", "b"]],
		[2, ["a", "b", "new"]],
	])(
		"puts an empty paragraph in at %i, stacks it and opens its editor, recording nothing",
		(index, expectedOrder) => {
			const inserted = dispatch(
				flowSelected,
				...pressPlus(index),
				...chooseItem("text"),
			);
			const newId = insertedIdOf(flowSelected, inserted);
			expect(["f", "a", "b", "outside"]).not.toContain(newId);
			expect(childIdsOf(inserted)).toEqual(
				expectedOrder.map((id) => (id === "new" ? newId : id)),
			);
			expect(inserted.objects[newId]).toMatchObject({
				type: "text",
				parentId: "f",
				textLayout: "block",
				width: 252,
			});
			expectStacked(inserted);
			expect(inserted.contextMenuPosition).toBeNull();
			expect(inserted.selection.objectIds).toEqual([newId]);
			expect(inserted.mode).toMatchObject({
				kind: "textEdit",
				draft: { text: "", uncommittedInsertion: true },
			});
			expect(inserted.history).toEqual(flowSelected.history);
			expect(inserted.commitVersion).toBe(flowSelected.commitVersion);
		},
	);

	it("records the paragraph and what is typed into it as one entry, which undo takes back exactly", () => {
		const inserted = dispatch(
			flowSelected,
			...pressPlus(1),
			...chooseItem("text"),
		);
		const newId = insertedIdOf(flowSelected, inserted);
		const typed = dispatch(
			inserted,
			{ type: "UPDATE_TEXT_EDIT", text: "Inserted" },
			{ type: "END_TEXT_EDIT", commit: true },
		);
		expect(typed.objects[newId]).toMatchObject({
			text: { body: { text: "Inserted" } },
		});
		expect(childIdsOf(typed)).toEqual(["a", newId, "b"]);
		expectStacked(typed);
		expect(typed.history.past).toHaveLength(
			flowSelected.history.past.length + 1,
		);

		const undone = dispatch(typed, { type: "COMMAND", commandId: "undo" });
		expect(undone.objects).toEqual(flowSelected.objects);
		expect(undone.rootIds).toEqual(flowSelected.rootIds);
	});

	it("takes the paragraph out again, recording nothing, when its edit commits empty", () => {
		const inserted = dispatch(
			flowSelected,
			...pressPlus(1),
			...chooseItem("text"),
		);
		const committed = dispatch(inserted, {
			type: "END_TEXT_EDIT",
			commit: true,
		});
		expect(childIdsOf(committed)).toEqual(["a", "b"]);
		expect(committed.objects).toEqual(flowSelected.objects);
		expect(committed.mode.kind).toBe("normal");
		expect(committed.selection.objectIds).toEqual(["f"]);
		expect(committed.history).toEqual(flowSelected.history);
	});

	it("takes the paragraph out on a cancel, whatever was typed into it", () => {
		const inserted = dispatch(
			flowSelected,
			...pressPlus(0),
			...chooseItem("text"),
		);
		const cancelled = dispatch(
			inserted,
			{ type: "UPDATE_TEXT_EDIT", text: "Discarded" },
			{ type: "END_TEXT_EDIT", commit: false },
		);
		expect(cancelled.objects).toEqual(flowSelected.objects);
		expect(cancelled.mode.kind).toBe("normal");
		expect(cancelled.selection.objectIds).toEqual(["f"]);
		expect(cancelled.history).toEqual(flowSelected.history);
	});

	it("takes the paragraph out when a press elsewhere ends its edit empty, the press choosing what is selected", () => {
		const inserted = dispatch(
			flowSelected,
			...pressPlus(2),
			...chooseItem("text"),
		);
		const outsideTarget = { targetKind: "object", targetId: "outside" };
		const pressedAway = dispatch(
			inserted,
			gesture("pressed", outsideTarget),
			gesture("click", outsideTarget),
		);
		expect(childIdsOf(pressedAway)).toEqual(["a", "b"]);
		expect(pressedAway.objects).toEqual(flowSelected.objects);
		expect(pressedAway.selection.objectIds).toEqual(["outside"]);
		expect(pressedAway.history).toEqual(flowSelected.history);
	});

	it("leaves no paragraph taken out in the snapshot of the touch drag whose start ended its edit", () => {
		const inserted = dispatch(
			flowSelected,
			...pressPlus(2),
			...chooseItem("text"),
		);
		const newId = insertedIdOf(flowSelected, inserted);
		const touchOn = (type: "pressed" | "dragStart"): CanvasAction => {
			const action = gesture(type, {
				targetKind: "object",
				targetId: "outside",
			});
			return {
				...action,
				gesture: {
					...(action as { gesture: object }).gesture,
					pointerType: "touch",
				},
			} as unknown as CanvasAction;
		};
		const started = dispatch(
			inserted,
			touchOn("pressed"),
			touchOn("dragStart"),
		);
		expect(started.objects[newId]).toBeUndefined();
		expect(started.drag?.startSnapshot.objects[newId]).toBeUndefined();
		expect(
			(started.drag?.startSnapshot.objects.f as unknown as FlowState).childIds,
		).toEqual(["a", "b"]);
	});

	it("takes out a paragraph left empty as a commit of its own when another commit recorded it meanwhile", () => {
		const inserted = dispatch(
			flowSelected,
			...pressPlus(1),
			...chooseItem("text"),
		);
		const newId = insertedIdOf(flowSelected, inserted);
		// What another commit during the edit would leave: the paragraph recorded.
		const recordedMeanwhile: CanvasControllerState = {
			...inserted,
			history: {
				...inserted.history,
				present: {
					...inserted.history.present,
					source: {
						...inserted.history.present.source,
						objects: inserted.objects,
					},
				},
			},
		};
		const committed = dispatch(recordedMeanwhile, {
			type: "END_TEXT_EDIT",
			commit: true,
		});
		expect(committed.objects[newId]).toBeUndefined();
		expect(committed.commitVersion).toBe(recordedMeanwhile.commitVersion + 1);
		expect(committed.history.past).toHaveLength(
			recordedMeanwhile.history.past.length + 1,
		);
	});
});

describe("a flow's insert menu: Figure", () => {
	it.each([
		[0, ["new", "a", "b"]],
		[1, ["a", "new", "b"]],
		[2, ["a", "b", "new"]],
	])(
		"puts an empty figure in at %i, selected and recorded as one entry",
		(index, expectedOrder) => {
			const inserted = dispatch(
				flowSelected,
				...pressPlus(index),
				...chooseItem("figure"),
			);
			const newId = insertedIdOf(flowSelected, inserted);
			expect(childIdsOf(inserted)).toEqual(
				expectedOrder.map((id) => (id === "new" ? newId : id)),
			);
			expect(inserted.objects[newId]).toMatchObject({
				type: "figure",
				parentId: "f",
				width: 252,
				height: FIGURE_CREATED_HEIGHT,
				childIds: [],
			});
			expectStacked(inserted);
			expect(inserted.selection.objectIds).toEqual([newId]);
			expect(inserted.mode.kind).toBe("normal");
			expect(inserted.history.past).toHaveLength(
				flowSelected.history.past.length + 1,
			);

			const undone = dispatch(inserted, { type: "COMMAND", commandId: "undo" });
			expect(undone.objects).toEqual(flowSelected.objects);
		},
	);

	it("makes a fresh id on every insertion", () => {
		const once = dispatch(
			flowSelected,
			...pressPlus(0),
			...chooseItem("figure"),
		);
		const twice = dispatch(
			{ ...once, selection: selectionOf(["f"]) },
			...pressPlus(0),
			...chooseItem("figure"),
		);
		const firstId = insertedIdOf(flowSelected, once);
		const secondId = insertedIdOf(once, twice);
		expect(secondId).not.toBe(firstId);
	});
});

describe("a flow's insert menu, against a place gone stale", () => {
	it("only closes the menu when the place lies past the flow's children now", () => {
		const opened = dispatch(flowSelected, ...pressPlus(2));
		const shrunk: CanvasControllerState = {
			...opened,
			contextMenuPosition: {
				clientX: 10,
				clientY: 10,
				flowInsert: { flowId: "f", index: 3 },
			},
		};
		const chosen = dispatch(shrunk, ...chooseItem("figure"));
		expect(chosen.objects).toBe(shrunk.objects);
		expect(chosen.contextMenuPosition).toBeNull();
	});

	it("only closes the menu when the place names no flow", () => {
		const opened: CanvasControllerState = {
			...flowSelected,
			contextMenuPosition: {
				clientX: 10,
				clientY: 10,
				flowInsert: { flowId: "outside", index: 0 },
			},
		};
		const chosen = dispatch(opened, ...chooseItem("text"));
		expect(chosen.objects).toBe(opened.objects);
		expect(chosen.mode.kind).toBe("normal");
		expect(chosen.contextMenuPosition).toBeNull();
	});

	it("only closes the menu when the canvas does not register the type", () => {
		const restricted = createCanvasRegistries({
			objectTypes: ["flow", "text", "rect"],
		});
		const restrictedReducer = createCanvasReducer(restricted);
		const opened: CanvasControllerState = {
			...flowSelected,
			contextMenuPosition: {
				clientX: 10,
				clientY: 10,
				flowInsert: { flowId: "f", index: 0 },
			},
		};
		const chosen = chooseItem("figure").reduce(restrictedReducer, opened);
		expect(chosen.objects).toBe(opened.objects);
		expect(chosen.contextMenuPosition).toBeNull();
	});
});

describe('the flow insert commands, outside the menu a flow\'s "+" opens', () => {
	it.each(Object.values(FLOW_INSERT_COMMAND_IDS))(
		"%s is unavailable and does nothing with no place set",
		(commandId) => {
			const command = registries.command.get(commandId);
			expect(command?.canExecute(flowSelected, registries)).toBe(false);
			const run = dispatch(flowSelected, { type: "COMMAND", commandId });
			expect(run.objects).toBe(flowSelected.objects);
			expect(run.selection).toBe(flowSelected.selection);
			expect(run.mode).toBe(flowSelected.mode);
			expect(run.history).toBe(flowSelected.history);
		},
	);

	it("leaves the command of a type the canvas does not register unavailable, the place set", () => {
		const restricted = createCanvasRegistries({
			objectTypes: ["flow", "text", "rect"],
		});
		const opened: CanvasControllerState = {
			...flowSelected,
			contextMenuPosition: {
				clientX: 10,
				clientY: 10,
				flowInsert: { flowId: "f", index: 0 },
			},
		};
		expect(
			restricted.command
				.get(FLOW_INSERT_COMMAND_IDS.figure)
				?.canExecute(opened, restricted),
		).toBe(false);
		expect(
			restricted.command
				.get(FLOW_INSERT_COMMAND_IDS.text)
				?.canExecute(opened, restricted),
		).toBe(true);
	});
});
