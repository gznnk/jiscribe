import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it, vi } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc, twoRectsDoc } from "./support/fixtures";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { TextSlots } from "../../../states/objects/types/TextSlots";
import { readRichTextSlot } from "../../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTextSlotPartKindDefinition } from "../../parts/kinds/textSlotPartKind";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import type * as SettleTransitionModule from "../../settle/settleTransition";
import { settleTransition } from "../../settle/settleTransition";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * Every action that edits goes through the settling (settleTransition), once:
 * no case skips it or settles twice. Pinned per action type, with the settling
 * wrapped in a spy that still runs it.
 */

vi.mock("../../settle/settleTransition", async (importOriginal) => {
	const actual = await importOriginal<typeof SettleTransitionModule>();
	return { ...actual, settleTransition: vi.fn(actual.settleTransition) };
});

const settle = vi.mocked(settleTransition);

const registries = createTestRegistries();
// STEP_TEXT_EDIT needs a type of several slots; "rect" is handed the kind
// applyObjectDefinition would give such a type.
registries.objectPartKind.register("rect", [
	createTextSlotPartKindDefinition(),
]);
const reducer = createCanvasReducer(registries);

const baseState = createTestState(twoRectsDoc, {
	selection: selectionOf(["rect-1"]),
});

const otherDoc: CanvasDoc = {
	version: 1,
	root: [rectDoc("rect-9", 200, 200)],
} as unknown as CanvasDoc;

const NO_MODS = { shift: false, alt: false, ctrl: false, meta: false };

const canvasGesture = (
	type: "pressed" | "dragStart",
	start: { x: number; y: number },
	last: { x: number; y: number },
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "canvas",
			targetId: "canvas",
			start,
			last,
			clientLast: last,
			delta: { x: last.x - start.x, y: last.y - start.y },
			clientDelta: { x: last.x - start.x, y: last.y - start.y },
			mods: NO_MODS,
		},
	}) as unknown as CanvasAction;

/** rect-1 holding the slots a and b, mid-edit on a. */
const editingState = (): CanvasControllerState => {
	const slottedObjects: Record<string, ObjectState> = {
		...baseState.objects,
		"rect-1": {
			...baseState.objects["rect-1"],
			text: { a: { text: "A" }, b: { text: "B" } },
		} as unknown as ObjectState,
	};
	return createTestState(twoRectsDoc, {
		objects: slottedObjects,
		selection: selectionOf(["rect-1"], textSlotPartSelection("a")),
		mode: {
			kind: "textEdit",
			draft: {
				text: readRichTextSlot(
					(slottedObjects["rect-1"] as unknown as { text: TextSlots }).text,
					"a",
				),
			},
		},
	});
};

/** A state mid-marquee, the drag CANCEL_DRAG undoes. */
const marqueeState = (): CanvasControllerState =>
	[
		canvasGesture("pressed", { x: -20, y: -20 }, { x: -20, y: -20 }),
		canvasGesture("dragStart", { x: -20, y: -20 }, { x: 30, y: 30 }),
	].reduce(reducer, baseState);

const documentWithCanvas = {
	version: 1,
	root: [
		{
			id: "frame-1",
			type: "canvas",
			x: 0,
			y: 0,
			width: 100,
			height: 100,
			doc: twoRectsDoc,
		},
	],
} as unknown as CanvasDoc;

const payloadOf = (doc: CanvasDoc) =>
	canvasToState(doc, registries.objectMapper, registries.objectContentResizer);

type Scenario = { state: CanvasControllerState; action: CanvasAction };

/**
 * Whether the action's rewriting branch is settled, or why it is not. A type
 * added to CanvasAction without a row here fails to compile.
 */
const SETTLING_BY_ACTION_TYPE = {
	GESTURE: "settled",
	COMMAND: "settled",
	RUN_PENDING_COMMAND: "settled",
	REVERT_HISTORY: "settled",
	REMEASURE_TEXT: "settled",
	SET_SELECTION: "settled",
	SET_HOST_VIEW_ONLY: "settled",
	STYLE_INTENT: "settled",
	TRANSFORM_PROPERTY_UPDATE: "settled",
	DOCUMENT_PROPERTY_UPDATE: "settled",
	META_PROPERTY_UPDATE: "settled",
	END_TEXT_EDIT: "settled",
	STEP_TEXT_EDIT: "settled",
	PASTE: "settled",
	CANCEL_DRAG: "settled",
	SYNC_EXTERNAL: {
		bypassed: "adopts a document: the mapper derived its values",
	},
	LOAD_DOCUMENT: {
		bypassed: "adopts a document: the mapper derived its values",
	},
	LEAVE_CANVAS: "settled",
	ENTER_CANVAS: {
		bypassed: "swaps the document: the objects before it are another's",
	},
	CONTAINER_RESIZE: { bypassed: "touches the viewport only" },
	SET_VIEWPORT: { bypassed: "touches the viewport only" },
	SET_CAMERA: { bypassed: "touches the viewport only" },
	UPDATE_TEXT_EDIT: { bypassed: "touches the open draft only" },
	UPDATE_TEXT_EDIT_SELECTION: { bypassed: "touches the open draft only" },
	CLOSE_CONTEXT_MENU: { bypassed: "touches a menu only" },
	CLOSE_MODAL: { bypassed: "touches a modal only" },
	CLOSE_OTHER_SHAPES_POPOVER: { bypassed: "touches a popover only" },
	SET_PAN_KEY_HELD: { bypassed: "touches the pan key flag only" },
} satisfies Record<CanvasAction["type"], "settled" | { bypassed: string }>;

