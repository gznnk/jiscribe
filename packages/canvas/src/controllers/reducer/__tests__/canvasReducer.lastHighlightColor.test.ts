import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import {
	applyActions,
	runCommands,
	testReducerRegistries,
} from "./support/dispatch";
import { rectDoc, twoRectsDoc } from "./support/fixtures";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";

/** The color picked last belongs to the person, not to the document. */

const doc = {
	version: 1,
	root: [{ ...(rectDoc("rect-1", 0, 0) as object), text: "hello" }],
} as unknown as CanvasDoc;

const LAST_COLOR = "#3b82f680";

const highlighted = () =>
	runCommands(
		createTestState(doc, {
			selection: selectionOf(["rect-1"]),
			lastHighlightColor: LAST_COLOR,
		}),
		"toggleHighlight",
	);

describe("canvasReducer - lastHighlightColor", () => {
	it("outlives undo and redo", () => {
		const undone = runCommands(highlighted(), "undo");
		expect(undone.history.future).toHaveLength(1);
		expect(undone.lastHighlightColor).toBe(LAST_COLOR);
		expect(runCommands(undone, "redo").lastHighlightColor).toBe(LAST_COLOR);
	});

	it.each(["LOAD_DOCUMENT", "SYNC_EXTERNAL"] as const)(
		"outlives %s, which swaps the document",
		(type) => {
			const next = applyActions(highlighted(), [
				{
					type,
					payload: canvasToState(
						twoRectsDoc,
						testReducerRegistries.objectMapper,
						testReducerRegistries.objectContentResizer,
					),
					doc: twoRectsDoc,
				},
			]);
			expect(Object.keys(next.objects)).toEqual(["rect-1", "rect-2"]);
			expect(next.lastHighlightColor).toBe(LAST_COLOR);
		},
	);
});
