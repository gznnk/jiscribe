import type { CanvasDoc } from "@jiscribe/doc";
import {
	advanceTextMeasurementGeneration,
	createEstimateTextMeasurement,
	offerTextMeasurement,
	resetTextMeasurementForTests,
} from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyActions, testReducerRegistries } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import {
	LEAVE,
	TEST_VIEWPORT,
	cxOf,
	docObject,
	docOf,
	enter,
	frameContentOf,
	frameDoc,
	innerDoc,
	insideFrame,
	nestedDocOf,
	nestedToOuter,
	nudge,
	openedOn,
	outerDoc,
	savedDoc,
	select,
	singleMemberGroupDoc,
	syncOf,
	toScreen,
} from "./support/nestedCanvas";
import type { CanvasPlugin } from "../../../plugin/CanvasPlugin";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { deepFreezeState } from "../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { requestLeaveCanvas } from "../../commands/view/utils/requestLeaveCanvas";
import { createCanvasRegistries } from "../../registries/createCanvasRegistries";
import { ZOOM } from "../../utils/camera/zoom";
import { EMPTY_SELECTION } from "../../utils/uiState/emptySelection";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * Entering a canvas object to edit its nested document in place, and leaving
 * it: what goes onto the canvas, where the view ends up, and what is written
 * back.
 */

const FRAME_RECT = { x: 200, y: 100, width: 100, height: 50 };

const stylePreview = (color: string): CanvasAction => ({
	type: "STYLE_INTENT",
	intent: { kind: "fill", color },
	commit: false,
});

const fillOf = (state: CanvasControllerState, id: string): unknown =>
	(state.objects[id] as unknown as { fill?: unknown }).fill;

/** Mid text edit on inner-1, "typed" not committed yet. */
const typingInside = (): CanvasControllerState =>
	applyActions(insideFrame(), [
		select("inner-1"),
		{ type: "COMMAND", commandId: "start-text-edit" },
		{ type: "UPDATE_TEXT_EDIT", text: "typed" },
	]);