/** A state and an action of each type that reaches the branch that rewrites. */
const SCENARIO_BY_ACTION_TYPE = {
	GESTURE: () => ({
		state: baseState,
		action: canvasGesture("pressed", { x: -20, y: -20 }, { x: -20, y: -20 }),
	}),
	COMMAND: () => ({
		state: baseState,
		action: { type: "COMMAND", commandId: "move-right" },
	}),
	RUN_PENDING_COMMAND: () => ({
		state: { ...baseState, pendingBusyCommandId: "move-right" },
		action: { type: "RUN_PENDING_COMMAND" },
	}),
	REVERT_HISTORY: () => {
		const movedState = reducer(baseState, {
			type: "COMMAND",
			commandId: "move-right",
		});
		return {
			state: movedState,
			action: {
				type: "REVERT_HISTORY",
				entry: movedState.history.past[0].source,
			},
		};
	},
	REMEASURE_TEXT: () => ({
		state: baseState,
		action: { type: "REMEASURE_TEXT" },
	}),
	SET_SELECTION: () => ({
		state: baseState,
		action: { type: "SET_SELECTION", ids: ["rect-2"] },
	}),
	SET_HOST_VIEW_ONLY: () => ({
		state: baseState,
		action: { type: "SET_HOST_VIEW_ONLY", isViewOnly: true },
	}),
	STYLE_INTENT: () => ({
		state: baseState,
		action: {
			type: "STYLE_INTENT",
			intent: { kind: "fill", color: "#ff0000" },
			commit: true,
		},
	}),
	TRANSFORM_PROPERTY_UPDATE: () => ({
		state: baseState,
		action: {
			type: "TRANSFORM_PROPERTY_UPDATE",
			property: "x",
			value: 40,
			commit: true,
		},
	}),
	DOCUMENT_PROPERTY_UPDATE: () => ({
		state: baseState,
		action: {
			type: "DOCUMENT_PROPERTY_UPDATE",
			property: "background",
			value: "#ffeedd",
			commit: true,
		},
	}),
	META_PROPERTY_UPDATE: () => ({
		state: baseState,
		action: {
			type: "META_PROPERTY_UPDATE",
			property: "name",
			value: "Named",
			commit: true,
		},
	}),
	END_TEXT_EDIT: () => ({
		state: editingState(),
		action: { type: "END_TEXT_EDIT", commit: true },
	}),
	STEP_TEXT_EDIT: () => ({
		state: editingState(),
		action: { type: "STEP_TEXT_EDIT", step: 1 },
	}),
	PASTE: () => {
		const copiedState = reducer(baseState, {
			type: "COMMAND",
			commandId: "copy",
		});
		return {
			state: copiedState,
			action: { type: "PASTE", data: copiedState.internalClipboard! },
		};
	},
	CANCEL_DRAG: () => ({
		state: marqueeState(),
		action: { type: "CANCEL_DRAG" },
	}),
	SYNC_EXTERNAL: () => ({
		state: baseState,
		action: {
			type: "SYNC_EXTERNAL",
			payload: payloadOf(otherDoc),
			doc: otherDoc,
		},
	}),
	LOAD_DOCUMENT: () => ({
		state: baseState,
		action: {
			type: "LOAD_DOCUMENT",
			payload: payloadOf(otherDoc),
			doc: otherDoc,
		},
	}),
	ENTER_CANVAS: () => ({
		state: createTestState(documentWithCanvas),
		action: { type: "ENTER_CANVAS", frameId: "frame-1" },
	}),
	LEAVE_CANVAS: () => ({
		state: reducer(createTestState(documentWithCanvas), {
			type: "ENTER_CANVAS",
			frameId: "frame-1",
		}),
		action: { type: "LEAVE_CANVAS" },
	}),
	CONTAINER_RESIZE: () => ({
		state: baseState,
		action: {
			type: "CONTAINER_RESIZE",
			dimensions: { width: 640, height: 480 },
		},
	}),
	SET_VIEWPORT: () => ({
		state: baseState,
		action: {
			type: "SET_VIEWPORT",
			viewport: { ...baseState.viewport, minX: 30 },
		},
	}),
	SET_CAMERA: () => ({
		state: baseState,
		action: { type: "SET_CAMERA", camera: { minX: 30, minY: 40, zoom: 2 } },
	}),
	UPDATE_TEXT_EDIT: () => ({
		state: editingState(),
		action: { type: "UPDATE_TEXT_EDIT", text: "typed" },
	}),
	UPDATE_TEXT_EDIT_SELECTION: () => ({
		state: editingState(),
		action: {
			type: "UPDATE_TEXT_EDIT_SELECTION",
			selection: { start: 0, end: 1 },
		},
	}),
	CLOSE_CONTEXT_MENU: () => ({
		state: { ...baseState, contextMenuPosition: { clientX: 1, clientY: 2 } },
		action: { type: "CLOSE_CONTEXT_MENU" },
	}),
	CLOSE_MODAL: () => ({
		state: { ...baseState, activeModal: "export" },
		action: { type: "CLOSE_MODAL" },
	}),
	CLOSE_OTHER_SHAPES_POPOVER: () => ({
		state: { ...baseState, isOtherShapesPopoverOpen: true },
		action: { type: "CLOSE_OTHER_SHAPES_POPOVER" },
	}),
	SET_PAN_KEY_HELD: () => ({
		state: baseState,
		action: { type: "SET_PAN_KEY_HELD", isHeld: true },
	}),
} satisfies Record<CanvasAction["type"], () => Scenario>;

