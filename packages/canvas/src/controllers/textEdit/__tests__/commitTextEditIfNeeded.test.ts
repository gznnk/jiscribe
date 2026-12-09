import type { ConnectorLabel } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { RichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import { describe, it, expect } from "vitest";

import type { ConnectorLabelPlacement } from "../../../rendering/objects/connector/geometry/label/calcConnectorLabelPlacement";
import type { ObjectPartKindDefinition } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import {
	createObjectPartKindRegistry,
	TEXT_SLOT_PART_KIND,
} from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import {
	connectorToDoc,
	connectorLabelToState,
} from "../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { TextSlots } from "../../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../../CanvasTypes";
import { defaultCanvasRegistries } from "../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../selection/__tests__/support/connectorLabelPartSelection";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import { createLabelPlacementSlotFields } from "../../utils/applyLabelPlacement";
import { readTextEditDraft } from "../../utils/readTextEditDraft";
import { commitTextEditIfNeeded } from "../commitTextEditIfNeeded";

type MinState = Pick<
	CanvasControllerState,
	"mode" | "selection" | "objects" | "commitVersion"
>;

const makeState = (overrides: Partial<MinState> = {}): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		selection: { objectIds: [], part: null },
		objects: {},
		commitVersion: 0,
		...overrides,
	}) as unknown as CanvasControllerState;

/** A shape slot edit as its two halves: the draft, and the selection that owns it. */
const shapeEdit = (
	objectId: string,
	slotId: string,
	text: RichText,
): Pick<MinState, "mode" | "selection"> => ({
	mode: { kind: "textEdit", draft: { text } },
	selection: { objectIds: [objectId], part: textSlotPartSelection(slotId) },
});

/** A connector label edit as its two halves: the draft (a label being created carries its placement), and the connector owning it with its label's slot picked. */
const labelEdit = (
	connectorId: string,
	text: string,
	placement?: ConnectorLabelPlacement,
): Pick<MinState, "mode" | "selection"> => ({
	mode: {
		kind: "textEdit",
		draft: {
			text,
			...(placement && {
				slotFieldsAlongsideText: createLabelPlacementSlotFields(placement),
			}),
		},
	},
	selection: { objectIds: [connectorId], part: connectorLabelPartSelection() },
});

// object with keyed text slots (passes isTextStyleState)
const textObj = (id: string, text: TextSlots) =>
	({ id, type: "rect", text }) as unknown;

const readTextSlots = (state: CanvasControllerState, id: string): TextSlots =>
	(state.objects[id] as unknown as { text: TextSlots }).text;