describe("canvasReducer (integration)", () => {
	describe("entering a canvas object", () => {
		it("puts its nested document on the canvas and keeps the outer one aside", () => {
			const outside = openedOn(outerDoc(), {});
			const inside = applyActions(outside, [select("frame-1"), enter()]);

			expect(Object.keys(inside.objects).sort()).toEqual([
				"inner-1",
				"inner-2",
				"inner-3",
				"inner-group",
			]);
			expect(inside.rootIds).toEqual(["inner-1", "inner-2", "inner-group"]);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
			expect(inside.enteredCanvas?.outer.objects).toBe(outside.objects);
			expect(inside.selection).toEqual(EMPTY_SELECTION);
			expect(inside.pendingScopeChange).toBeNull();
		});

		it("leaves every nested point where it was drawn, and the view as it was on the way out", () => {
			const outside = openedOn(outerDoc());
			const inside = applyActions(outside, [enter()]);

			expect(inside.viewport.zoom).toBeLessThan(outside.viewport.zoom);
			for (const point of [
				{ x: 0, y: 0 },
				{ x: 410, y: 210 },
				{ x: -75, y: 33 },
			]) {
				const drawn = toScreen(
					TEST_VIEWPORT,
					nestedToOuter(innerDoc(), FRAME_RECT, point),
				);
				const edited = toScreen(inside.viewport, point);
				expect(edited.x).toBeCloseTo(drawn.x, 8);
				expect(edited.y).toBeCloseTo(drawn.y, 8);
			}

			const { viewport } = applyActions(inside, [LEAVE]);
			expect(viewport.minX).toBeCloseTo(TEST_VIEWPORT.minX, 8);
			expect(viewport.minY).toBeCloseTo(TEST_VIEWPORT.minY, 8);
			expect(viewport.zoom).toBeCloseTo(TEST_VIEWPORT.zoom, 8);
		});

		it("is no edit: no history entry, no commit, no save request, and none on leaving", () => {
			const outside = openedOn(outerDoc());
			for (const state of [
				applyActions(outside, [enter()]),
				applyActions(outside, [enter(), LEAVE]),
			]) {
				expect(state.history).toBe(outside.history);
				expect(state.commitVersion).toBe(outside.commitVersion);
				expect(state.saveRequest).toBe(outside.saveRequest);
			}
		});

		it.each([
			["an object that is no canvas", "outer-1", outerDoc()],
			["an id the document does not hold", "nobody", outerDoc()],
		])("refuses %s", (_, frameId, doc) => {
			const outside = openedOn(doc);
			expect(applyActions(outside, [enter(frameId)])).toBe(outside);
		});

		it("enters a frame with an empty document at full size", () => {
			const inside = insideFrame(docOf(frameDoc("frame-1", docOf())));
			expect(inside.enteredCanvas?.fit.scale).toBe(1);
			expect(inside.objects).toEqual({});
		});

		it.each([
			["width of 0", { ...FRAME_RECT, width: 0 }, innerDoc()],
			["height of 0", { ...FRAME_RECT, height: 0 }, innerDoc()],
			[
				"width of 0 and an empty document",
				{ ...FRAME_RECT, width: 0 },
				docOf(),
			],
			[
				"height of 0 and an empty document",
				{ ...FRAME_RECT, height: 0 },
				docOf(),
			],
		])("refuses a frame with a %s", (_, rect, nestedDoc) => {
			const outside = openedOn(docOf(frameDoc("frame-1", nestedDoc, rect)));
			expect(applyActions(outside, [enter()])).toEqual(outside);
		});

		it("refuses while a canvas is entered, a text edit or a drag is open, a path is drawn, or the canvas is in preview", () => {
			const outside = openedOn(outerDoc());
			const preset = testReducerRegistries.stencil.get("polyline");
			if (!preset) {
				throw new Error("no polyline preset");
			}
			const editing = applyActions(outside, [
				select("outer-1"),
				{ type: "COMMAND", commandId: "start-text-edit" },
			]);
			expect(editing.mode.kind).toBe("textEdit");
			const drawing: CanvasControllerState = {
				...outside,
				mode: { kind: "draw", preset, path: [{ x: 0, y: 0 }] },
			} as unknown as CanvasControllerState;
			const dragging: CanvasControllerState = {
				...outside,
				drag: {
					kind: "areaSelection",
					startSnapshot: { objects: outside.objects },
				},
			} as unknown as CanvasControllerState;
			const previewing = applyActions(outside, [
				{ type: "COMMAND", commandId: "togglePreview" },
			]);
			const viewOnly = applyActions(outside, [
				{ type: "SET_HOST_VIEW_ONLY", isViewOnly: true },
			]);
			// The nested document holds a canvas of its own here, which is one level
			// too many.
			const inside = insideFrame(
				docOf(frameDoc("frame-1", docOf(frameDoc("frame-2", innerDoc())))),
			);
			for (const state of [editing, drawing, dragging, previewing, viewOnly]) {
				expect(applyActions(state, [enter()])).toBe(state);
			}
			expect(applyActions(inside, [enter("frame-2")])).toBe(inside);
		});

		it("disarms the drawing tool, so a canvas armed outside draws none inside", () => {
			const preset = testReducerRegistries.stencil.get("canvas");
			if (!preset) {
				throw new Error("no canvas preset");
			}
			const inside = applyActions(
				openedOn(outerDoc(), { mode: { kind: "draw", preset } }),
				[enter()],
			);
			expect(inside.enteredCanvas?.frameId).toBe("frame-1");
			expect(inside.mode).toEqual({ kind: "normal" });
		});

		it("keeps the committed outer document aside, not a preview still pending", () => {
			const committed = openedOn(outerDoc());
			const previewing = applyActions(committed, [
				select("outer-1"),
				stylePreview("#ff0000"),
			]);
			expect(fillOf(previewing, "outer-1")).toBe("#ff0000");

			const inside = applyActions(previewing, [enter()]);
			expect(inside.enteredCanvas?.outer.objects["outer-1"]).toBe(
				committed.objects["outer-1"],
			);

			const left = applyActions(inside, [...nudge("inner-1"), LEAVE]);
			expect(fillOf(left, "outer-1")).not.toBe("#ff0000");
			expect(docObject(savedDoc(left), "outer-1").fill).not.toBe("#ff0000");
		});
	});

	describe("a font landing around a stay inside", () => {
		let ratio = 0.5;

		const landFont = (landedRatio: number): void => {
			ratio = landedRatio;
			advanceTextMeasurementGeneration();
		};

		const textDoc = (id: string) => ({
			id,
			type: "text",
			x: 0,
			y: 0,
			text: "Arrives late",
		});

		/** A text setting the width of its group, and a frame holding another text. */
		const textsDoc = () =>
			docOf(
				{
					id: "outer-group",
					type: "group",
					children: [textDoc("outer-text"), rectDoc("outer-1", 0, 5)],
				},
				frameDoc("frame-1", docOf(textDoc("inner-text"))),
			);

		const REMEASURE: CanvasAction = { type: "REMEASURE_TEXT" };

		const expectOuterBoxes = (
			objects: Record<string, ObjectState> | undefined,
			expected: CanvasControllerState,
			stale: CanvasControllerState,
		) => {
			for (const id of ["outer-text", "outer-group"]) {
				expect(objects?.[id]).toEqual(expected.objects[id]);
				expect(objects?.[id]).not.toEqual(stale.objects[id]);
			}
		};

		beforeEach(() => {
			ratio = 0.5;
			resetTextMeasurementForTests();
			offerTextMeasurement({
				source: "renderer",
				createMeasurer: (font) => (text) => text.length * font.fontSize * ratio,
			});
		});

		// What vitest.setup.ts offers, put back for the tests after these.
		afterEach(() => {
			resetTextMeasurementForTests();
			offerTextMeasurement(createEstimateTextMeasurement());
		});

		it("enters with the outer boxes as they measure now, the last commit being older", () => {
			const outside = openedOn(textsDoc());
			landFont(0.9);
			const measured = applyActions(outside, [REMEASURE]);

			const inside = applyActions(measured, [enter()]);

			expectOuterBoxes(inside.enteredCanvas?.outer.objects, measured, outside);
		});

		it("leaves with the outer boxes and their group's frame measured again", () => {
			const outside = openedOn(textsDoc());
			const inside = applyActions(outside, [enter()]);
			landFont(0.9);

			const left = applyActions(inside, [REMEASURE, LEAVE]);

			expectOuterBoxes(
				left.objects,
				applyActions(outside, [REMEASURE]),
				outside,
			);
		});

		it("undoes inside with both documents measured again", () => {
			const outside = openedOn(textsDoc());
			const inside = applyActions(outside, [enter()]);
			const edited = applyActions(inside, nudge("inner-text"));
			landFont(0.9);

			const undone = applyActions(edited, [
				{ type: "COMMAND", commandId: "undo" },
			]);

			expect(undone.objects["inner-text"]).toEqual(
				applyActions(inside, [REMEASURE]).objects["inner-text"],
			);
			expect(undone.objects["inner-text"]).not.toEqual(
				inside.objects["inner-text"],
			);
			expectOuterBoxes(
				undone.enteredCanvas?.outer.objects,
				applyActions(outside, [REMEASURE]),
				outside,
			);
		});

		it("takes a sync in with the nested document measured again", () => {
			const inside = insideFrame(textsDoc());
			landFont(0.9);

			// The frame moves; the nested document stays as it was.
			const doc = textsDoc();
			const synced = applyActions(inside, [
				syncOf(inside, {
					...doc,
					root: doc.root.map((object) =>
						object.id === "frame-1" ? { ...object, x: 210 } : object,
					),
				} as unknown as CanvasDoc),
			]);

			expect(synced.objects["inner-text"]).toEqual(
				applyActions(inside, [REMEASURE]).objects["inner-text"],
			);
			expect(synced.objects["inner-text"]).not.toEqual(
				inside.objects["inner-text"],
			);
		});
	});

	describe("leaving a canvas object", () => {
		it("returns the state as it is with nobody inside one", () => {
			const outside = openedOn(outerDoc());
			expect(applyActions(outside, [LEAVE])).toBe(outside);
		});

		it("writes the committed edits back into the frame, and no preview still pending", () => {
			const inside = applyActions(insideFrame(), [
				...nudge("inner-1"),
				stylePreview("#ff0000"),
			]);
			expect(fillOf(inside, "inner-1")).toBe("#ff0000");

			const left = applyActions(inside, [LEAVE]);

			const writtenBack = frameContentOf(left);
			expect(docObject(writtenBack, "inner-1").x).toBe(1);
			expect(docObject(writtenBack, "inner-1").fill).not.toBe("#ff0000");
			expect(left.enteredCanvas).toBeNull();
			expect(left.selection.objectIds).toEqual(["frame-1"]);
			// What is on the canvas is the file the present entry stands for.
			const file = savedDoc(left);
			expect(nestedDocOf(file)).toEqual(writtenBack);
			expect(left.objects).toEqual(
				canvasToState(
					file,
					testReducerRegistries.objectMapper,
					testReducerRegistries.objectContentResizer,
				).objects,
			);
			expect(left.history).toBe(inside.history);
		});

		it("hands a save the whole file while inside", () => {
			const inside = applyActions(insideFrame(), nudge("inner-1"));

			const file = savedDoc(inside);
			expect(inside.saveRequest.version).toBe(1);
			expect(file.root.map(({ id }) => id)).toEqual([
				"outer-1",
				"outer-group",
				"frame-1",
				"frame-2",
			]);
			expect(docObject(nestedDocOf(file), "inner-1").x).toBe(1);
		});

		it("clamps a zoom the outer document cannot show, about the centre of the view", () => {
			const inside = insideFrame();
			const zoomedIn: CanvasControllerState = {
				...inside,
				viewport: { ...inside.viewport, minX: 40, minY: 30, zoom: ZOOM.MAX },
			};
			const centre = { x: 600 / ZOOM.MAX + 40, y: 400 / ZOOM.MAX + 30 };

			const { viewport } = applyActions(zoomedIn, [LEAVE]);

			expect(viewport.zoom).toBe(ZOOM.MAX);
			const drawn = toScreen(
				viewport,
				nestedToOuter(innerDoc(), FRAME_RECT, centre),
			);
			expect(drawn.x).toBeCloseTo(600, 6);
			expect(drawn.y).toBeCloseTo(400, 6);
		});

		it("carries nothing pointing into the nested document out", () => {
			const inside = applyActions(insideFrame(), [
				select("inner-1", "inner-2"),
				{ type: "COMMAND", commandId: "duplicate" },
			]);
			expect(inside.lastDuplicate).not.toBeNull();
			expect(inside.multiSelectGroup).not.toBeNull();
			const busy: CanvasControllerState = {
				...inside,
				pendingBusyCommandId: "move-right",
				contextMenuPosition: { clientX: 1, clientY: 2 },
			};

			const left = applyActions(busy, [LEAVE]);

			expect(left).toMatchObject({
				pendingBusyCommandId: null,
				contextMenuPosition: null,
				lastDuplicate: null,
				multiSelectGroup: null,
				selectionPolyRotation: null,
				pendingScopeChange: null,
			});
			expect(left.selection.objectIds).toEqual(["frame-1"]);
		});

		it("does not merge an edit with one on the other side", () => {
			const setBackground = (value: string): CanvasAction => ({
				type: "DOCUMENT_PROPERTY_UPDATE",
				property: "background",
				value,
				commit: true,
				coalesceHistory: true,
			});
			const outside = applyActions(openedOn(outerDoc()), [
				setBackground("#111111"),
			]);
			// Two in a row do merge, so the entries below are the crossings' doing.
			expect(
				applyActions(outside, [setBackground("#121212")]).history.past,
			).toHaveLength(1);

			const inside = applyActions(outside, [enter(), setBackground("#222222")]);
			expect(inside.history.past).toHaveLength(2);
			// Deselected first: the key names the selection, which leaving makes.
			const left = applyActions(inside, [
				LEAVE,
				select(),
				setBackground("#333333"),
			]);
			expect(left.history.past).toHaveLength(3);
		});

		it("rolls a drag back rather than committing it", () => {
			const inside = insideFrame();
			const dragging = {
				...inside,
				objects: {
					...inside.objects,
					"inner-1": { ...inside.objects["inner-1"], cx: 77 },
				},
				drag: {
					kind: "objectMove",
					startSnapshot: { objects: inside.objects },
				},
			} as unknown as CanvasControllerState;

			const left = applyActions(dragging, [LEAVE]);

			expect(left.drag).toBeNull();
			expect(left.history).toBe(inside.history);
			expect(docObject(frameContentOf(left), "inner-1").x).toBe(0);
		});
	});

	describe("leaving with a text edit open", () => {
		it.each<[string, CanvasAction]>([
			["LEAVE_CANVAS", LEAVE],
			["a command", { type: "COMMAND", commandId: "togglePreview" }],
			[
				"the host's view-only",
				{ type: "SET_HOST_VIEW_ONLY", isViewOnly: true },
			],
		])("commits it as one entry through %s", (_, action) => {
			const typing = typingInside();

			const left = applyActions(typing, [action]);

			expect(left.enteredCanvas).toBeNull();
			expect(left.mode.kind).toBe("normal");
			expect(left.history.past).toHaveLength(typing.history.past.length + 1);
			expect(left.history.present.scope?.frameId).toBe("frame-1");
			expect(left.commitVersion).toBe(typing.commitVersion + 1);
			expect(left.saveRequest.version).toBe(typing.saveRequest.version + 1);
			for (const nestedDoc of [
				frameContentOf(left),
				nestedDocOf(savedDoc(left)),
			]) {
				expect(JSON.stringify(docObject(nestedDoc, "inner-1"))).toContain(
					"typed",
				);
			}
		});

		it("settles the commit inside, before the documents change over", () => {
			// Auto-height text grows with what is typed; the box is what settling writes.
			const inside = insideFrame(
				docOf(
					frameDoc(
						"frame-1",
						docOf(
							{ id: "note", type: "text", x: 0, y: 0, text: "a" },
							singleMemberGroupDoc("inner-group", "inner-3", 200, 100),
						),
					),
				),
			);
			const typing = applyActions(inside, [
				select("note"),
				{ type: "COMMAND", commandId: "start-text-edit" },
				{ type: "UPDATE_TEXT_EDIT", text: "a much longer line of text" },
			]);
			const committedInPlace = applyActions(typing, [
				{ type: "END_TEXT_EDIT", commit: true },
			]);
			expect(committedInPlace.objects.note).not.toEqual(inside.objects.note);

			const left = applyActions(typing, [LEAVE]);

			expect(left.history.present.source.objects).toEqual(
				committedInPlace.objects,
			);
		});

		it("is put into preview with nothing selected, outside", () => {
			const left = applyActions(typingInside(), [
				{ type: "COMMAND", commandId: "togglePreview" },
			]);
			expect(left.previewOwner).not.toBeNull();
			expect(left.selection).toEqual(EMPTY_SELECTION);
			expect(left.objects["frame-1"]).toBeDefined();
		});

		it("is discarded by a document load, which saves nothing", () => {
			const typing = typingInside();
			const loadedDoc = docOf(rectDoc("rect-9", 0, 0));

			const loaded = applyActions(typing, [
				{
					type: "LOAD_DOCUMENT",
					payload: canvasToState(
						loadedDoc,
						testReducerRegistries.objectMapper,
						testReducerRegistries.objectContentResizer,
					),
					doc: loadedDoc,
				},
			]);

			expect(loaded.enteredCanvas).toBeNull();
			expect(Object.keys(loaded.objects)).toEqual(["rect-9"]);
			expect(loaded.commitVersion).toBe(typing.commitVersion);
			expect(loaded.saveRequest).toBe(typing.saveRequest);
			expect(loaded.history.past).toHaveLength(0);
			expect(loaded.viewport.zoom).toBeCloseTo(TEST_VIEWPORT.zoom, 8);
			expect(loaded.viewport.minX).toBeCloseTo(TEST_VIEWPORT.minX, 8);
		});
	});

	describe("asking to enter or leave from a command or a gesture", () => {
		const scopePlugin: CanvasPlugin = {
			id: "scope-plugin",
			commands: [
				{
					id: "scope-plugin.enter",
					label: "Enter",
					category: "view",
					canExecute: () => true,
					execute: (state) => ({
						...state,
						pendingScopeChange: { kind: "enter", frameId: "frame-1" },
					}),
				},
				{
					id: "scope-plugin.leave",
					label: "Leave",
					category: "view",
					canExecute: () => true,
					execute: requestLeaveCanvas,
				},
			],
		};
		const registries = createCanvasRegistries({ plugins: [scopePlugin] });
		registries.gestureHandler.register("scope-test", {
			supports: ({ targetKind }) => (targetKind as string) === "scope-test",
			handle: (state, event, handlerRegistries) =>
				event.targetId === "leave"
					? requestLeaveCanvas(state, handlerRegistries)
					: {
							...state,
							pendingScopeChange: {
								kind: "enter",
								frameId: event.targetId ?? "",
							},
						},
		});
		const reducer = createCanvasReducer(registries);
		const run = (
			state: CanvasControllerState,
			...actions: CanvasAction[]
		): CanvasControllerState =>
			actions.reduce(
				(current, action) => reducer(deepFreezeState(current), action),
				state,
			);
		const gesture = (targetId: string): CanvasAction =>
			({
				type: "GESTURE",
				gesture: {
					type: "doubleClick",
					button: 0,
					pointerType: "mouse",
					targetKind: "scope-test",
					targetId,
					start: { x: 0, y: 0 },
					last: { x: 0, y: 0 },
					clientLast: { x: 0, y: 0 },
					delta: { x: 0, y: 0 },
					clientDelta: { x: 0, y: 0 },
					mods: { shift: false, alt: false, ctrl: false, meta: false },
				},
			}) as unknown as CanvasAction;

		it.each<[string, CanvasAction, CanvasAction]>([
			[
				"COMMAND",
				{ type: "COMMAND", commandId: "scope-plugin.enter" },
				{ type: "COMMAND", commandId: "scope-plugin.leave" },
			],
			["GESTURE", gesture("frame-1"), gesture("leave")],
		])(
			"swaps the documents unsettled through %s, a group of one member surviving on both sides",
			(_, entering, leaving) => {
				const outside = openedOn(outerDoc());
				const file = savedDoc(outside);

				const inside = run(outside, entering);
				expect(inside.enteredCanvas?.frameId).toBe("frame-1");
				expect(inside.pendingScopeChange).toBeNull();
				expect(inside.objects["inner-group"]).toBeDefined();
				expect(inside.history).toBe(outside.history);

				const left = run(inside, leaving);
				expect(left.enteredCanvas).toBeNull();
				expect(left.pendingScopeChange).toBeNull();
				expect(left.objects["outer-group"]).toBeDefined();
				expect(left.history).toBe(outside.history);
				expect(savedDoc(left)).toBe(file);

				// Nor does anything after it take the swap for an edit.
				const edited = run(left, ...nudge("outer-1"));
				expect(edited.objects["outer-group"]).toBeDefined();
				expect(docObject(nestedDocOf(savedDoc(edited)), "inner-group")).toEqual(
					docObject(innerDoc(), "inner-group"),
				);
			},
		);

		it("leaves a refused request behind no less than a granted one", () => {
			const outside = openedOn(outerDoc());
			const refused = run(outside, gesture("outer-1"));
			expect(refused).toEqual(outside);
		});
	});

	describe("a document of types this canvas does not know", () => {
		const unknownObject = {
			id: "hexagram-1",
			type: "hexagram",
			x: 0,
			y: 0,
			spikes: 6,
		};
		const docWithUnknown = () =>
			docOf(unknownObject, frameDoc("frame-1", innerDoc()));

		it("keeps the unknown object in the outer document alone", () => {
			const inside = insideFrame(docWithUnknown());
			expect(inside.opaqueObjects).toBeUndefined();

			const edited = applyActions(inside, nudge("inner-1"));
			const left = applyActions(edited, [LEAVE]);
			for (const file of [savedDoc(edited), savedDoc(left)]) {
				expect(docObject(file, "hexagram-1")).toEqual(unknownObject);
				expect(nestedDocOf(file).root.map(({ id }) => id)).toEqual([
					"inner-1",
					"inner-2",
					"inner-group",
				]);
			}
			const editedOutside = applyActions(left, nudge("frame-1"));
			expect(docObject(savedDoc(editedOutside), "hexagram-1")).toEqual(
				unknownObject,
			);
		});

		it("drops the unknown object from the live state when a sync drops the last one", () => {
			const outside = openedOn(docWithUnknown());
			expect(outside.opaqueObjects).toBeDefined();
			const withoutUnknown = docOf(frameDoc("frame-1", innerDoc()));

			const synced = applyActions(outside, [
				{
					type: "SYNC_EXTERNAL",
					payload: canvasToState(
						withoutUnknown,
						testReducerRegistries.objectMapper,
						testReducerRegistries.objectContentResizer,
					),
					doc: withoutUnknown,
				},
			]);

			expect(synced.opaqueObjects).toBeUndefined();
		});
	});

	it("nudges in the nested document's own units while inside", () => {
		expect(cxOf(applyActions(insideFrame(), nudge("inner-1")), "inner-1")).toBe(
			6,
		);
	});
});
