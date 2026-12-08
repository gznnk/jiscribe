import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../CanvasTypes";
import type { Gesture } from "../gestures/recognizer/GestureRecognizerTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createCanvasReducer } from "../reducer/canvasReducer";
import { createInitialControllerState } from "../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import { createTestRegistries } from "../registries/createCanvasRegistries";
import { selectionOf } from "../selection/__tests__/support/selectionOf";
import type { SelectionControlDefinition } from "../ui/controls/SelectionControlTypes";

/**
 * The two channels a plugin writes an object through — a contributed command and
 * a type's selection control — with the group frames above what they wrote
 * settled by the reducer (groupFrameSettleStep), though neither names a group.
 * Both write a box they derived themselves, so the content step has nothing to
 * re-measure and the frame follows from the comparison alone.
 */

const emptyDoc: CanvasDoc = { version: 1, root: [] } as unknown as CanvasDoc;

/** The action the control below renders, which is what routes the gesture to it. */
const CONTROL_ACTION = "selection:rect:probe";

/** The id of the contributed command registered below. */
const COMMAND_ID = "probe.growChild";

const GROUP_ID = "g1";
const CHILD_ID = "r1";

/** The child's box before either writer runs, and the group's frame around it. */
const START_HEIGHT = 40;
/** What both writers grow the child to, deriving the new box themselves. */
const GROWN_HEIGHT = 140;

/** The child grown downward, exactly as a writer settling its own box hands it over. */
const growChild = (child: ObjectState): ObjectState =>
	({
		...child,
		cy:
			(child as unknown as { cy: number }).cy +
			(GROWN_HEIGHT - START_HEIGHT) / 2,
		height: GROWN_HEIGHT,
	}) as ObjectState;

/** One rect inside one group, the group's frame already fitting the rect. */
const stateWithGroupedRect = (
	registries: CanvasRegistries,
): CanvasControllerState => {
	const base = createInitialControllerState(emptyDoc, registries);
	const child = {
		id: CHILD_ID,
		type: "rect",
		cx: 100,
		cy: 100,
		width: 40,
		height: START_HEIGHT,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		parentId: GROUP_ID,
	} as unknown as ObjectState;
	const group = {
		id: GROUP_ID,
		type: "group",
		childIds: [CHILD_ID],
		cx: 100,
		cy: 100,
		width: 40,
		height: START_HEIGHT,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	} as unknown as ObjectState;
	return {
		...base,
		objects: { ...base.objects, [GROUP_ID]: group, [CHILD_ID]: child },
		rootIds: [...base.rootIds, GROUP_ID],
		selection: selectionOf([CHILD_ID]),
	};
};

/** The group's cached height, which is where a stale frame shows up. */
const groupHeight = (state: CanvasControllerState): number =>
	(state.objects[GROUP_ID] as unknown as { height: number }).height;

/** A drag gesture aimed at the selection control, with the fields the route reads. */
const controlDrag = (type: "dragStart" | "drag" | "dragEnd"): CanvasAction => ({
	type: "GESTURE",
	gesture: {
		type,
		button: 0,
		targetKind: "control",
		targetId: CHILD_ID,
		targetAction: CONTROL_ACTION,
		start: { x: 100, y: 100 },
		last: { x: 100, y: 200 },
		clientLast: { x: 100, y: 200 },
		delta: { x: 0, y: 100 },
		clientDelta: { x: 0, y: 100 },
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	} as unknown as Gesture,
});

const runCommand = (
	state: CanvasControllerState,
	registries: CanvasRegistries,
): CanvasControllerState =>
	createCanvasReducer(registries)(state, {
		type: "COMMAND",
		commandId: COMMAND_ID,
	});

const growOnDrag: SelectionControlDefinition["handle"] = (context) => ({
	object: growChild(context.startObject),
});

