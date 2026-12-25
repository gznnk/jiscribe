import { describe, expect, it } from "vitest";

import type { AiHandleOp } from "../../canvasOps";
import { applyHandleOp } from "../applyHandleOp";
import { createFakeHandleControl, createIdleStatus } from "./fakeHandleControl";
import { PAGE_DOC } from "./nestedDrawnDoc";

type ScreenOp = Exclude<AiHandleOp, { kind: "captureCanvas" }>;

const REFUSAL_TEXT =
	"the document on screen is a page document, which has no coordinates: this tool works on a canvas only";

const COORDINATE_OPS: readonly ScreenOp[] = [
	{ kind: "centerView", x: 0, y: 0 },
	{ kind: "setView", minX: 0, minY: 0, zoom: 1 },
	{ kind: "getView" },
	{ kind: "fitView", target: "all" },
	{ kind: "measureText", id: "intro" },
	{ kind: "findOverlaps" },
	{ kind: "measureConnectorPath", id: "intro" },
	{ kind: "measureVisualBounds", ids: ["intro"] },
	{ kind: "hitTest", point: { x: 0, y: 0 } },
	{ kind: "toWorld", x: 0, y: 0 },
	{ kind: "toClient", x: 0, y: 0 },
];

describe("applyHandleOp on a page document", () => {
	it.each(COORDINATE_OPS)(
		"refuses $kind, which works by coordinates",
		async (op) => {
			expect(
				await applyHandleOp(op, createFakeHandleControl(), PAGE_DOC),
			).toEqual({ ok: false, text: REFUSAL_TEXT });
		},
	);

	it("refuses with that reason even with no canvas mounted, opening one being no way out", async () => {
		expect(
			await applyHandleOp(
				{ kind: "getView" },
				createFakeHandleControl({ isAvailable: () => false }),
				PAGE_DOC,
			),
		).toEqual({ ok: false, text: REFUSAL_TEXT });
	});

	it("asks for a mounted canvas for what does work on one", async () => {
		const result = await applyHandleOp(
			{ kind: "getSelection" },
			createFakeHandleControl({ isAvailable: () => false }),
			PAGE_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("no canvas is on screen right now");
	});

	it("names the paragraphs selected, and what a page leaves out of a selection", async () => {
		const result = await applyHandleOp(
			{ kind: "selectObjects", ids: ["intro", "body"] },
			createFakeHandleControl({
				selectObjects: () => ({
					selectedIds: ["intro"],
					ignoredIds: ["body"],
				}),
			}),
			PAGE_DOC,
		);

		expect(result).toEqual({
			ok: true,
			text: 'selected "intro" (could not select "body": not on the page, the page itself, or the document is open for viewing only, which selects nothing)',
		});
	});

	it("reads an empty selection as one of paragraphs", async () => {
		const result = await applyHandleOp(
			{ kind: "getSelection" },
			createFakeHandleControl(),
			PAGE_DOC,
		);

		expect(result).toEqual({
			ok: true,
			text: 'no paragraph is selected right now (a text cursor alone selects none), so a request pointing at "this" or "these" has to be settled another way: ask the user which paragraphs they mean, or select_objects the ones you think they mean and let them correct you',
		});
	});

	it("asks for no hold while a word is being composed, and says what an edit there costs", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					...createIdleStatus(),
					editingTextId: "intro",
				}),
			}),
			PAGE_DOC,
		);

		expect(result).toEqual({
			ok: true,
			text: 'the user is composing a word in "intro" with an input method: an edit to that paragraph takes the word back, while edits to the other paragraphs are safe.',
		});
	});

	it("says that nothing has to wait while no word is being composed", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl(),
			PAGE_DOC,
		);

		expect(result).toEqual({
			ok: true,
			text: "no word is being composed, and a page document can be edited while the user types in it.",
		});
	});

	it("names an open dialog and a document open for viewing only", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					...createIdleStatus(),
					modal: "shortcutHelp",
					isPreviewing: true,
				}),
			}),
			PAGE_DOC,
		);

		expect(result.text).toBe(
			'no word is being composed, and a page document can be edited while the user types in it; the "shortcutHelp" dialog is open; the document is open for viewing only: the user edits nothing there.',
		);
	});
});
