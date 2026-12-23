import type { CanvasDoc } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	applyActions,
	command,
	testReducerRegistries,
} from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import {
	docOf,
	frameContentOf,
	frameDoc,
	innerDoc,
	insideFrame,
	nestedDocOf,
	openedOn,
	outerDoc,
	savedDoc,
	select,
} from "./support/nestedCanvas";
import { deepFreezeState } from "../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createCanvasRegistries } from "../../registries/createCanvasRegistries";
import { ALL_COMMANDS } from "../../registries/initializeCommands";
import { calcEnteredCanvasRegion } from "../../utils/enteredCanvas/calcEnteredCanvasRegion";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * How a person gets into a canvas object and back out of it: the double-clicks,
 * and the keys through their commands.
 */

type PointerGesture = {
	pointerType?: "mouse" | "touch";
	button?: number;
	mods?: Partial<{
		shift: boolean;
		alt: boolean;
		ctrl: boolean;
		meta: boolean;
	}>;
};

const gesture = (
	type: "pressed" | "click" | "doubleClick",
	target: { kind: "canvas" | "object"; id: string },
	point: Point,
	{ pointerType = "mouse", button = 0, mods = {} }: PointerGesture = {},
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button,
			pointerType,
			targetKind: target.kind,
			targetId: target.id,
			start: point,
			last: point,
			clientLast: point,
			delta: { x: 0, y: 0 },
			clientDelta: { x: 0, y: 0 },
			mods: { shift: false, alt: false, ctrl: false, meta: false, ...mods },
		},
	}) as unknown as CanvasAction;

/** What the recognizer fires for two quick presses on one spot. */
const doubleClickOn = (
	target: { kind: "canvas" | "object"; id: string },
	point: Point,
	pointer: PointerGesture = {},
): CanvasAction[] =>
	(["pressed", "click", "pressed", "doubleClick"] as const).map((type) =>
		gesture(type, target, point, pointer),
	);

const doubleClickObject = (
	id: string,
	pointer?: PointerGesture,
): CanvasAction[] =>
	doubleClickOn({ kind: "object", id }, { x: 210, y: 110 }, pointer);

const doubleClickCanvas = (
	point: Point,
	pointer?: PointerGesture,
): CanvasAction[] =>
	doubleClickOn({ kind: "canvas", id: "canvas" }, point, pointer);

/** frame-1 in a group with a rect beside it. */
const groupedFrameDoc = (): CanvasDoc =>
	docOf({
		id: "group-1",
		type: "group",
		children: [rectDoc("outer-1", 0, 0), frameDoc("frame-1", innerDoc())],
	});

const regionOf = (state: CanvasControllerState) => {
	if (state.enteredCanvas === null) {
		throw new Error("nobody is inside a canvas object");
	}
	return calcEnteredCanvasRegion(state.enteredCanvas);
};

/** A point just outside the right edge of the region, halfway down. */
const outsideRegion = (state: CanvasControllerState): Point => {
	const { right, top, bottom } = regionOf(state);
	return { x: right + 1, y: (top + bottom) / 2 };
};

const armedWith = (presetId: string): Pick<CanvasControllerState, "mode"> => {
	const preset = testReducerRegistries.stencil.get(presetId);
	if (preset === undefined) {
		throw new Error(`the test registries carry no ${presetId} preset`);
	}
	return { mode: { kind: "draw", preset } };
};

/** Inside frame-1, typing a caption into inner-1. */
const typingInside = (): CanvasControllerState =>
	applyActions(insideFrame(), [
		select("inner-1"),
		command("start-text-edit"),
		{ type: "UPDATE_TEXT_EDIT", text: "typed" },
	]);

const textOf = (doc: CanvasDoc, id: string): unknown =>
	(doc.root.find((object) => object.id === id) as { text?: unknown }).text;

