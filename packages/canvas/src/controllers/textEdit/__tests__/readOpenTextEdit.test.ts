import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../states/objects/connector/ConnectorMapper";
import type { CanvasControllerState, TextEditDraft } from "../../CanvasTypes";
import { connectorLabelPartSelection } from "../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import { vertexPartSelection } from "../../selection/__tests__/support/vertexPartSelection";
import { readOpenTextEdit } from "../readOpenTextEdit";

type ResolveInput = Parameters<typeof readOpenTextEdit>[0];

/** A record-like shape with two named slots. */
const slotted: ObjectState = {
	id: "rec-1",
	type: "record",
	features: { text: "slots" },
	text: { name: { text: "User" }, rows: { text: ["id"] } },
} as unknown as ObjectState;

/** A shape holding one body rather than slots, picked as its `body` slot. */
const singleBody: ObjectState = {
	id: "rect-1",
	type: "rect",
	features: { text: "body" },
	text: { body: { text: "hi" } },
} as unknown as ObjectState;

const connector: ObjectState = {
	id: "c1",
	type: "connector",
	points: [],
	...connectorLabelToState(undefined),
} as unknown as ObjectState;

/** An object holding no text at all. */
const line: ObjectState = {
	id: "p1",
	type: "polyline",
	points: [],
} as unknown as ObjectState;

const objects: Record<string, ObjectState> = {
	"rec-1": slotted,
	"rect-1": singleBody,
	c1: connector,
	p1: line,
};

const input = (
	draft: TextEditDraft | null,
	selection: CanvasControllerState["selection"],
): ResolveInput => ({
	mode: draft === null ? { kind: "normal" } : { kind: "textEdit", draft },
	selection,
	objects,
});

describe("readOpenTextEdit", () => {
	it("returns null when no session is open", () => {
		expect(readOpenTextEdit(input(null, selectionOf(["rec-1"])))).toBeNull();
	});

	it("resolves a shape session to the selected object and slot, handing the draft on as the mode holds it", () => {
		const draft: TextEditDraft = {
			text: "Account",
			selection: { start: 0, end: 2 },
		};
		const openEdit = readOpenTextEdit(
			input(draft, selectionOf(["rec-1"], textSlotPartSelection("rows"))),
		);
		expect(openEdit).toEqual({ object: slotted, textSlotId: "rows", draft });
		expect(openEdit?.object).toBe(slotted);
		expect(openEdit?.draft).toBe(draft);
	});

	it("resolves a one-body shape's session through its body pick", () => {
		const openEdit = readOpenTextEdit(
			input(
				{ text: "hi" },
				selectionOf(["rect-1"], textSlotPartSelection("body")),
			),
		);
		expect(openEdit).toEqual({
			object: singleBody,
			textSlotId: "body",
			draft: { text: "hi" },
		});
	});

	it("resolves a connector label session to the connector and its label's slot, with the slot fields written alongside the text", () => {
		const slotFieldsAlongsideText = { position: 0.25, offset: 12 };
		const openEdit = readOpenTextEdit(
			input(
				{ text: "Yes", slotFieldsAlongsideText },
				selectionOf(["c1"], connectorLabelPartSelection()),
			),
		);
		expect(openEdit).toEqual({
			object: connector,
			textSlotId: "label",
			draft: { text: "Yes", slotFieldsAlongsideText },
		});
	});

	describe("throws on a broken invariant rather than letting the editor vanish", () => {
		it("no lone selected object to own the session", () => {
			expect(() =>
				readOpenTextEdit(input({ text: "x" }, selectionOf([]))),
			).toThrow(/0 selected objects/);
			expect(() =>
				readOpenTextEdit(
					input(
						{ text: "x" },
						selectionOf(["rec-1", "c1"], textSlotPartSelection("rows")),
					),
				),
			).toThrow(/2 selected objects/);
		});

		it("the selected object is gone", () => {
			expect(() =>
				readOpenTextEdit(
					input(
						{ text: "x" },
						selectionOf(["gone"], textSlotPartSelection("rows")),
					),
				),
			).toThrow(/gone/);
		});

		it("an object holding no text at all", () => {
			expect(() =>
				readOpenTextEdit(input({ text: "x" }, selectionOf(["p1"]))),
			).toThrow(/no text slots/);
		});

		it("a shape session with no text slot picked, whatever the type's text shape", () => {
			for (const objectId of ["rec-1", "rect-1", "c1"]) {
				expect(() =>
					readOpenTextEdit(input({ text: "x" }, selectionOf([objectId]))),
				).toThrow(new RegExp(`${objectId} with no text slot picked`));
				expect(() =>
					readOpenTextEdit(
						input(
							{ text: "x" },
							selectionOf([objectId], vertexPartSelection(0)),
						),
					),
				).toThrow(new RegExp(`${objectId} with no text slot picked`));
			}
		});

		it("a slot the object does not hold", () => {
			expect(() =>
				readOpenTextEdit(
					input(
						{ text: "x" },
						selectionOf(["rec-1"], textSlotPartSelection("missing")),
					),
				),
			).toThrow(/missing/);
		});
	});
});
