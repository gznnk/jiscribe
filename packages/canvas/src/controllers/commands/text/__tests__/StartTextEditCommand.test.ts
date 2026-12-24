import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { TEXT_SLOT_PART_KIND } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import {
	connectorToDoc,
	connectorLabelToState,
} from "../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import { createTestPathDrawMode } from "../../../__tests__/support/createTestPathDraw";
import { deepFreezeState } from "../../../__tests__/support/deepFreezeState";
import { createTextSlotPartKindDefinition } from "../../../parts/kinds/textSlotPartKind";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../selection/__tests__/support/textSlotPartSelection";
import { vertexPartSelection } from "../../../selection/__tests__/support/vertexPartSelection";
import type { ObjectPartSelection } from "../../../selection/CanvasSelection";
import { commitTextEditIfNeeded } from "../../../textEdit/commitTextEditIfNeeded";
import type { Stencil } from "../../../ui/objects/Stencil";
import { readTextEditDraft } from "../../../utils/uiState/readTextEditDraft";
import { StartTextEditCommand } from "../StartTextEditCommand";

const registries = createTestRegistries();
// "record" below stands in for a plugin type, so the built-in bundle does not
// carry it: register the textSlot kind applyObjectDefinition would give it.
registries.objectPartKind.register("record", [
	createTextSlotPartKindDefinition(),
]);

const rect = {
	id: "rect-1",
	type: "rect",
	x: 0,
	y: 0,
	width: 100,
	height: 100,
};

const svg = {
	id: "svg-1",
	type: "svg",
	x: 0,
	y: 0,
	width: 100,
	height: 100,
	svgText: "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
};

/** Connector whose document keeps the placement of a label that no longer has text. */
const connectorWithEmptiedLabel = {
	id: "connector-1",
	type: "connector",
	points: [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
	],
	label: { text: "", position: 0.9, offset: 12, fontColor: "#f00" },
};

const doc = {
	version: 1,
	root: [rect, svg, connectorWithEmptiedLabel],
} as unknown as CanvasDoc;

const stateWithSelection = (selectedId: string) =>
	deepFreezeState({
		...createInitialControllerState(doc, registries),
		selection: selectionOf([selectedId]),
	});

const stateWithConnectorSelected = (connectorId: string) =>
	deepFreezeState({
		...createInitialControllerState(doc, registries),
		selection: selectionOf([connectorId]),
	});

