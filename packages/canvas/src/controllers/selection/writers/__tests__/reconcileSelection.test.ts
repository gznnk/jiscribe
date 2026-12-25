import {
	PolygonFeatures,
	PolylineFeatures,
	type ConnectorLabel,
} from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	createObjectPartKindRegistry,
	type ObjectPartKindDefinition,
	TEXT_SLOT_PART_KIND,
} from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import type {
	CanvasControllerState,
	TextEditDraft,
} from "../../../CanvasTypes";
import { createConnectorLabelTextSlotPartKind } from "../../../parts/kinds/connectorLabelTextSlotPartKind";
import { createTextSlotPartKindDefinition } from "../../../parts/kinds/textSlotPartKind";
import { createVertexPartKindDefinition } from "../../../parts/kinds/vertexPartKind";
import { createCanvasRegistries } from "../../../registries/createCanvasRegistries";
import { readTextEditDraft } from "../../../utils/uiState/readTextEditDraft";
import { connectorLabelPartSelection } from "../../__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../__tests__/support/selectionOf";
import { vertexPartSelection } from "../../__tests__/support/vertexPartSelection";
import type { ObjectPartSelection } from "../../CanvasSelection";
import { reconcileSelection } from "../reconcileSelection";

/** A record-like shape: multiple text slots, declared via features.text = "slots". */
const slotShape = (id: string): ObjectState =>
	({
		id,
		type: "record",
		features: { text: "slots" },
		text: { name: { text: "User" }, rows: { text: ["id: string"] } },
	}) as unknown as ObjectState;

/** A shape holding one body, picked below itself as its `body` slot. */
const singleBodyShape = (id: string): ObjectState =>
	({
		id,
		type: "rect",
		features: { text: "body" },
		text: { body: { text: "hello" } },
	}) as unknown as ObjectState;

/**
 * A slot type picking something else of its own as well: the one way
 * `selection.part` can be live and still name no slot to write a draft back to.
 */
const cellShape = (id: string): ObjectState =>
	({
		id,
		type: "table",
		features: { text: "slots" },
		text: { a1: { text: "x" } },
	}) as unknown as ObjectState;

/** The second kind "table" declares, every id of which it holds. */
const cellPartKind: ObjectPartKindDefinition = {
	kind: "cell",
	has: () => true,
};

/** A single-cell pick, the shape of a part of the kind that is no slot. */
const cellPart: ObjectPartSelection = {
	kind: cellPartKind.kind,
	ranges: [{ anchorId: "a1", focusId: "a1" }],
};

/** A connector carrying two waypoints, the parts of its `vertex` kind, and the label given (none by default). */
const connector = (id: string, label?: ConnectorLabel): ObjectState =>
	({
		id,
		type: "connector",
		points: [
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
		],
		...connectorLabelToState(label),
	}) as unknown as ObjectState;

/** An object holding no text and declaring no part. */
const line = (id: string): ObjectState =>
	({
		id,
		type: "polyline",
		features: PolylineFeatures,
		points: [],
	}) as unknown as ObjectState;

/**
 * The registry every case here reconciles against: "record" and "rect" take part
 * the way applyObjectDefinition makes every text-holding type take part,
 * "table" takes both that and cells of its own, "connector" declares its
 * waypoints and takes its label's text slot kind as applyObjectDefinition
 * registers it, and nothing else takes part at all.
 */
const objectPartKind = createObjectPartKindRegistry();
objectPartKind.register("record", [createTextSlotPartKindDefinition()]);
objectPartKind.register("rect", [createTextSlotPartKindDefinition()]);
objectPartKind.register("table", [
	createTextSlotPartKindDefinition(),
	cellPartKind,
]);
objectPartKind.register<ConnectorState>("connector", [
	createVertexPartKindDefinition<ConnectorState>(2),
	createConnectorLabelTextSlotPartKind(createCanvasRegistries()),
]);

const makeState = (
	objects: Record<string, ObjectState>,
	selectedIds: string[],
	part: ObjectPartSelection | null,
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		objects,
		selection: selectionOf(selectedIds, part),
	}) as unknown as CanvasControllerState;