describe("group frames settled after contributed writers", () => {
	it("a contributed command's already-derived box → the group frame follows", () => {
		const registries = createTestRegistries();
		registries.command.register({
			id: COMMAND_ID,
			label: "Grow child",
			canExecute: () => true,
			execute: (state) => ({
				...state,
				objects: {
					...state.objects,
					[CHILD_ID]: growChild(state.objects[CHILD_ID]),
				},
				commitVersion: state.commitVersion + 1,
			}),
		});
		const state = stateWithGroupedRect(registries);
		expect(groupHeight(state)).toBe(START_HEIGHT);

		const next = runCommand(state, registries);

		expect(groupHeight(next)).toBe(GROWN_HEIGHT);
	});

	it("a contributed command moving a child out to the root → the group frame shrinks to the rest", () => {
		const registries = createTestRegistries();
		const remainingId = "r2";
		const otherRemainingId = "r3";
		registries.command.register({
			id: COMMAND_ID,
			label: "Move child to root",
			canExecute: () => true,
			execute: (state) => {
				const group = state.objects[GROUP_ID] as unknown as {
					childIds: string[];
				};
				return {
					...state,
					objects: {
						...state.objects,
						[GROUP_ID]: {
							...state.objects[GROUP_ID],
							childIds: group.childIds.filter((id) => id !== CHILD_ID),
						} as ObjectState,
						[CHILD_ID]: {
							...state.objects[CHILD_ID],
							parentId: undefined,
						} as ObjectState,
					},
					rootIds: [...state.rootIds, CHILD_ID],
					commitVersion: state.commitVersion + 1,
				};
			},
		});
		const base = stateWithGroupedRect(registries);
		// Two more children side by side below the first, the group frame
		// spanning all three; two stay, so the structure step keeps the group.
		const state: CanvasControllerState = {
			...base,
			objects: {
				...base.objects,
				[remainingId]: {
					...base.objects[CHILD_ID],
					id: remainingId,
					cy: 200,
				} as ObjectState,
				[otherRemainingId]: {
					...base.objects[CHILD_ID],
					id: otherRemainingId,
					cx: 140,
					cy: 200,
				} as ObjectState,
				[GROUP_ID]: {
					...base.objects[GROUP_ID],
					childIds: [CHILD_ID, remainingId, otherRemainingId],
					cx: 120,
					cy: 150,
					width: 80,
					height: 140,
				} as ObjectState,
			},
		};

		const next = runCommand(state, registries);

		expect(groupHeight(next)).toBe(START_HEIGHT);
		expect((next.objects[GROUP_ID] as unknown as { cy: number }).cy).toBe(200);
	});

	it("a command that changed nothing → the state comes back untouched", () => {
		const registries = createTestRegistries();
		registries.command.register({
			id: COMMAND_ID,
			label: "Do nothing",
			canExecute: () => true,
			execute: (state) => state,
		});
		const state = stateWithGroupedRect(registries);

		expect(runCommand(state, registries)).toBe(state);
	});

	it("a selection control's already-derived box → the group frame follows", () => {
		const registries = createTestRegistries();
		registries.selectionControl.register("rect", [
			{
				name: "probe",
				Component: () => null,
				handle: growOnDrag,
			},
		]);
		const reducer = createCanvasReducer(registries);
		const state = stateWithGroupedRect(registries);
		expect(groupHeight(state)).toBe(START_HEIGHT);

		const started = reducer(state, controlDrag("dragStart"));
		const dragged = reducer(started, controlDrag("drag"));
		// Mid-drag the box has grown and the group waits for the release, as on
		// every other drag.
		expect(
			(dragged.objects[CHILD_ID] as unknown as { height: number }).height,
		).toBe(GROWN_HEIGHT);
		expect(groupHeight(dragged)).toBe(START_HEIGHT);

		const released = reducer(dragged, controlDrag("dragEnd"));

		expect(groupHeight(released)).toBe(GROWN_HEIGHT);
	});

	it("a selection control reporting no change → no group frame is rewritten", () => {
		const registries = createTestRegistries();
		registries.selectionControl.register("rect", [
			{
				name: "probe",
				Component: () => null,
				handle: () => null,
			},
		]);
		const reducer = createCanvasReducer(registries);
		const state = stateWithGroupedRect(registries);

		const next = [controlDrag("dragStart"), controlDrag("dragEnd")].reduce(
			reducer,
			state,
		);

		expect(next.objects[GROUP_ID]).toBe(state.objects[GROUP_ID]);
	});
});
