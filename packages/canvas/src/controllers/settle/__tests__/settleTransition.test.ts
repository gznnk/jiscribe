import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { RectState } from "../../../states/objects/primitives/rect/RectState";
import type {
	CanvasControllerState,
	DragStartSnapshot,
} from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { rectDoc, twoRectsDoc } from "../../reducer/__tests__/support/fixtures";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { createCowObjects, isCowObjects } from "../../utils/cowObjects";
import { createInertDrag } from "../../utils/createInertDrag";
import { SETTLE_KINDS } from "../settleKinds";
import type { SettleKind } from "../settleKinds";
import { SettleStepRegistry } from "../SettleStepRegistry";
import type { SettleContext, SettleStep } from "../SettleStepTypes";
import { settleTransition } from "../settleTransition";

/** The registries with their settle steps replaced by `steps` alone. */
const registriesWithSteps = (
	steps: readonly SettleStep[],
): CanvasRegistries => ({
	...createTestRegistries(),
	settleStep: new SettleStepRegistry().registerAll(steps),
});

/** A step that appends its name to `log` and changes nothing. */
const loggingStep = (
	kind: SettleKind,
	name: string,
	log: string[],
): SettleStep => ({
	kind,
	settle: (state) => {
		log.push(name);
		return state;
	},
});

const state = createTestState(twoRectsDoc, {
	selection: selectionOf(["rect-1"]),
});

/** `state` with its objects held as a copy-on-write view, rect-1 rewritten. */
const viewState = (
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState => {
	const objects = createCowObjects(state.objects);
	objects["rect-1"] = { ...state.objects["rect-1"], cx: 50 } as ObjectState;
	return { ...state, objects, ...overrides };
};

describe("settleTransition", () => {
	it("runs the kinds in SETTLE_KINDS order, whatever order the steps were registered in", () => {
		const log: string[] = [];
		const registries = registriesWithSteps(
			[...SETTLE_KINDS].reverse().map((kind) => loggingStep(kind, kind, log)),
		);

		settleTransition(state, state, registries);

		expect(log).toEqual([...SETTLE_KINDS]);
	});

	it("runs the placement kind after the frames and before the dependents", () => {
		const log: string[] = [];
		const registries = registriesWithSteps([
			loggingStep("dependents", "dependents", log),
			loggingStep("placement", "placement", log),
			loggingStep("frame", "frame", log),
		]);

		settleTransition(state, state, registries);

		expect(log).toEqual(["frame", "placement", "dependents"]);
	});

	it("runs every step of a kind before the next kind", () => {
		const log: string[] = [];
		const registries = registriesWithSteps([
			loggingStep("view", "view", log),
			loggingStep("content", "content 1", log),
			loggingStep("content", "content 2", log),
		]);

		settleTransition(state, state, registries);

		expect(log).toEqual(["content 1", "content 2", "view"]);
	});

	it("hands each step the previous step's result and the transition's context", () => {
		const previousState = { ...state };
		const markedState = { ...state, commitVersion: 7 };
		const seen: { state: CanvasControllerState; context: SettleContext }[] = [];
		const registries = registriesWithSteps([
			{ kind: "content", settle: () => markedState },
			{
				kind: "view",
				settle: (settledState, context) => {
					seen.push({ state: settledState, context });
					return settledState;
				},
			},
		]);

		const settledState = settleTransition(state, previousState, registries, {
			forceRemeasure: true,
		});

		expect(settledState).toBe(markedState);
		expect(seen).toHaveLength(1);
		expect(seen[0].state).toBe(markedState);
		expect(seen[0].context).toEqual({
			previousState,
			transitionResult: state,
			registries,
			forceRemeasure: true,
		});
		expect(seen[0].context.previousState).toBe(previousState);
		expect(seen[0].context.transitionResult).toBe(state);
	});

	it("passes forceRemeasure false when the transition does not ask for it", () => {
		const forced: boolean[] = [];
		const registries = registriesWithSteps([
			{
				kind: "content",
				settle: (settledState, { forceRemeasure }) => {
					forced.push(forceRemeasure);
					return settledState;
				},
			},
		]);

		settleTransition(state, state, registries);

		expect(forced).toEqual([false]);
	});

	it("returns the very state when no step changes anything", () => {
		const registries = registriesWithSteps(
			SETTLE_KINDS.map((kind) => loggingStep(kind, kind, [])),
		);

		expect(settleTransition(state, state, registries)).toBe(state);
	});

	it("flattens a view between the placement and dependents kinds while no drag is open", () => {
		const viewSeenBy: Partial<Record<SettleKind, boolean>> = {};
		const registries = registriesWithSteps(
			SETTLE_KINDS.map((kind) => ({
				kind,
				settle: (settledState) => {
					viewSeenBy[kind] = isCowObjects(settledState.objects);
					return settledState;
				},
			})),
		);

		const settledState = settleTransition(viewState(), state, registries);

		expect(viewSeenBy).toEqual({
			structure: true,
			content: true,
			frame: true,
			placement: true,
			dependents: false,
			view: false,
		});
		expect((settledState.objects["rect-1"] as RectState).cx).toBe(50);
	});

	it("leaves a view a view mid-drag", () => {
		const draggingState = viewState({
			// Only that a drag is open matters here.
			drag: createInertDrag({} as DragStartSnapshot),
		});
		const registries = registriesWithSteps([]);

		expect(settleTransition(draggingState, state, registries)).toBe(
			draggingState,
		);
	});

	it("flattens a view mid-drag before the dependents kind on a transition that committed", () => {
		const committedState = viewState({
			drag: createInertDrag({} as DragStartSnapshot),
			commitVersion: state.commitVersion + 1,
		});
		const viewSeenBy: Partial<Record<SettleKind, boolean>> = {};
		const registries = registriesWithSteps(
			(["frame", "dependents"] as const).map((kind) => ({
				kind,
				settle: (settledState) => {
					viewSeenBy[kind] = isCowObjects(settledState.objects);
					return settledState;
				},
			})),
		);

		settleTransition(committedState, state, registries);

		expect(viewSeenBy).toEqual({ frame: true, dependents: false });
	});
});

describe("settleTransition with the canvas's own steps", () => {
	const registries = createTestRegistries();

	it("returns its own result unchanged when run on it again", () => {
		const movedState: CanvasControllerState = {
			...state,
			commitVersion: state.commitVersion + 1,
			objects: {
				...state.objects,
				"rect-1": { ...state.objects["rect-1"], cx: 50 } as ObjectState,
			},
		};

		const settledState = settleTransition(movedState, state, registries);

		expect(settleTransition(settledState, state, registries)).toBe(
			settledState,
		);
	});

	it("returns the very state for a transition that changed nothing", () => {
		const unchangedState = createTestState(
			{ version: 1, root: [rectDoc("rect-1", 0, 0)] } as never,
			{},
		);

		expect(settleTransition(unchangedState, unchangedState, registries)).toBe(
			unchangedState,
		);
	});
});
