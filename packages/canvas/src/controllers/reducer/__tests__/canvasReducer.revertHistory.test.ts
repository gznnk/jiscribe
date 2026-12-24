import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { CanvasAction } from "../CanvasActions";
import { createTestState } from "./support/createTestState";
import {
	applyActions,
	command,
	testReducerRegistries,
} from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import { createTestPathDrawMode } from "../../__tests__/support/createTestPathDraw";
import { createTestSnapshot } from "../../__tests__/support/createTestSnapshot";
import type { CanvasControllerState, DocSnapshot } from "../../CanvasTypes";
import { readCachedSnapshotDoc } from "../../history/readCachedSnapshotDoc";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";

/**
 * REVERT_HISTORY stands in for however many undos it takes to reach an entry, so
 * what it must guarantee is that the two are indistinguishable afterwards — the
 * document, and both stacks down to the identity and order of every entry that
 * moved. Only the number of rebuilds along the way differs, which no assertion
 * here can see.
 */

/** A doc holding one rect at the given x, so each entry is told apart by it. */
const docAt = (x: number): CanvasDoc =>
	({ version: 1, root: [rectDoc("rect-1", x, 0)] }) as unknown as CanvasDoc;

/** past = [oldest, middle, newest], present = current, future = [ahead]. */
const entries = {
	oldest: createTestSnapshot(docAt(0)),
	middle: createTestSnapshot(docAt(10)),
	newest: createTestSnapshot(docAt(20)),
	current: createTestSnapshot(docAt(30)),
	ahead: createTestSnapshot(docAt(40)),
};

const createState = (
	overrides?: Partial<CanvasControllerState>,
): CanvasControllerState =>
	createTestState(docAt(30), {
		history: {
			past: [entries.oldest, entries.middle, entries.newest],
			present: entries.current,
			future: [entries.ahead],
		},
		...overrides,
	});

const revertTo = (entry: DocSnapshot): CanvasAction => ({
	type: "REVERT_HISTORY",
	entry: entry.source,
});

/** Center x of the fixture rect, which is 10 wide, so `docAt(x)` reads back x + 5. */
const cxOf = (state: CanvasControllerState) =>
	(state.objects["rect-1"] as unknown as { cx: number }).cx;

describe("canvasReducer (integration)", () => {
	describe("REVERT_HISTORY", () => {
		it("leaves the same stacks as undoing one entry at a time", () => {
			const state = createState();
			const undone = applyActions(state, [
				command("undo"),
				command("undo"),
				command("undo"),
			]);
			const reverted = applyActions(state, [revertTo(entries.oldest)]);

			expect(reverted.history.past).toEqual(undone.history.past);
			expect(reverted.history.present).toBe(undone.history.present);
			expect(reverted.history.future).toEqual(undone.history.future);
			expect(reverted.objects).toEqual(undone.objects);
		});

		it("puts the entries it passed over back in redo order, oldest first", () => {
			const reverted = applyActions(createState(), [revertTo(entries.oldest)]);

			expect(reverted.history.past).toEqual([]);
			expect(reverted.history.present).toBe(entries.oldest);
			// Everything after the target, then the state left behind, then what was
			// already ahead — so one redo steps forward by one entry.
			expect(reverted.history.future).toEqual([
				entries.middle,
				entries.newest,
				entries.current,
				entries.ahead,
			]);
		});

		it("restores the document the target entry holds", () => {
			const reverted = applyActions(createState(), [revertTo(entries.middle)]);

			expect(cxOf(reverted)).toBe(15);
			expect(reverted.history.past).toEqual([entries.oldest]);
		});

		it("finds an entry pinned while it was present after a commit moved it onto past", () => {
			// A saved present holds its Doc cache, so moving it onto past replaces
			// the entry object; the pin is its source.
			const committed = applyActions(
				createTestState(docAt(30), { selection: selectionOf(["rect-1"]) }),
				[command("move-right")],
			);
			readCachedSnapshotDoc(
				committed.history.present,
				testReducerRegistries.objectMapper,
				"file",
			);
			const pinned = committed.history.present.source;
			const state = applyActions(committed, [command("toggleLockAspectRatio")]);
			expect(state.history.past[1]).not.toBe(committed.history.present);
			expect(state.history.past[1].doc).toBeNull();

			const reverted = applyActions(state, [
				{ type: "REVERT_HISTORY", entry: pinned },
			]);

			expect(cxOf(reverted)).toBe(36);
			expect(reverted.history.present.source).toBe(pinned);
		});

		it("is a no-op for an entry that is not on the undo stack", () => {
			const state = createState();
			// Already the present one, and one that was never in this history at all.
			expect(applyActions(state, [revertTo(entries.current)])).toBe(state);
			expect(applyActions(state, [revertTo(entries.ahead)])).toBe(state);
			expect(
				applyActions(state, [revertTo(createTestSnapshot(docAt(99)))]),
			).toBe(state);
		});

		it("is a no-op while a text edit is open, like undo itself", () => {
			const state = createState({
				mode: { kind: "textEdit", draft: { text: "" } },
			} as Partial<CanvasControllerState>);

			expect(applyActions(state, [revertTo(entries.oldest)])).toBe(state);
		});

		it("is a no-op while a path is being placed, like undo itself", () => {
			const state = createState({ mode: createTestPathDrawMode() });

			expect(applyActions(state, [revertTo(entries.oldest)])).toBe(state);
		});

		it("is a no-op while a drag is in progress, like undo itself", () => {
			const state = createState({
				drag: {
					kind: "inert",
					startSnapshot: {},
					snapFeedback: null,
					axisLockFeedback: null,
					edgeScrollEnabled: false,
				},
			} as Partial<CanvasControllerState>);

			expect(applyActions(state, [revertTo(entries.oldest)])).toBe(state);
		});

		it("requests a save without recording a commit", () => {
			const state = createState();
			const reverted = applyActions(state, [revertTo(entries.oldest)]);

			// Restoring is not a new edit, but the file no longer matches what is on
			// screen — the same pairing undo makes.
			expect(reverted.commitVersion).toBe(state.commitVersion);
			expect(reverted.saveRequest.version).toBe(state.saveRequest.version + 1);
		});

		it("keeps the viewport, an open modal, and a selection the target still holds", () => {
			const state = createState({
				selection: selectionOf(["rect-1"]),
				activeModal: "export",
				// Shows the rect at every x the entries put it, margin included.
				viewport: { minX: -93, minY: -91, width: 800, height: 600, zoom: 2 },
			});
			const reverted = applyActions(state, [revertTo(entries.oldest)]);

			expect(reverted.viewport).toBe(state.viewport);
			expect(reverted.activeModal).toBe("export");
			expect(reverted.selection.objectIds).toEqual(["rect-1"]);
		});
	});
});