/** The same state with an editing session open over whatever it has selected. */
const editing = (
	state: CanvasControllerState,
	draft: TextEditDraft,
): CanvasControllerState => ({ ...state, mode: { kind: "textEdit", draft } });

/** The single-slot part selection most cases here are built from. */
const textSlot = (slotId: string): ObjectPartSelection => ({
	kind: TEXT_SLOT_PART_KIND,
	ranges: [{ anchorId: slotId, focusId: slotId }],
});

describe("reconcileSelection", () => {
	it("returns the state itself (same reference) when the selection is valid", () => {
		const state = makeState(
			{ "rec-1": slotShape("rec-1") },
			["rec-1"],
			textSlot("rows"),
		);
		expect(reconcileSelection(state, objectPartKind)).toBe(state);
	});

	it("returns the state itself when nothing is part-selected", () => {
		const state = makeState({ "rec-1": slotShape("rec-1") }, ["rec-1"], null);
		expect(reconcileSelection(state, objectPartKind)).toBe(state);
	});

	it("clears the selection once it covers more than its own object", () => {
		const objects = {
			"rec-1": slotShape("rec-1"),
			"rec-2": slotShape("rec-2"),
		};
		const slot = textSlot("name");
		expect(
			reconcileSelection(
				makeState(objects, ["rec-1", "rec-2"], slot),
				objectPartKind,
			).selection.part,
		).toBeNull();
		expect(
			reconcileSelection(makeState(objects, [], slot), objectPartKind).selection
				.part,
		).toBeNull();
	});

	it("clears the selection when the object is gone", () => {
		const state = makeState({}, ["rec-1"], textSlot("name"));
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("clears the selection when the object's type registers no such kind", () => {
		const state = makeState(
			{ "c-1": connector("c-1") },
			["c-1"],
			textSlot("body"),
		);
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("keeps the body picked on a one-body shape", () => {
		const state = makeState(
			{ "rect-1": singleBodyShape("rect-1") },
			["rect-1"],
			textSlot("body"),
		);
		expect(reconcileSelection(state, objectPartKind)).toBe(state);
	});

	it("clears a slot a one-body shape does not hold", () => {
		const state = makeState(
			{ "rect-1": singleBodyShape("rect-1") },
			["rect-1"],
			textSlot("title"),
		);
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("clears the selection when the slot no longer exists on the object", () => {
		const state = makeState(
			{ "rec-1": slotShape("rec-1") },
			["rec-1"],
			textSlot("operations"),
		);
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("clears a slot id that only names an Object.prototype member", () => {
		const state = makeState(
			{ "rec-1": slotShape("rec-1") },
			["rec-1"],
			textSlot("toString"),
		);
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("clears the selection when the object's text is not the keyed normal form", () => {
		const brokenShape = {
			id: "rec-1",
			type: "record",
			features: { text: "slots" },
			text: 123,
		} as unknown as ObjectState;
		const state = makeState(
			{ "rec-1": brokenShape },
			["rec-1"],
			textSlot("name"),
		);
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("clears the whole selection when one range has a dead end, rather than narrowing it", () => {
		const state = makeState({ "rec-1": slotShape("rec-1") }, ["rec-1"], {
			kind: TEXT_SLOT_PART_KIND,
			ranges: [
				{ anchorId: "name", focusId: "rows" },
				{ anchorId: "name", focusId: "operations" },
			],
		});
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("keeps a vertex picked on the selected connector", () => {
		const state = makeState(
			{ "c-1": connector("c-1") },
			["c-1"],
			vertexPartSelection(1),
		);
		expect(reconcileSelection(state, objectPartKind)).toBe(state);
	});

	it("clears a vertex picked on a connector another object has since replaced", () => {
		const objects = { "c-1": connector("c-1"), "rec-1": slotShape("rec-1") };
		const pick = vertexPartSelection(1);
		expect(
			reconcileSelection(makeState(objects, ["rec-1"], pick), objectPartKind)
				.selection.part,
		).toBeNull();
		expect(
			reconcileSelection(makeState(objects, ["c-2"], pick), objectPartKind)
				.selection.part,
		).toBeNull();
	});

	it("clears a vertex the connector has outgrown", () => {
		const state = makeState(
			{ "c-1": connector("c-1") },
			["c-1"],
			vertexPartSelection(7),
		);
		expect(reconcileSelection(state, objectPartKind).selection.part).toBeNull();
	});

	it("keeps the label picked on the selected connector while it has text", () => {
		const state = makeState(
			{ "c-1": connector("c-1", { text: "Yes" }) },
			["c-1"],
			connectorLabelPartSelection(),
		);
		expect(reconcileSelection(state, objectPartKind)).toBe(state);
	});

	it("clears a picked label once it is gone or emptied (undo, a blank edit, an AI edit)", () => {
		for (const labeled of [
			connector("c-1"),
			connector("c-1", { text: "", fill: "#fff" }),
		]) {
			const state = makeState(
				{ "c-1": labeled },
				["c-1"],
				connectorLabelPartSelection(),
			);
			const after = reconcileSelection(state, objectPartKind);
			expect(after.selection).toEqual(selectionOf(["c-1"]));
		}
	});

	it("returns the state itself when every range survived", () => {
		const state = makeState({ "rec-1": slotShape("rec-1") }, ["rec-1"], {
			kind: TEXT_SLOT_PART_KIND,
			ranges: [
				{ anchorId: "name", focusId: "name" },
				{ anchorId: "rows", focusId: "name" },
			],
		});
		expect(reconcileSelection(state, objectPartKind)).toBe(state);
	});

	/**
	 * The other half of what hangs off the selection. Every case here is a state
	 * `readOpenTextEdit` would throw on, so what this proves is that no state the
	 * reducer hands on can reach it.
	 */
	describe("an open text edit", () => {
		it("survives while the slot it is on does", () => {
			const state = editing(
				makeState({ "rec-1": slotShape("rec-1") }, ["rec-1"], textSlot("name")),
				{ text: "edited" },
			);
			expect(reconcileSelection(state, objectPartKind)).toBe(state);
		});

		it("survives on a one-body shape while its body is picked", () => {
			const state = editing(
				makeState(
					{ "rect-1": singleBodyShape("rect-1") },
					["rect-1"],
					textSlot("body"),
				),
				{ text: "edited" },
			);
			expect(reconcileSelection(state, objectPartKind)).toBe(state);
		});

		it("is discarded on a one-body shape that picks nothing, as on a slot type", () => {
			const state = editing(
				makeState({ "rect-1": singleBodyShape("rect-1") }, ["rect-1"], null),
				{ text: "edited" },
			);
			const after = reconcileSelection(state, objectPartKind);
			expect(after.selection).toBe(state.selection);
			expect(readTextEditDraft(after)).toBeNull();
		});

		it("is discarded on a slot type that picks nothing, which names no slot", () => {
			const state = editing(
				makeState({ "rec-1": slotShape("rec-1") }, ["rec-1"], null),
				{ text: "edited" },
			);
			expect(
				readTextEditDraft(reconcileSelection(state, objectPartKind)),
			).toBeNull();
		});

		it("is discarded on a slot type whose live pick is of another kind", () => {
			const state = editing(
				makeState({ "tbl-1": cellShape("tbl-1") }, ["tbl-1"], cellPart),
				{ text: "edited" },
			);
			const after = reconcileSelection(state, objectPartKind);
			// The pick itself is live, so it stays; only the session goes.
			expect(after.selection.part).toBe(cellPart);
			expect(readTextEditDraft(after)).toBeNull();
		});

		it("is discarded along with the slot it was being written to", () => {
			const state = editing(
				makeState({ "rec-1": slotShape("rec-1") }, ["rec-1"], textSlot("gone")),
				{ text: "edited" },
			);
			const after = reconcileSelection(state, objectPartKind);
			expect(after.selection.part).toBeNull();
			expect(readTextEditDraft(after)).toBeNull();
		});

		it("is discarded when a one-body shape's owner is gone", () => {
			const state = editing(makeState({}, ["rect-1"], textSlot("body")), {
				text: "edited",
			});
			expect(
				readTextEditDraft(reconcileSelection(state, objectPartKind)),
			).toBeNull();
		});

		it("is discarded when the object it is on stopped holding text", () => {
			const state = editing(makeState({ "p-1": line("p-1") }, ["p-1"], null), {
				text: "edited",
			});
			expect(
				readTextEditDraft(reconcileSelection(state, objectPartKind)),
			).toBeNull();
		});

		it("is discarded when the selection grew past one object", () => {
			const state = editing(
				makeState(
					{ "rec-1": slotShape("rec-1"), "c-1": connector("c-1") },
					["rec-1", "c-1"],
					null,
				),
				{ text: "edited" },
			);
			expect(
				readTextEditDraft(reconcileSelection(state, objectPartKind)),
			).toBeNull();
		});

		it("keeps a connector label's pick while its session is open", () => {
			const state = editing(
				makeState(
					{ "c-1": connector("c-1", { text: "Yes" }) },
					["c-1"],
					connectorLabelPartSelection(),
				),
				{ text: "Yes, and more" },
			);
			expect(reconcileSelection(state, objectPartKind)).toBe(state);
		});

		it("keeps the pick of the slot being typed into while `has` refuses it, as long as the owner holds the slot (a label being created)", () => {
			for (const unlabeled of [
				connector("c-1"),
				connector("c-1", { text: "", fill: "#fff" }),
			]) {
				const state = editing(
					makeState(
						{ "c-1": unlabeled },
						["c-1"],
						connectorLabelPartSelection(),
					),
					{ text: "" },
				);
				expect(reconcileSelection(state, objectPartKind)).toBe(state);
			}
		});

		it("drops an empty label's pick, and the session with it, once no session holds it", () => {
			const state = makeState(
				{ "c-1": connector("c-1") },
				["c-1"],
				connectorLabelPartSelection(),
			);
			expect(
				reconcileSelection(state, objectPartKind).selection.part,
			).toBeNull();
		});

		it("does not hold alive a range across slots, or a slot the owner does not hold", () => {
			for (const part of [
				{
					...connectorLabelPartSelection(),
					ranges: [{ anchorId: "label", focusId: "other" }],
				},
				textSlot("body"),
			]) {
				const state = editing(
					makeState({ "c-1": connector("c-1") }, ["c-1"], part),
					{ text: "" },
				);
				const after = reconcileSelection(state, objectPartKind);
				expect(after.selection.part).toBeNull();
				expect(readTextEditDraft(after)).toBeNull();
			}
		});

		it("discards a connector label session once its connector is gone", () => {
			const state = editing(
				makeState({}, ["c-1"], connectorLabelPartSelection()),
				{ text: "Yes" },
			);
			expect(
				readTextEditDraft(reconcileSelection(state, objectPartKind)),
			).toBeNull();
		});

		it("discards a connector label session whose pick was replaced by a vertex's, as any slot session goes with its pick", () => {
			const state = editing(
				makeState({ "c-1": connector("c-1") }, ["c-1"], vertexPartSelection(7)),
				{ text: "Yes" },
			);
			const after = reconcileSelection(state, objectPartKind);
			expect(after.selection.part).toBeNull();
			expect(readTextEditDraft(after)).toBeNull();
		});
	});

	describe("linkFieldFocusRequest", () => {
		const requestedFor = (
			state: CanvasControllerState,
			selectedIds: string[],
			part: ObjectPartSelection | null,
		): CanvasControllerState => ({
			...state,
			linkFieldFocusRequest: selectionOf(selectedIds, part),
		});

		it("stands (same reference) while the selection names the same thing in other references", () => {
			const state = requestedFor(
				makeState({ s: slotShape("s") }, ["s"], textSlot("name")),
				["s"],
				textSlot("name"),
			);
			expect(reconcileSelection(state, objectPartKind)).toBe(state);
		});

		it.each<[string, string[], ObjectPartSelection | null]>([
			["another object is selected", ["b"], null],
			["the selection grew", ["s", "b"], null],
			["another part of the object is picked", ["s"], textSlot("rows")],
			["nothing is selected", [], null],
		])("is lowered once %s", (_case, selectedIds, part) => {
			const state = requestedFor(
				makeState(
					{ s: slotShape("s"), b: singleBodyShape("b") },
					selectedIds,
					part,
				),
				["s"],
				textSlot("name"),
			);
			const after = reconcileSelection(state, objectPartKind);
			expect(after.linkFieldFocusRequest).toBeNull();
			expect(after.selection).toBe(state.selection);
		});

		it("is compared with the selection as reconciled, a dead part taking the request with it", () => {
			const state = requestedFor(
				makeState({ s: slotShape("s") }, ["s"], textSlot("ghost")),
				["s"],
				textSlot("ghost"),
			);
			const after = reconcileSelection(state, objectPartKind);
			expect(after.selection.part).toBeNull();
			expect(after.linkFieldFocusRequest).toBeNull();
		});
	});

	describe("selectionPolyRotation", () => {
		const polygon = (id: string, offset = 0): ObjectState =>
			({
				id,
				type: "polygon",
				features: PolygonFeatures,
				points: [
					{ x: offset, y: 0 },
					{ x: offset + 100, y: 0 },
					{ x: offset + 50, y: 50 },
				],
			}) as unknown as ObjectState;

		const turned = (
			state: CanvasControllerState,
			objectId = "poly-1",
		): CanvasControllerState => ({
			...state,
			selectionPolyRotation: { objectId, rotation: 30 },
		});

		it.each([
			["polygon", polygon("poly-1")],
			[
				"polyline",
				{
					...polygon("poly-1"),
					type: "polyline",
					features: PolylineFeatures,
				} as ObjectState,
			],
		])(
			"keeps the angle (same reference) while the %s is the sole selection",
			(_type, object) => {
				const state = turned(makeState({ "poly-1": object }, ["poly-1"], null));
				expect(reconcileSelection(state, objectPartKind)).toBe(state);
			},
		);

		it("keeps the angle over vertices that moved since it was written", () => {
			const state = turned(
				makeState({ "poly-1": polygon("poly-1", 40) }, ["poly-1"], null),
			);
			expect(
				reconcileSelection(state, objectPartKind).selectionPolyRotation,
			).toEqual({ objectId: "poly-1", rotation: 30 });
		});

		it.each([
			["another object is selected", ["poly-2"]],
			["the selection grew past it", ["poly-1", "poly-2"]],
			["nothing is selected", []],
		])("drops the angle once %s", (_case, selectedIds) => {
			const state = turned(
				makeState(
					{ "poly-1": polygon("poly-1"), "poly-2": polygon("poly-2") },
					selectedIds,
					null,
				),
			);
			expect(
				reconcileSelection(state, objectPartKind).selectionPolyRotation,
			).toBeNull();
		});

		it("drops the angle once its object is gone", () => {
			const state = turned(makeState({}, ["poly-1"], null));
			expect(
				reconcileSelection(state, objectPartKind).selectionPolyRotation,
			).toBeNull();
		});

		it("drops the angle once its object is no polygon or polyline", () => {
			const state = turned(
				makeState({ "poly-1": connector("poly-1") }, ["poly-1"], null),
			);
			expect(
				reconcileSelection(state, objectPartKind).selectionPolyRotation,
			).toBeNull();
		});

		it("drops the angle along with a dead part selection", () => {
			const state = turned(
				makeState(
					{ "poly-1": polygon("poly-1"), "poly-2": polygon("poly-2") },
					["poly-2"],
					textSlot("rows"),
				),
			);
			const after = reconcileSelection(state, objectPartKind);
			expect(after.selection.part).toBeNull();
			expect(after.selectionPolyRotation).toBeNull();
		});
	});
});
