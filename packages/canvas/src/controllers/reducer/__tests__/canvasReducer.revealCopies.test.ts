import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { applyActions, command, runCommands } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import type { Viewport } from "../../../rendering/Viewport";
import { readCopiedObjects } from "../../__tests__/support/readCopiedObjects";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ClipboardData } from "../../commands/selection/ClipboardData";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { CanvasAction } from "../CanvasActions";

/** A paste of `clipboard` read off the system clipboard as canvas objects. */
const pasteObjects = (clipboard: ClipboardData): CanvasAction => ({
	type: "PASTE_CLIPBOARD",
	text: null,
	objects: clipboard,
	partsJson: null,
	html: null,
});

/**
 * Duplicate and a repeated Paste pan the view just far enough to show copies
 * landing off screen, with a 48 px margin, and never change the zoom
 * (calcViewportToRevealObjects).
 */

/** A 1000x800 view at the given camera. */
const viewAt = (minX: number, minY: number): Viewport => ({
	minX,
	minY,
	width: 1000,
	height: 800,
	zoom: 1,
});

/** One 10x10 rect with its top-left corner at (x, y). */
const oneRectAt = (x: number, y: number): CanvasDoc =>
	({ version: 1, root: [rectDoc("rect-1", x, y)] }) as unknown as CanvasDoc;

/**
 * rect-1 at (x, y), plus two anchors down the left edge so the content spans
 * y 0..810, taller than the view: a flush wall then limits only the x pan.
 */
const anchoredRectAt = (x: number, y: number): CanvasDoc =>
	({
		version: 1,
		root: [
			rectDoc("anchor-top", 0, 0),
			rectDoc("anchor-bottom", 0, 800),
			rectDoc("rect-1", x, y),
		],
	}) as unknown as CanvasDoc;

/** A host wall flush with the content on every side. */
const flushWallLimit = (
	state: CanvasControllerState,
): CanvasControllerState["scrollLimit"] => ({
	...state.scrollLimit,
	hostConfig: { mode: "content", padding: 0 },
});

/** Center of the only selected object. */
const selectedCenter = (
	state: CanvasControllerState,
): { cx: number; cy: number } => {
	expect(state.selection.objectIds).toHaveLength(1);
	const selected = state.objects[state.selection.objectIds[0]] as unknown as {
		cx: number;
		cy: number;
	};
	return { cx: selected.cx, cy: selected.cy };
};

/** A click on the context menu's item for `commandId`. */
const contextMenuClick = (commandId: string): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type: "click",
			button: 0,
			pointerType: "mouse",
			targetKind: "menu",
			targetId: "context-menu",
			targetAction: `command:${commandId}`,
			start: { x: 0, y: 0 },
			last: { x: 0, y: 0 },
			clientLast: { x: 0, y: 0 },
			delta: { x: 0, y: 0 },
			clientDelta: { x: 0, y: 0 },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		},
	}) as unknown as CanvasAction;