describe("commitTextEditIfNeeded", () => {
	it("no session open -> returns the same reference", () => {
		const state = makeState({ mode: { kind: "normal" } });
		expect(commitTextEditIfNeeded(state, defaultCanvasRegistries)).toBe(state);
	});

	it("throws when the selected object the session belongs to is gone", () => {
		const state = makeState({
			...shapeEdit("missing", "body", "hello"),
		});
		expect(() =>
			commitTextEditIfNeeded(state, defaultCanvasRegistries),
		).toThrow(/missing/);
	});

	it("throws when the selected object's text is no slot map (fails isTextStyleState)", () => {
		// isTextStyleState returns false unless text is the keyed normal form
		const invalidTextObj = { id: "r1", type: "rect", text: 123 };
		const state = makeState({
			objects: {
				r1: invalidTextObj as unknown as CanvasControllerState["objects"][string],
			},
			...shapeEdit("r1", "body", "hello"),
		});
		expect(() =>
			commitTextEditIfNeeded(state, defaultCanvasRegistries),
		).toThrow(/no text slots/);
	});

	it("text unchanged -> closes the session but does not bump commitVersion", () => {
		const obj = textObj("r1", { body: { text: "same text" } });
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "body", "same text"),
			commitVersion: 5,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(5);
	});

	it("text changed -> updates the text and increments commitVersion", () => {
		const obj = textObj("r1", { body: { text: "old text" } });
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "body", "new text"),
			commitVersion: 3,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(4);
		expect(readTextSlots(result, "r1")).toEqual({ body: { text: "new text" } });
	});

	it("keeps the edited slot's styling, only its content changing", () => {
		const obj = textObj("r1", {
			body: { text: "old text", fontSize: 20, fontWeight: "bold" },
		});
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "body", "new text"),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextSlots(result, "r1")).toEqual({
			body: { text: "new text", fontSize: 20, fontWeight: "bold" },
		});
	});

	it("does not mutate the original objects when updating text (immutable)", () => {
		const obj = textObj("r1", { body: { text: "original" } });
		const originalObjects = {
			r1: obj as CanvasControllerState["objects"][string],
		};
		const state = makeState({
			objects: originalObjects,
			...shapeEdit("r1", "body", "updated"),
		});
		commitTextEditIfNeeded(state, defaultCanvasRegistries);
		const originalObj = originalObjects["r1"] as unknown as { text: TextSlots };
		expect(originalObj.text).toEqual({ body: { text: "original" } });
	});

	// ─── multi-slot write-back ───

	it("writes back only the edited slot, keeping the others and the key order", () => {
		const obj = textObj("r1", {
			name: { text: "User" },
			rows: { text: ["id", "name"] },
		});
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "name", "Account"),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextSlots(result, "r1")).toEqual({
			name: { text: "Account" },
			rows: { text: ["id", "name"] },
		});
		expect(Object.keys(readTextSlots(result, "r1"))).toEqual(["name", "rows"]);
	});

	it("splits the edited text on newlines for a slot holding rows", () => {
		const obj = textObj("r1", {
			name: { text: "User" },
			rows: { text: ["id"] },
		});
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "rows", "id\nname"),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextSlots(result, "r1").rows.text).toEqual(["id", "name"]);
	});

	it("compares a row slot against its joined form, so an unchanged edit does not commit", () => {
		const obj = textObj("r1", { rows: { text: ["id", "name"] } });
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "rows", "id\nname"),
			commitVersion: 7,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(7);
	});

	// ─── connector label (the `label` text slot) ───
	const connectorObj = (id: string, label?: ConnectorLabel) =>
		({
			id,
			type: "connector",
			points: [],
			source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
			target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
			...connectorLabelToState(label),
		}) as unknown as CanvasControllerState["objects"][string];

	/** The connector's label as its doc writes it. */
	const docLabelOf = (
		state: CanvasControllerState,
		id: string,
	): ConnectorLabel | undefined =>
		connectorToDoc(state.objects[id] as ConnectorState).label;

	it("connector: entering text from no label -> creates the label and commits", () => {
		const state = makeState({
			objects: { c1: connectorObj("c1") },
			...labelEdit("c1", "Yes"),
			commitVersion: 1,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(2);
		expect(docLabelOf(result, "c1")).toEqual({ text: "Yes" });
	});

	it("connector: committing a bare label (text only) with an empty string -> removes the label", () => {
		const state = makeState({
			objects: { c1: connectorObj("c1", { text: "Yes" }) },
			...labelEdit("c1", ""),
			commitVersion: 1,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(result.commitVersion).toBe(2);
		expect(docLabelOf(result, "c1")).toBeUndefined();
	});

	it("connector: committing a styled label with an empty string -> keeps the style but drops the placement", () => {
		// the style of a label is not discarded when emptied; its placement is,
		// since it describes a label that no longer exists.
		const state = makeState({
			objects: {
				c1: connectorObj("c1", {
					text: "Yes",
					fill: "#dc2626",
					fontWeight: "bold",
					position: 0.3,
					offset: 20,
				}),
			},
			...labelEdit("c1", ""),
			commitVersion: 1,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(result.commitVersion).toBe(2);
		expect(docLabelOf(result, "c1")).toEqual({
			text: "",
			fill: "#dc2626",
			fontWeight: "bold",
		});
	});

	it("connector: committing a dragged but unstyled label with an empty string -> removes the label", () => {
		// nothing but the placement remains after emptying, and that is dropped too.
		const state = makeState({
			objects: {
				c1: connectorObj("c1", { text: "Yes", position: 0.3, offset: 20 }),
			},
			...labelEdit("c1", ""),
			commitVersion: 1,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(result.commitVersion).toBe(2);
		expect(docLabelOf(result, "c1")).toBeUndefined();
	});

	it("connector: after emptying a styled label, re-entering text -> the style is restored", () => {
		const state = makeState({
			objects: {
				c1: connectorObj("c1", {
					text: "",
					fill: "#dc2626",
					fontWeight: "bold",
				}),
			},
			...labelEdit("c1", "No"),
			commitVersion: 1,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(docLabelOf(result, "c1")).toEqual({
			text: "No",
			fill: "#dc2626",
			fontWeight: "bold",
		});
	});

	it("connector: does not mutate the original objects when updating the label (immutable)", () => {
		const originalObjects = {
			c1: connectorObj("c1", { text: "Yes", fill: "#dc2626" }),
		};
		const state = makeState({
			objects: originalObjects,
			...labelEdit("c1", "No"),
		});
		commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(
			(originalObjects["c1"] as unknown as ConnectorState).text.label.text,
		).toBe("Yes");
	});

	// ─── the slot fields written alongside the text (a label being created takes its placement there) ───
	it("connector: a new label takes the placement from the draft", () => {
		const state = makeState({
			objects: { c1: connectorObj("c1") },
			...labelEdit("c1", "Yes", { position: 0.25, offset: 12 }),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(docLabelOf(result, "c1")).toEqual({
			text: "Yes",
			position: 0.25,
			offset: 12,
		});
	});

	it("connector: a pending placement on the midpoint is pruned to no keys", () => {
		const state = makeState({
			objects: { c1: connectorObj("c1") },
			...labelEdit("c1", "Yes", { position: 0.5, offset: 0 }),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(docLabelOf(result, "c1")).toEqual({ text: "Yes" });
	});

	it("connector: an empty text commits no label even with a pending placement", () => {
		const state = makeState({
			objects: { c1: connectorObj("c1") },
			...labelEdit("c1", "", { position: 0.25, offset: 12 }),
			commitVersion: 1,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(docLabelOf(result, "c1")).toBeUndefined();
		// Nothing changed, so the session only closes.
		expect(result.commitVersion).toBe(1);
	});

	it("connector: a new label opened with no placement (Enter) commits on the default one", () => {
		const state = makeState({
			objects: { c1: connectorObj("c1", { text: "", fill: "#dc2626" }) },
			...labelEdit("c1", "Yes"),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(docLabelOf(result, "c1")).toEqual({ text: "Yes", fill: "#dc2626" });
	});

	it("connector: an emptied label kept for its styles takes the pending placement beside them", () => {
		const state = makeState({
			objects: {
				c1: connectorObj("c1", { text: "", fill: "#dc2626" }),
			},
			...labelEdit("c1", "Back", { position: 0.75, offset: 0 }),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(docLabelOf(result, "c1")).toEqual({
			text: "Back",
			position: 0.75,
			fill: "#dc2626",
		});
	});

	it("connector: the pending placement goes in even when the text reads back unchanged", () => {
		// A style written while the label is created lands the draft text in the
		// slot first (applyStyleIntent), so the commit finds the text unchanged.
		const state = makeState({
			objects: { c1: connectorObj("c1", { text: "Yes", fontSize: 20 }) },
			...labelEdit("c1", "Yes", { position: 0.25, offset: 12 }),
			commitVersion: 4,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(result.commitVersion).toBe(5);
		expect(docLabelOf(result, "c1")).toEqual({
			text: "Yes",
			position: 0.25,
			offset: 12,
			fontSize: 20,
		});
	});

	it("connector: an existing label keeps its own placement (no pending one)", () => {
		const state = makeState({
			objects: {
				c1: connectorObj("c1", { text: "Yes", position: 0.3, offset: 20 }),
			},
			...labelEdit("c1", "No"),
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(docLabelOf(result, "c1")).toEqual({
			text: "No",
			position: 0.3,
			offset: 20,
		});
	});

	it("connector: label unchanged -> commitVersion does not increase", () => {
		const state = makeState({
			objects: { c1: connectorObj("c1", { text: "Yes" }) },
			...labelEdit("c1", "Yes"),
			commitVersion: 7,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(7);
	});

	it("connector: emptying an existing label lands as a Delete of it from the label as it stood", () => {
		const before = connectorObj("c1", {
			text: "Yes",
			fill: "#dc2626",
			position: 0.3,
			offset: 20,
		});
		const state = {
			...makeState({
				objects: { c1: before },
				...labelEdit("c1", ""),
				commitVersion: 1,
			}),
			lastDuplicate: { sourceIds: ["c1"], offset: { x: 10, y: 10 } },
		} as unknown as CanvasControllerState;
		const deleted = defaultCanvasRegistries.objectPartKind
			.get("connector", TEXT_SLOT_PART_KIND)
			?.delete?.(before, ["label"]);

		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);

		expect(result.objects["c1"]).toEqual(deleted?.object);
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.selection).toEqual({ objectIds: ["c1"], part: null });
		expect(result.lastDuplicate).toBeNull();
		expect(result.commitVersion).toBe(2);
	});

	// ─── a slot the commit takes away, through the type's "textSlot" kind ───

	/** A kind whose slot exists only while it holds text, as a connector's label does. */
	const vanishingSlotKind = (
		deletion: ObjectPartKindDefinition["delete"],
	): ObjectPartKindDefinition => ({
		kind: TEXT_SLOT_PART_KIND,
		has: (object, partId) =>
			(object as unknown as { text: TextSlots }).text[partId]?.text !== "",
		delete: deletion,
	});

	const registriesWith = (textSlotKind: ObjectPartKindDefinition) => {
		const objectPartKind = createObjectPartKindRegistry();
		objectPartKind.register("card", [textSlotKind]);
		return { objectPartKind };
	};

	const cardObj = (id: string, text: string) =>
		({ id, type: "card", text: { body: { text } } }) as unknown as ObjectState;

	it("hands the kind's delete the object as it stood before the commit, and applies its connect point remap", () => {
		const seen: unknown[] = [];
		const onPoint = {
			id: "c1",
			type: "connector",
			points: [],
			source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
			target: {
				owner: { id: "k1" },
				anchor: { kind: "connectPoint", id: "p:0" },
			},
		} as unknown as ObjectState;
		const registries = registriesWith(
			vanishingSlotKind((object, partIds) => {
				seen.push([object, partIds]);
				return {
					object: { ...object, removed: true } as ObjectState,
					connectPointRemap: { "p:0": { kind: "center" } },
				};
			}),
		);
		const before = cardObj("k1", "Title");
		const state = makeState({
			objects: { k1: before, c1: onPoint },
			...shapeEdit("k1", "body", ""),
			commitVersion: 4,
		});

		const result = commitTextEditIfNeeded(state, registries);

		expect(seen).toEqual([[before, ["body"]]]);
		expect(result.objects["k1"]).toEqual({ ...before, removed: true });
		expect((result.objects["c1"] as ConnectorState).target.anchor).toEqual({
			kind: "center",
		});
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(5);
	});

	it("writes the emptied text as it is when the kind refuses the deletion", () => {
		const registries = registriesWith(vanishingSlotKind(() => null));
		const state = makeState({
			objects: { k1: cardObj("k1", "Title") },
			...shapeEdit("k1", "body", ""),
			commitVersion: 4,
		});

		const result = commitTextEditIfNeeded(state, registries);

		expect(readTextSlots(result, "k1")).toEqual({ body: { text: "" } });
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(5);
	});

	it("writes the emptied text as it is when the kind declares no deletion", () => {
		const registries = registriesWith(vanishingSlotKind(undefined));
		const state = makeState({
			objects: { k1: cardObj("k1", "Title") },
			...shapeEdit("k1", "body", ""),
		});

		const result = commitTextEditIfNeeded(state, registries);

		expect(readTextSlots(result, "k1")).toEqual({ body: { text: "" } });
	});

	it("writes an emptied shape slot as empty text, the slot outliving its text", () => {
		const state = makeState({
			objects: {
				r1: textObj("r1", {
					body: { text: "old", fontSize: 20 },
				}) as CanvasControllerState["objects"][string],
			},
			...shapeEdit("r1", "body", ""),
			commitVersion: 2,
		});

		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);

		expect(readTextSlots(result, "r1")).toEqual({
			body: { text: "", fontSize: 20 },
		});
		expect(result.commitVersion).toBe(3);
	});

	// ─── slot routing ───

	it("throws on a slot the shape does not hold", () => {
		const obj = textObj("r1", { body: { text: "original" } });
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "unknown", "edited"),
			commitVersion: 2,
		});
		expect(() =>
			commitTextEditIfNeeded(state, defaultCanvasRegistries),
		).toThrow(/unknown/);
	});

	it('throws on slotId "label" too, which is no reserved name', () => {
		const obj = textObj("r1", { body: { text: "original" } });
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "label", "edited"),
			commitVersion: 2,
		});
		expect(() =>
			commitTextEditIfNeeded(state, defaultCanvasRegistries),
		).toThrow(/label/);
	});

	it('a shape slot named "label" is not reserved -> commits into that slot', () => {
		const obj = textObj("r1", { label: { text: "original", fontSize: 12 } });
		const state = makeState({
			objects: { r1: obj as CanvasControllerState["objects"][string] },
			...shapeEdit("r1", "label", "edited"),
			commitVersion: 2,
		});
		const result = commitTextEditIfNeeded(state, defaultCanvasRegistries);
		expect(readTextEditDraft(result)).toBeNull();
		expect(result.commitVersion).toBe(3);
		expect(readTextSlots(result, "r1")).toEqual({
			label: { text: "edited", fontSize: 12 },
		});
	});

	it("throws on a slot edit whose selected object holds no text", () => {
		const line = {
			id: "p1",
			type: "polyline",
			points: [],
		} as unknown as CanvasControllerState["objects"][string];
		const state = makeState({
			objects: { p1: line },
			...shapeEdit("p1", "body", "edited"),
			commitVersion: 2,
		});
		expect(() =>
			commitTextEditIfNeeded(state, defaultCanvasRegistries),
		).toThrow(/no text slots/);
	});
});