describe("canvasReducer (integration)", () => {
	describe("entering a canvas object by hand", () => {
		it("enters the frame double-clicked", () => {
			const inside = applyActions(
				openedOn(outerDoc()),
				doubleClickObject("frame-1"),
			);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
			expect(inside.selection.objectIds).toEqual([]);
		});

		it("enters a frame in a group, whose click selects the group", () => {
			const outside = openedOn(groupedFrameDoc());
			const [press, click, ...rest] = doubleClickObject("frame-1");
			const clicked = applyActions(outside, [press, click]);
			expect(clicked.selection.objectIds).toEqual(["group-1"]);

			const inside = applyActions(clicked, rest);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
		});

		it("enters whatever modifiers are held", () => {
			const inside = applyActions(
				openedOn(outerDoc()),
				doubleClickObject("frame-1", { mods: { ctrl: true } }),
			);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
		});

		it("enters on a double tap", () => {
			const inside = applyActions(
				openedOn(outerDoc()),
				doubleClickObject("frame-1", { pointerType: "touch" }),
			);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
		});

		it("reads the click after the double-click as a plain one inside", () => {
			const inside = applyActions(openedOn(outerDoc()), [
				...doubleClickObject("frame-1"),
				gesture("pressed", { kind: "object", id: "inner-1" }, { x: 5, y: 5 }),
				gesture("click", { kind: "object", id: "inner-1" }, { x: 5, y: 5 }),
			]);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
			expect(inside.selection.objectIds).toEqual(["inner-1"]);
		});

		it("only selects a frame with a side of 0", () => {
			const refused = applyActions(
				openedOn(
					docOf(
						frameDoc("frame-1", innerDoc(), {
							x: 200,
							y: 100,
							width: 0,
							height: 50,
						}),
					),
				),
				doubleClickObject("frame-1"),
			);
			expect(refused.enteredCanvas).toBeNull();
			expect(refused.selection.objectIds).toEqual(["frame-1"]);
		});

		it("enters nothing in preview", () => {
			const outside = openedOn(outerDoc(), { previewOwner: "host" });
			const refused = applyActions(outside, doubleClickObject("frame-1"));
			expect(refused.enteredCanvas).toBeNull();
			expect(refused.objects).toBe(outside.objects);
		});

		it("enters nothing where the host switched the enterCanvas command off", () => {
			const registries = createCanvasRegistries({
				commands: ALL_COMMANDS.map(({ id }) => id).filter(
					(id) => id !== "enterCanvas",
				),
			});
			const reducer = createCanvasReducer(registries);
			const refused = [
				...doubleClickObject("frame-1"),
				command("enterCanvas"),
			].reduce(
				(current, action) => reducer(deepFreezeState(current), action),
				openedOn(outerDoc()),
			);
			expect(refused.enteredCanvas).toBeNull();
			expect(refused.selection.objectIds).toEqual(["frame-1"]);
		});

		it("enters the selected frame through the enterCanvas command", () => {
			const inside = applyActions(openedOn(outerDoc()), [
				select("frame-1"),
				command("enterCanvas"),
			]);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
		});
	});

	describe("leaving a canvas object by hand", () => {
		it("leaves on a double-click outside the frame's region, selecting the frame", () => {
			const inside = insideFrame();
			const left = applyActions(
				inside,
				doubleClickCanvas(outsideRegion(inside)),
			);
			expect(left.enteredCanvas).toBeNull();
			expect(left.selection.objectIds).toEqual(["frame-1"]);
		});

		it("stays on a double-click inside the region, its edge included", () => {
			const inside = insideFrame();
			const { right, bottom, left, top } = regionOf(inside);
			for (const point of [
				{ x: (left + right) / 2, y: (top + bottom) / 2 },
				{ x: right, y: bottom },
			]) {
				const stayed = applyActions(inside, doubleClickCanvas(point));
				expect(stayed.enteredCanvas?.frameId).toBe("frame-1");
			}
		});

		it("stays on a single click outside the region", () => {
			const inside = insideFrame();
			const point = outsideRegion(inside);
			const stayed = applyActions(inside, doubleClickCanvas(point).slice(0, 2));
			expect(stayed.enteredCanvas?.frameId).toBe("frame-1");
		});

		it("changes nothing but the selection on a double-click on empty canvas while outside", () => {
			const outside = openedOn(outerDoc());
			const clicked = applyActions(
				outside,
				doubleClickCanvas({ x: 900, y: 900 }),
			);
			expect(clicked.enteredCanvas).toBeNull();
			expect(clicked.objects).toBe(outside.objects);
			expect(clicked.selection.objectIds).toEqual([]);
		});

		it("leaves on a double tap, keeping the text being typed", () => {
			const typing = typingInside();
			const left = applyActions(
				typing,
				doubleClickCanvas(outsideRegion(typing), { pointerType: "touch" }),
			);
			expect(left.enteredCanvas).toBeNull();
			expect(textOf(nestedDocOf(savedDoc(left)), "inner-1")).toBe("typed");
		});

		it("leaves with a box tool armed, which the first click disarms", () => {
			const armed = { ...insideFrame(), ...armedWith("rect") };
			const [press, click, ...rest] = doubleClickCanvas(outsideRegion(armed));
			const disarmed = applyActions(armed, [press, click]);
			expect(disarmed.mode.kind).toBe("normal");

			const left = applyActions(disarmed, rest);
			expect(left.enteredCanvas).toBeNull();
			expect(Object.keys(frameContentOf(left).root)).toHaveLength(
				innerDoc().root.length,
			);
		});

		it("finishes a path being placed instead of leaving", () => {
			const armed = { ...insideFrame(), ...armedWith("polyline") };
			const finished = applyActions(armed, [
				...doubleClickCanvas({ x: 0, y: 0 }).slice(0, 2),
				...doubleClickCanvas(outsideRegion(armed)),
			]);
			expect(finished.enteredCanvas?.frameId).toBe("frame-1");
			expect(finished.mode.kind).toBe("normal");
			expect(finished.rootIds).toHaveLength(insideFrame().rootIds.length + 1);
		});

		it("takes a double-click as a pan in preview", () => {
			const inside: CanvasControllerState = {
				...insideFrame(),
				previewOwner: "toggle",
			};
			const stayed = applyActions(
				inside,
				doubleClickCanvas(outsideRegion(inside)),
			);
			expect(stayed.enteredCanvas?.frameId).toBe("frame-1");
		});

		it("leaves through the leaveCanvas command, committing the text being typed as one entry", () => {
			const typing = typingInside();
			const left = applyActions(typing, [command("leaveCanvas")]);
			expect(left.enteredCanvas).toBeNull();
			expect(left.selection.objectIds).toEqual(["frame-1"]);
			expect(left.history.past).toHaveLength(typing.history.past.length + 1);
			expect(textOf(nestedDocOf(savedDoc(left)), "inner-1")).toBe("typed");
		});

		it("leaves through the escapeCanvas command once nothing inside is selected", () => {
			const inside = insideFrame();
			const selected = applyActions(inside, [select("inner-1")]);
			expect(
				applyActions(selected, [command("escapeCanvas")]).enteredCanvas,
			).not.toBeNull();
			expect(
				applyActions(selected, [
					command("escapeSelection"),
					command("escapeCanvas"),
				]).enteredCanvas,
			).toBeNull();
		});
	});
});
