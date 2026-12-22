import { advanceTextMeasurementGeneration } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { applyActions, runCommands } from "./support/dispatch";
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
	nudge,
	openedOn,
	outerDoc,
	savedDoc,
	select,
	syncOf,
	toScreen,
} from "./support/nestedCanvas";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { CanvasAction } from "../CanvasActions";

/**
 * One history across the inside and the outside of a canvas object: undo, redo
 * and revert restore the file, and leave the person where they are.
 */

const undo = (state: CanvasControllerState) => runCommands(state, "undo");
const redo = (state: CanvasControllerState) => runCommands(state, "redo");

const widthOfFrame = (value: number): CanvasAction => ({
	type: "TRANSFORM_PROPERTY_UPDATE",
	property: "width",
	value,
	commit: true,
});

const innerXOf = (state: CanvasControllerState, frameId = "frame-1") =>
	docObject(frameContentOf(state, frameId), "inner-1").x;

/** A small view on inner-1, so a reveal of anything else has to move it. */
const lookedAway = (state: CanvasControllerState): CanvasControllerState => ({
	...state,
	viewport: {
		...state.viewport,
		width: 60,
		height: 60,
		minX: -5,
		minY: -5,
	},
});

describe("canvasReducer (integration)", () => {
	describe("history while inside a canvas object", () => {
		it("undoes and redoes an inner edit inside", () => {
			const edited = applyActions(insideFrame(), nudge("inner-1"));
			const undone = undo(edited);
			expect(undone.enteredCanvas?.frameId).toBe("frame-1");
			expect(cxOf(undone, "inner-1")).toBe(5);
			expect(docObject(nestedDocOf(savedDoc(undone)), "inner-1").x).toBe(0);
			expect(undone.selection.objectIds).toEqual(["inner-1"]);

			const redone = redo(undone);
			expect(redone.enteredCanvas?.frameId).toBe("frame-1");
			expect(cxOf(redone, "inner-1")).toBe(6);
			expect(docObject(nestedDocOf(savedDoc(redone)), "inner-1").x).toBe(1);
		});

		it("undoes an inner edit from outside, staying outside", () => {
			const left = applyActions(insideFrame(), [...nudge("inner-1"), LEAVE]);
			expect(innerXOf(left)).toBe(1);

			const undone = undo(left);
			expect(undone.enteredCanvas).toBeNull();
			expect(innerXOf(undone)).toBe(0);
			expect(undone.objects["outer-group"]).toBeDefined();

			const redone = redo(undone);
			expect(redone.enteredCanvas).toBeNull();
			expect(innerXOf(redone)).toBe(1);
		});

		it("reveals the frame an inner edit undone from outside is in", () => {
			const left = applyActions(insideFrame(), [...nudge("inner-1"), LEAVE]);
			const away: CanvasControllerState = {
				...left,
				viewport: { ...left.viewport, minX: 5000 },
			};

			const { viewport } = undo(away);

			const frameOnScreen = toScreen(viewport, { x: 250, y: 125 });
			expect(frameOnScreen.x).toBeGreaterThan(0);
			expect(frameOnScreen.x).toBeLessThan(TEST_VIEWPORT.width);
			expect(viewport.zoom).toBe(away.viewport.zoom);
			// Something undone in view pans nothing.
			expect(undo(left).viewport).toBe(left.viewport);
		});

		it("undoes an outer edit from inside, staying inside", () => {
			const inside = lookedAway(
				applyActions(openedOn(outerDoc()), [...nudge("outer-1"), enter()]),
			);
			const outerCx = (state: CanvasControllerState) =>
				(
					state.enteredCanvas?.outer.objects["outer-1"] as unknown as {
						cx: number;
					}
				).cx;
			expect(outerCx(inside)).toBe(6);

			const undone = undo(inside);
			expect(undone.enteredCanvas?.frameId).toBe("frame-1");
			expect(undone.objects["inner-1"]).toBe(inside.objects["inner-1"]);
			expect(undone.objects["inner-group"]).toBeDefined();
			expect(outerCx(undone)).toBe(5);
			expect(undone.viewport).toBe(inside.viewport);

			const left = applyActions(undone, [LEAVE]);
			expect(cxOf(left, "outer-1")).toBe(5);
		});

		it("keeps the edits of two canvases apart, whichever one the person is in", () => {
			const inSecond = applyActions(insideFrame(), [
				...nudge("inner-1"),
				LEAVE,
				enter("frame-2"),
				...nudge("other-1"),
			]);
			const file = savedDoc(inSecond);
			expect(docObject(nestedDocOf(file, "frame-1"), "inner-1").x).toBe(1);
			expect(docObject(nestedDocOf(file, "frame-2"), "other-1").x).toBe(1);

			// Restoring an entry committed in the other canvas.
			const undone = undo(inSecond);
			expect(undone.enteredCanvas?.frameId).toBe("frame-2");
			expect(cxOf(undone, "other-1")).toBe(5);
			const undoneTwice = undo(undone);
			expect(undoneTwice.enteredCanvas?.frameId).toBe("frame-2");
			const outside = applyActions(undoneTwice, [LEAVE]);
			expect(innerXOf(outside)).toBe(0);

			// And back up from inside the first.
			const redone = redo(redo(applyActions(outside, [enter("frame-1")])));
			expect(redone.enteredCanvas?.frameId).toBe("frame-1");
			expect(cxOf(redone, "inner-1")).toBe(6);
			expect(
				docObject(
					frameContentOf(applyActions(redone, [LEAVE]), "frame-2"),
					"other-1",
				).x,
			).toBe(1);
		});

		it("puts the person outside when the restored file lacks the canvas, still asking for a save", () => {
			// inner-1 is an outer object here and a nested one in the next version, so
			// a selection carried over by id would name the wrong object.
			const opened = openedOn(
				docOf(rectDoc("inner-1", 300, 300), rectDoc("outer-1", 0, 0), {
					id: "outer-group",
					type: "group",
					children: [rectDoc("outer-2", 50, 50)],
				}),
			);
			const withFrame = applyActions(opened, [
				syncOf(
					opened,
					docOf(
						rectDoc("outer-1", 0, 0),
						{
							id: "outer-group",
							type: "group",
							children: [rectDoc("outer-2", 50, 50)],
						},
						frameDoc("frame-1", innerDoc()),
					),
				),
			]);
			const inside = applyActions(withFrame, [enter(), select("inner-1")]);

			const undone = undo(inside);

			expect(undone.enteredCanvas).toBeNull();
			expect(undone.selection.objectIds).toEqual([]);
			expect(Object.keys(undone.objects).sort()).toEqual([
				"inner-1",
				"outer-1",
				"outer-2",
				"outer-group",
			]);
			expect(undone.saveRequest.version).toBe(inside.saveRequest.version + 1);
			// The frame that went is in view, so nothing pans.
			expect(undone.viewport.zoom).toBeCloseTo(TEST_VIEWPORT.zoom, 8);
			expect(undone.viewport.minX).toBeCloseTo(TEST_VIEWPORT.minX, 8);
			expect(undone.viewport.minY).toBeCloseTo(TEST_VIEWPORT.minY, 8);
		});

		it("reveals the frame that went when it was out of view", () => {
			const farFrame = frameDoc("frame-1", innerDoc(), {
				x: 5000,
				y: 100,
				width: 100,
				height: 50,
			});
			const opened = openedOn(docOf(rectDoc("outer-1", 0, 0)));
			const inside = applyActions(opened, [
				syncOf(opened, docOf(rectDoc("outer-1", 0, 0), farFrame)),
				enter(),
			]);

			const { viewport } = undo(inside);

			const frameOnScreen = toScreen(viewport, { x: 5050, y: 125 });
			expect(frameOnScreen.x).toBeGreaterThan(0);
			expect(frameOnScreen.x).toBeLessThan(TEST_VIEWPORT.width);
		});

		it("takes the fit again when the restore changes the frame's rect, moving nothing being edited", () => {
			const outside = applyActions(openedOn(outerDoc()), [
				select("frame-1"),
				widthOfFrame(60),
			]);
			const inside = applyActions(outside, [enter()]);

			const undone = undo(inside);

			expect(undone.enteredCanvas?.fit).toEqual(
				insideFrame().enteredCanvas?.fit,
			);
			expect(undone.enteredCanvas?.fit).not.toEqual(inside.enteredCanvas?.fit);
			expect(undone.viewport).toBe(inside.viewport);
		});

		it("keeps the fit when the restored frame has a side of 0", () => {
			const zeroWidth = (state: CanvasControllerState) =>
				syncOf(
					state,
					docOf(
						frameDoc("frame-1", innerDoc(), {
							x: 200,
							y: 100,
							width: 0,
							height: 50,
						}),
					),
				);
			const flat = openedOn(
				docOf(
					frameDoc("frame-1", innerDoc(), {
						x: 200,
						y: 100,
						width: 0,
						height: 50,
					}),
				),
			);
			const inside = applyActions(flat, [
				syncOf(flat, docOf(frameDoc("frame-1", innerDoc()))),
				enter(),
			]);

			for (const state of [
				undo(inside),
				applyActions(inside, [zeroWidth(inside)]),
			]) {
				expect(state.enteredCanvas?.frameId).toBe("frame-1");
				expect(state.enteredCanvas?.fit).toEqual(inside.enteredCanvas?.fit);
			}
		});

		it("does not offer history while a text edit is open inside", () => {
			const typing = applyActions(insideFrame(), [
				...nudge("inner-1"),
				{ type: "COMMAND", commandId: "start-text-edit" },
			]);
			expect(typing.mode.kind).toBe("textEdit");
			expect(undo(typing)).toBe(typing);
		});

		it("reverts to an entry of another scope", () => {
			const left = applyActions(insideFrame(), [
				...nudge("inner-1"),
				...nudge("inner-2"),
				LEAVE,
				...nudge("outer-1"),
			]);
			const entry = left.history.past[1].source;
			const reverted = applyActions(left, [{ type: "REVERT_HISTORY", entry }]);
			expect(reverted.enteredCanvas).toBeNull();
			expect(innerXOf(reverted)).toBe(1);
			expect(docObject(frameContentOf(reverted), "inner-2").x).toBe(400);
			expect(cxOf(reverted, "outer-1")).toBe(5);
			expect(reverted.objects["outer-group"]).toBeDefined();
		});
	});

	describe("the nested objects an entry hands back", () => {
		const expectUntouched = (
			undone: CanvasControllerState,
			before: CanvasControllerState,
			left: CanvasControllerState,
		) => {
			for (const id of ["inner-2", "inner-3", "inner-group"]) {
				expect(undone.objects[id]).toBe(before.objects[id]);
			}
			expect(undone.viewport).toBe(left.viewport);
		};

		it("are the ones entered with, when the first inner edit is undone", () => {
			const inside = insideFrame();
			const edited = lookedAway(applyActions(inside, nudge("inner-1")));
			expectUntouched(undo(edited), inside, edited);
		});

		it("are the same after the text measurement moved on", () => {
			const inside = insideFrame();
			const edited = lookedAway(applyActions(inside, nudge("inner-1")));
			advanceTextMeasurementGeneration();
			expectUntouched(undo(edited), inside, edited);
		});

		it("are the same undoing into an earlier stay", () => {
			const inside = applyActions(insideFrame(), nudge("inner-1"));
			const reentered = applyActions(inside, [LEAVE, enter()]);
			for (const id of Object.keys(inside.objects)) {
				expect(reentered.objects[id]).toBe(inside.objects[id]);
			}
			const edited = lookedAway(applyActions(reentered, nudge("inner-1")));
			expectUntouched(undo(edited), inside, edited);
			expect(cxOf(undo(edited), "inner-1")).toBe(6);
			expect(cxOf(undo(undo(edited)), "inner-1")).toBe(5);
		});

		it("are the same after the file was saved before leaving", () => {
			const inside = applyActions(insideFrame(), nudge("inner-1"));
			// A save resolves the entry's Doc first, the way the save effect does.
			savedDoc(inside);
			const reentered = applyActions(inside, [LEAVE, enter()]);
			expect(reentered.objects["inner-2"]).toBe(inside.objects["inner-2"]);
		});

		it("are the same after a sync, an edit and its undo", () => {
			const inside = applyActions(insideFrame(), nudge("inner-1"));
			const synced = applyActions(inside, [
				syncOf(
					inside,
					docOf(
						frameDoc(
							"frame-1",
							docOf(rectDoc("inner-1", 30, 0), rectDoc("inner-2", 400, 200), {
								id: "inner-group",
								type: "group",
								children: [rectDoc("inner-3", 200, 100)],
							}),
						),
					),
				),
			]);
			expect(synced.objects["inner-2"]).toBe(inside.objects["inner-2"]);
			const edited = lookedAway(applyActions(synced, nudge("inner-1")));
			const undone = undo(edited);
			expectUntouched(undone, synced, edited);
			expect(cxOf(undone, "inner-1")).toBe(35);
		});
	});
});
