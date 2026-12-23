import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import {
	calcObjectTransformedFrame,
	resolveDocDefinitions,
} from "@jiscribe/doc";
import type { TransformedFrame } from "@jiscribe/geometry";
import { calcFrameKeyPoint } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	canvasToDoc,
	canvasToState,
} from "../../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isValidRectState } from "../../../states/objects/primitives/rect/validateRectState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { ToggleAutoHeightCommand } from "../../commands/shape/ToggleAutoHeightCommand";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { reconcileObjectContentSizes } from "../../utils/reconcileObjectContentSizes";
import {
	applyObjectDefinition,
	BUILTIN_OBJECT_DEFINITIONS,
} from "../applyObjectDefinition";
import { createCanvasRegistries } from "../createCanvasRegistries";

const registries = createCanvasRegistries();

/** A one-object document whose rect states no height. */
const autoHeightDoc = (overrides: Record<string, unknown> = {}): CanvasDoc => ({
	version: 1,
	root: [
		{
			id: "auto",
			type: "rect",
			x: 40,
			y: 20,
			width: 200,
			text: "a label long enough to take several lines at this width",
			fontSize: 16,
			...overrides,
		} as unknown as ObjectDoc,
	],
});

const toState = (doc: CanvasDoc): ObjectState =>
	canvasToState(doc, registries.objectMapper, registries.objectContentResizer)
		.objects.auto;

/** The two frame fields the tests read off a state without narrowing it. */
const frameOf = (state: ObjectState): { cy: number; height: number } =>
	state as unknown as { cy: number; height: number };

/** A controller state holding one object, enough for the command and the reconcile pass. */
const controllerStateOf = (object: ObjectState): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		objects: { [object.id]: object },
		rootIds: [object.id],
		selection: selectionOf([object.id]),
		multiSelectGroup: null,
		commitVersion: 0,
	}) as unknown as CanvasControllerState;

describe("a document that states no height, brought into the canvas", () => {
	it("is drawn at the height its text needs instead of being dropped", () => {
		const state = toState(autoHeightDoc());

		expect(state.autoHeight).toBe(true);
		expect(frameOf(state).height).toBeGreaterThan(0);
		expect(isValidRectState(state)).toBe(true);
	});

	it("puts the derived box's top edge where the document's y is", () => {
		const state = toState(autoHeightDoc());

		expect(frameOf(state).cy - frameOf(state).height / 2).toBe(20);
	});

	it("goes back out stating no height, at the y it came in with", () => {
		const state = toState(autoHeightDoc());

		const [object] = canvasToDoc(
			{ objects: { auto: state }, rootIds: ["auto"] },
			registries.objectMapper,
			"file",
		).root as unknown as Record<string, unknown>[];

		expect(object.height).toBeUndefined();
		expect(object).toMatchObject({ x: 40, y: 20, width: 200 });
	});

	it("keeps a stated height exactly as it is", () => {
		const state = toState(autoHeightDoc({ height: 500 }));

		expect(state.autoHeight).toBeUndefined();
		expect(frameOf(state).height).toBe(500);
	});
});

describe("the height following the text as things change", () => {
	it("re-measures when the box is made wider", () => {
		const state = toState(autoHeightDoc());
		const widened = { ...state, width: 400 } as ObjectState;

		const reconciled = reconcileObjectContentSizes(
			controllerStateOf(widened),
			controllerStateOf(state),
			registries.objectContentResizer,
		);

		expect(frameOf(reconciled.objects.auto).height).toBeLessThan(
			frameOf(state).height,
		);
	});

	it("re-measures when the text grows", () => {
		const state = toState(autoHeightDoc());
		const typed = {
			...state,
			text: { body: { text: `${"x ".repeat(80)}`, fontSize: 16 } },
		} as unknown as ObjectState;

		const reconciled = reconcileObjectContentSizes(
			controllerStateOf(typed),
			controllerStateOf(state),
			registries.objectContentResizer,
		);

		expect(frameOf(reconciled.objects.auto).height).toBeGreaterThan(
			frameOf(state).height,
		);
	});

	it("leaves a moved shape alone, its box deciding nothing new", () => {
		const state = toState(autoHeightDoc());
		const moved = { ...state, cx: 999 } as ObjectState;
		const movedState = controllerStateOf(moved);

		expect(
			reconcileObjectContentSizes(
				movedState,
				controllerStateOf(state),
				registries.objectContentResizer,
			),
		).toBe(movedState);
	});

	it("puts the derived height back when a drag frame restores the one it opened on", () => {
		const state = toState(autoHeightDoc());
		const widened = { ...state, width: 400 } as ObjectState;
		const reWrapped = reconcileObjectContentSizes(
			controllerStateOf(widened),
			controllerStateOf(state),
			registries.objectContentResizer,
		).objects.auto;
		// The next frame is rebuilt from the gesture's opening snapshot, so it
		// arrives at the same width carrying the height the drag opened on.
		const rebuilt = {
			...reWrapped,
			height: frameOf(state).height,
		} as ObjectState;

		const reconciled = reconcileObjectContentSizes(
			controllerStateOf(rebuilt),
			controllerStateOf(reWrapped),
			registries.objectContentResizer,
		);

		expect(frameOf(reconciled.objects.auto).height).toBe(
			frameOf(reWrapped).height,
		);
	});
});