describe("StartTextEditCommand", () => {
	it("a rect that supports text can start editing on its one body", () => {
		const state = stateWithSelection("rect-1");
		expect(StartTextEditCommand.canExecute?.(state, registries)).toBe(true);
		const after = StartTextEditCommand.execute(state, registries);
		expect(readTextEditDraft(after)).not.toBeNull();
		// The one body is the slot being edited, picked like any other.
		expect(after.selection).toEqual({
			objectIds: ["rect-1"],
			part: textSlotPartSelection("body"),
		});
	});

	/** Otherwise the popover's Escape would be taken from the editor. */
	it.each(["rect-1", "connector-1"])(
		"closes the Other shapes popover and the category flyout when %s starts editing",
		(selectedId) => {
			const state = deepFreezeState({
				...stateWithSelection(selectedId),
				isOtherShapesPopoverOpen: true,
				stencilLibraryOpenCategory: "flowchart",
			});
			const after = StartTextEditCommand.execute(state, registries);
			expect(readTextEditDraft(after)).not.toBeNull();
			expect(after.isOtherShapesPopoverOpen).toBe(false);
			expect(after.stencilLibraryOpenCategory).toBeNull();
		},
	);

	it("leaves Enter to finishPathDraw while a path is open, over a selection that could edit", () => {
		const state = deepFreezeState({
			...stateWithSelection("rect-1"),
			mode: createTestPathDrawMode(),
		});
		expect(StartTextEditCommand.canExecute(state, registries)).toBe(false);
	});

	it("replaces an armed tool with no path open", () => {
		const state = deepFreezeState({
			...stateWithSelection("rect-1"),
			mode: {
				kind: "draw",
				preset: { id: "polyline", objectType: "polyline" } as Stencil,
			},
		});
		expect(StartTextEditCommand.canExecute(state, registries)).toBe(true);
		const after = StartTextEditCommand.execute(state, registries);
		expect(after.mode.kind).toBe("textEdit");
		expect(after.pathPreview).toBeNull();
	});

	it("keeps the selection reference when the rect's body is already picked", () => {
		const state = deepFreezeState({
			...createInitialControllerState(doc, registries),
			selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
		});
		const after = StartTextEditCommand.execute(state, registries);
		expect(readTextEditDraft(after)).not.toBeNull();
		expect(after.selection).toBe(state.selection);
	});

	it("creating a connector label from Enter takes the default placement, the document's stale one dropped on load", () => {
		const state = stateWithConnectorSelected("connector-1");
		expect(StartTextEditCommand.canExecute?.(state, registries)).toBe(true);
		// An empty label holds no placement (ConnectorState).
		expect(
			(state.objects["connector-1"] as ConnectorState).text.label,
		).toStrictEqual({ text: "", fontColor: "#f00" });

		const after = StartTextEditCommand.execute(state, registries);
		const draft = readTextEditDraft(after);
		// Nothing rides alongside the text: the label reads the default placement.
		expect(draft).toStrictEqual({ text: "" });
		// The connector owns the session, its label picked below it before the
		// document holds one.
		expect(after.selection).toEqual({
			objectIds: ["connector-1"],
			part: connectorLabelPartSelection(),
		});

		// The revived label sits at the midpoint (both keys absent) rather than
		// the stale 0.9 / 12.
		const committed = commitTextEditIfNeeded(
			{
				...after,
				mode: { kind: "textEdit", draft: { ...draft, text: "Hi" } },
			} as typeof state,
			registries,
		);
		expect(
			connectorToDoc(committed.objects["connector-1"] as ConnectorState).label,
		).toEqual({ text: "Hi", fontColor: "#f00" });
	});

	it("re-editing a connector label carries no placement, so its own position stays", () => {
		const base = stateWithConnectorSelected("connector-1");
		const state = deepFreezeState({
			...base,
			objects: {
				...base.objects,
				"connector-1": {
					...base.objects["connector-1"],
					...connectorLabelToState({
						text: "Yes",
						position: 0.9,
						offset: 12,
					}),
				},
			},
		} as typeof base);

		expect(
			readTextEditDraft(StartTextEditCommand.execute(state, registries)),
		).not.toHaveProperty("slotFieldsAlongsideText");
	});

	it("re-editing a connector label picks the label in place of a waypoint picked before", () => {
		const base = stateWithConnectorSelected("connector-1");
		const state = deepFreezeState({
			...base,
			objects: {
				...base.objects,
				"connector-1": {
					...base.objects["connector-1"],
					...connectorLabelToState({ text: "Yes" }),
				},
			},
			selection: selectionOf(["connector-1"], vertexPartSelection(0)),
		} as typeof base);

		expect(StartTextEditCommand.execute(state, registries).selection).toEqual(
			selectionOf(["connector-1"], connectorLabelPartSelection()),
		);
	});

	describe("a shape with slots", () => {
		/** A record standing in: no built-in type declares `features.text = "slots"`. */
		const stateWithSlotSelection = (part: ObjectPartSelection | null) =>
			deepFreezeState({
				...createInitialControllerState(doc, registries),
				objects: {
					"rec-1": {
						id: "rec-1",
						type: "record",
						features: { text: "slots" },
						text: { name: { text: "User" }, rows: { text: ["id: string"] } },
					},
				} as never,
				selection: selectionOf(["rec-1"], part),
			});

		it("edits the selected slot", () => {
			const state = stateWithSlotSelection({
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			});
			const after = StartTextEditCommand.execute(state, registries);
			expect(readTextEditDraft(after)).toMatchObject({
				text: "id: string",
			});
			// Already that slot, so the selection is handed over unchanged.
			expect(after.selection).toBe(state.selection);
		});

		it("edits the first slot when no slot is selected, and selects it", () => {
			const state = stateWithSlotSelection(null);
			const after = StartTextEditCommand.execute(state, registries);
			expect(readTextEditDraft(after)).toMatchObject({
				text: "User",
			});
			expect(after.selection).toEqual({
				objectIds: ["rec-1"],
				part: textSlotPartSelection("name"),
			});
		});

		it("closes an open ObjectMenu submenu, which the edit session re-lays out", () => {
			const state = deepFreezeState({
				...stateWithSlotSelection({
					kind: TEXT_SLOT_PART_KIND,
					ranges: [{ anchorId: "rows", focusId: "rows" }],
				}),
				objectMenuOpenId: "alignment",
			});
			expect(
				StartTextEditCommand.execute(state, registries).objectMenuOpenId,
			).toBeNull();
		});
	});

	it("an svg that does not support text does not start editing", () => {
		const state = stateWithSelection("svg-1");
		expect(StartTextEditCommand.canExecute?.(state, registries)).toBe(false);
		// returns the state unchanged when editing is not entered
		expect(StartTextEditCommand.execute(state, registries)).toBe(state);
	});
});