describe("canvasReducer settling entry", () => {
	it.each(Object.keys(SETTLING_BY_ACTION_TYPE) as CanvasAction["type"][])(
		"%s goes through settleTransition as its row says",
		(actionType) => {
			const { state, action } = SCENARIO_BY_ACTION_TYPE[actionType]();
			// Building the scenario dispatched through the same spy.
			settle.mockClear();

			const nextState = reducer(state, action);

			if (SETTLING_BY_ACTION_TYPE[actionType] === "settled") {
				// Once: a case settling on its own as well would count twice.
				expect(settle).toHaveBeenCalledTimes(1);
			} else {
				expect(settle).not.toHaveBeenCalled();
				// The scenario reached the branch that rewrites, so the row is not
				// passing on an early return.
				expect(nextState).not.toBe(state);
			}
		},
	);

	it("settles a transition against the state the reducer was called with", () => {
		settle.mockClear();

		reducer(baseState, { type: "COMMAND", commandId: "move-right" });

		expect(settle.mock.calls[0][1]).toBe(baseState);
		expect(settle.mock.calls[0][3]?.forceRemeasure ?? false).toBe(false);
	});

	it.each<{
		route: string;
		prepare?: Partial<CanvasControllerState>;
		actionOf: (state: CanvasControllerState) => CanvasAction;
	}>([
		{
			route: "COMMAND",
			actionOf: () => ({ type: "COMMAND", commandId: "undo" }),
		},
		{
			route: "GESTURE",
			actionOf: () =>
				({
					type: "GESTURE",
					gesture: {
						...(
							canvasGesture(
								"pressed",
								{ x: 0, y: 0 },
								{ x: 0, y: 0 },
							) as Extract<CanvasAction, { type: "GESTURE" }>
						).gesture,
						type: "click",
						targetKind: "menu",
						targetId: "toolbar",
						targetAction: "command:undo",
					},
				}) as CanvasAction,
		},
		{
			route: "RUN_PENDING_COMMAND",
			prepare: { pendingBusyCommandId: "undo" },
			actionOf: () => ({ type: "RUN_PENDING_COMMAND" }),
		},
		{
			route: "REVERT_HISTORY",
			actionOf: ({ history }) => ({
				type: "REVERT_HISTORY",
				entry: history.past[0].source,
			}),
		},
	])(
		"does not settle a $route that puts the person outside the canvas they were in",
		({ prepare, actionOf }) => {
			const synced = reducer(createTestState(otherDoc), {
				type: "SYNC_EXTERNAL",
				payload: payloadOf(documentWithCanvas),
				doc: documentWithCanvas,
			});
			const inside: CanvasControllerState = {
				...reducer(synced, { type: "ENTER_CANVAS", frameId: "frame-1" }),
				...prepare,
			};
			expect(inside.enteredCanvas).not.toBeNull();
			settle.mockClear();

			const restored = reducer(inside, actionOf(inside));

			expect(restored.enteredCanvas).toBeNull();
			expect(restored.objects["rect-9"]).toBeDefined();
			expect(settle).not.toHaveBeenCalled();
		},
	);

	it("settles RUN_PENDING_COMMAND against the state with the pending id cleared", () => {
		settle.mockClear();
		const pendingState = { ...baseState, pendingBusyCommandId: "move-right" };

		reducer(pendingState, { type: "RUN_PENDING_COMMAND" });

		expect(settle.mock.calls[0][1]).toEqual({
			...pendingState,
			pendingBusyCommandId: null,
		});
	});

	it("forces the re-measure for REMEASURE_TEXT, against the state itself", () => {
		settle.mockClear();

		reducer(baseState, { type: "REMEASURE_TEXT" });

		expect(settle).toHaveBeenCalledWith(baseState, baseState, registries, {
			forceRemeasure: true,
		});
	});

	it("settles a STEP_TEXT_EDIT with the next slot's edit already open", () => {
		const state = editingState();
		settle.mockClear();

		reducer(state, { type: "STEP_TEXT_EDIT", step: 1 });

		const [result, previousState] = settle.mock.calls[0];
		expect(previousState).toBe(state);
		expect(result.mode.kind).toBe("textEdit");
		expect(result.selection).toEqual(
			selectionOf(["rect-1"], textSlotPartSelection("b")),
		);
	});
});