describe("toggleAutoHeight", () => {
	it("keeps the height the shape is drawn at when switching to a stated one", () => {
		const state = controllerStateOf(toState(autoHeightDoc()));

		const switched = ToggleAutoHeightCommand.execute(state, registries);

		expect(switched.objects.auto.autoHeight).toBeUndefined();
		expect(frameOf(switched.objects.auto).height).toBe(
			frameOf(state.objects.auto).height,
		);
	});

	it("switches back, the derived height arriving with the next content pass", () => {
		const state = controllerStateOf(toState(autoHeightDoc()));
		const fixed = ToggleAutoHeightCommand.execute(state, registries);
		const tall = {
			...fixed,
			objects: {
				auto: { ...fixed.objects.auto, height: 900 } as ObjectState,
			},
		};

		const auto = ToggleAutoHeightCommand.execute(tall, registries);
		const reconciled = reconcileObjectContentSizes(
			auto,
			tall,
			registries.objectContentResizer,
		);

		expect(auto.objects.auto.autoHeight).toBe(true);
		expect(frameOf(reconciled.objects.auto).height).toBe(
			frameOf(state.objects.auto).height,
		);
	});

	it("is offered for the shapes whose document may leave the height out", () => {
		expect(registries.objectAutoHeight.supports("rect")).toBe(true);
		for (const type of ["ellipse", "text", "polygon", "connector", "group"]) {
			expect(registries.objectAutoHeight.supports(type), type).toBe(false);
		}
	});

	it("cannot run on a selection holding nothing switchable", () => {
		const ellipse = {
			id: "e1",
			type: "ellipse",
			cx: 0,
			cy: 0,
			width: 10,
			height: 10,
		} as unknown as ObjectState;

		expect(
			ToggleAutoHeightCommand.canExecute(
				controllerStateOf(ellipse),
				registries,
			),
		).toBe(false);
	});
});

describe("toggleAutoHeight on a type never turned", () => {
	const fixedRegistries = createCanvasRegistries();
	const rectDefinition = BUILTIN_OBJECT_DEFINITIONS.rect;
	const { transform: _transform, ...unturnedFeatures } =
		rectDefinition.features;
	applyObjectDefinition(fixedRegistries, "fixed-note", {
		...rectDefinition,
		features: { ...unturnedFeatures, type: "fixed-note" },
	});

	it("is offered, the switch not hanging on the transform declaration", () => {
		expect(fixedRegistries.objectAutoHeight.supports("fixed-note")).toBe(true);
	});

	it("can run on a selection holding one", () => {
		const note = {
			...toState(autoHeightDoc({ height: 80 })),
			type: "fixed-note",
		} as ObjectState;

		expect(
			ToggleAutoHeightCommand.canExecute(
				controllerStateOf(note),
				fixedRegistries,
			),
		).toBe(true);
	});
});

describe("a turned or flipped document stating no height, brought into the canvas", () => {
	const definitions = resolveDocDefinitions(undefined);

	const transformedFrameOf = (state: ObjectState): TransformedFrame => {
		const { cx, cy, width, height, rotation, scaleX, scaleY } =
			state as unknown as TransformedFrame;
		return { cx, cy, width, height, rotation, scaleX, scaleY };
	};

	it.each([
		["turned a quarter", { rotation: 90 }],
		["turned a half", { rotation: 180 }],
		["turned 30°", { rotation: 30 }],
		["flipped vertically", { flipY: true }],
		[
			"flipped both ways and turned",
			{ flipX: true, flipY: true, rotation: 250 },
		],
	])(
		"is framed where the document layer frames it, %s",
		(_label, transform) => {
			const doc = autoHeightDoc(transform);
			const docFrame = calcObjectTransformedFrame(
				doc.root[0] as unknown as Record<string, unknown> & ObjectDoc,
				definitions,
			)!;

			const stateFrame = transformedFrameOf(toState(doc));

			expect(stateFrame.rotation).toBe(docFrame.rotation);
			expect(stateFrame.scaleX).toBe(docFrame.scaleX);
			expect(stateFrame.scaleY).toBe(docFrame.scaleY);
			expect(stateFrame.width).toBe(docFrame.width);
			expect(stateFrame.height).toBeCloseTo(docFrame.height, 9);
			expect(stateFrame.cx).toBeCloseTo(docFrame.cx, 9);
			expect(stateFrame.cy).toBeCloseTo(docFrame.cy, 9);
		},
	);

	it("goes back out at the x / y it came in with", () => {
		const state = toState(autoHeightDoc({ rotation: 90 }));

		const [object] = canvasToDoc(
			{ objects: { auto: state }, rootIds: ["auto"] },
			registries.objectMapper,
			"file",
		).root as unknown as Record<string, unknown>[];

		expect(object.height).toBeUndefined();
		expect(object).toMatchObject({ x: 40, y: 20, width: 200, rotation: 90 });
	});

	it("keeps its own top edge when switched to a height that follows the text", () => {
		const fixedState = toState(autoHeightDoc({ rotation: 90, height: 300 }));
		const topBefore = calcFrameKeyPoint(
			transformedFrameOf(fixedState),
			"topCenter",
		);
		const state = controllerStateOf(fixedState);

		const auto = ToggleAutoHeightCommand.execute(state, registries);
		const reconciled = reconcileObjectContentSizes(
			auto,
			state,
			registries.objectContentResizer,
		);

		const resized = transformedFrameOf(reconciled.objects.auto);
		expect(resized.height).not.toBe(300);
		const topAfter = calcFrameKeyPoint(resized, "topCenter");
		expect(topAfter.x).toBeCloseTo(topBefore.x, 9);
		expect(topAfter.y).toBeCloseTo(topBefore.y, 9);
	});
});