describe("canvasReducer (integration)", () => {
	describe("Duplicate reveals its copies", () => {
		// The copy of a rect at (990, 100) spans x 1010..1020, past the right edge.
		const nearRightEdge = createTestState(oneRectAt(990, 100), {
			selection: selectionOf(["rect-1"]),
			viewport: viewAt(0, 0),
		});

		it("pans just far enough to show a copy landing off screen", () => {
			const duplicated = runCommands(nearRightEdge, "duplicate");

			expect(selectedCenter(duplicated)).toEqual({ cx: 1015, cy: 125 });
			// The copy's right edge 1020 plus the margin lands on the view's right edge.
			expect(duplicated.viewport).toEqual(viewAt(1020 + 48 - 1000, 0));
		});

		it("pans the same when run from the context menu", () => {
			const duplicated = applyActions(nearRightEdge, [
				contextMenuClick("duplicate"),
			]);

			expect(selectedCenter(duplicated)).toEqual({ cx: 1015, cy: 125 });
			expect(duplicated.viewport).toEqual(viewAt(1020 + 48 - 1000, 0));
		});

		it("stops the pan at the scroll wall, giving up the margin past it", () => {
			const base = createTestState(anchoredRectAt(990, 100));
			const walled = createTestState(anchoredRectAt(990, 100), {
				selection: selectionOf(["rect-1"]),
				viewport: viewAt(0, 0),
				scrollLimit: flushWallLimit(base),
			});

			const duplicated = runCommands(walled, "duplicate");

			expect(selectedCenter(duplicated)).toEqual({ cx: 1015, cy: 125 });
			// The copy's right edge 1020 is the content's, so the wall holds minX there.
			expect(duplicated.viewport).toEqual(viewAt(1020 - 1000, 0));
		});

		it("leaves the view alone when the copy is in view", () => {
			const inView = createTestState(oneRectAt(100, 100), {
				selection: selectionOf(["rect-1"]),
				viewport: viewAt(0, 0),
			});

			expect(runCommands(inView, "duplicate").viewport).toBe(inView.viewport);
		});
	});

	describe("a repeated Paste reveals its copy", () => {
		/** Copies rect-1 at (100, 100) and pastes it once, in view. */
		const pastedOnce = (): {
			once: CanvasControllerState;
			clipboard: ClipboardData;
		} => {
			const copied = applyActions(
				createTestState(oneRectAt(100, 100), {
					selection: selectionOf(["rect-1"]),
					viewport: viewAt(0, 0),
				}),
				[command("copy")],
			);
			const clipboard = readCopiedObjects(copied);
			const once = applyActions(copied, [pasteObjects(clipboard)]);
			expect(selectedCenter(once)).toEqual({ cx: 125, cy: 125 });
			expect(once.viewport).toBe(copied.viewport);
			return { once, clipboard };
		};

		it("walks on off screen instead of re-centering, and pans to the copy", () => {
			const { once, clipboard } = pastedOnce();
			// The view moved on, leaving the copy's next step (145, 145) off screen.
			const pannedAway = { ...once, viewport: viewAt(2000, 2000) };

			const twice = applyActions(pannedAway, [pasteObjects(clipboard)]);
			expect(selectedCenter(twice)).toEqual({ cx: 145, cy: 145 });
			expect(twice.lastDuplicate?.offset).toEqual({ x: 20, y: 20 });
			// The copy's top-left (140, 140) less the margin lands on the view's corner.
			expect(twice.viewport).toEqual(viewAt(140 - 48, 140 - 48));

			const thrice = applyActions(twice, [pasteObjects(clipboard)]);
			expect(selectedCenter(thrice)).toEqual({ cx: 165, cy: 165 });
			expect(thrice.viewport).toBe(twice.viewport);
		});

		it("leaves the view where it is when the paste pastes nothing", () => {
			const { once } = pastedOnce();
			// The copy is still selected and off screen, but nothing is left to paste:
			// the system clipboard holds other text and the internal clipboard nothing.
			const pannedAway = {
				...once,
				viewport: viewAt(2000, 2000),
				internalClipboard: null,
			};

			const after = applyActions(pannedAway, [
				{
					type: "PASTE_CLIPBOARD",
					text: "plain text",
					objects: null,
					partsJson: null,
					html: null,
				},
			]);
			expect(after.rootIds).toEqual(pannedAway.rootIds);
			expect(after.viewport).toBe(pannedAway.viewport);
		});

		it("keeps the step the user set when it carries the copy off screen", () => {
			const { once, clipboard } = pastedOnce();
			// Nudged to (1025, 125): the next copy steps a further (920, 20).
			const nudged = runCommands(
				once,
				...Array.from({ length: 90 }, () => "move-right-large"),
			);
			expect(selectedCenter(nudged)).toEqual({ cx: 1025, cy: 125 });

			const twice = applyActions(nudged, [pasteObjects(clipboard)]);
			expect(selectedCenter(twice)).toEqual({ cx: 1945, cy: 145 });
			expect(twice.viewport).toEqual(viewAt(1950 + 48 - 1000, 0));

			const thrice = applyActions(twice, [pasteObjects(clipboard)]);
			expect(selectedCenter(thrice)).toEqual({ cx: 2865, cy: 165 });
			expect(thrice.viewport).toEqual(viewAt(2870 + 48 - 1000, 0));
		});

		it("stops the pan at the scroll wall, giving up the margin past it", () => {
			const base = createTestState(anchoredRectAt(100, 100));
			const copied = applyActions(
				createTestState(anchoredRectAt(100, 100), {
					selection: selectionOf(["rect-1"]),
					viewport: viewAt(0, 0),
					scrollLimit: flushWallLimit(base),
				}),
				[command("copy")],
			);
			const clipboard = readCopiedObjects(copied);
			const once = applyActions(copied, [pasteObjects(clipboard)]);
			// Nudged to (1025, 125): the next copy steps a further (920, 20).
			const nudged = runCommands(
				once,
				...Array.from({ length: 90 }, () => "move-right-large"),
			);

			const twice = applyActions(nudged, [pasteObjects(clipboard)]);
			expect(selectedCenter(twice)).toEqual({ cx: 1945, cy: 145 });
			// The copy's right edge 1950 is the content's, so the wall holds minX there.
			expect(twice.viewport).toEqual(viewAt(1950 - 1000, 0));
		});
	});
});
