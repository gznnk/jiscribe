import { describe, expect, it } from "vitest";

import { TEXT_SLOT_PART_KIND } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import {
	createTestPathDrawMode,
	createTestPathPreview,
} from "../../../__tests__/support/createTestPathDraw";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../selection/__tests__/support/vertexPartSelection";
import { EscapeSelectionCommand } from "../EscapeSelectionCommand";

const registries = createTestRegistries();

const baseState = (
	overrides: Partial<CanvasControllerState>,
): CanvasControllerState =>
	({
		objects: {},
		selection: selectionOf([]),
		multiSelectGroup: null,
		mode: { kind: "normal" },
		drag: null,
		objectMenuOpenId: null,
		stencilLibraryOpenCategory: null,
		isOtherShapesPopoverOpen: false,
		...overrides,
	}) as unknown as CanvasControllerState;

/** A record whose slot selection is live: sole selection, slot still present. */
const slotSelectedState = (): CanvasControllerState =>
	baseState({
		objects: {
			"rec-1": {
				id: "rec-1",
				type: "record",
				features: { text: "slots" },
				text: { name: { text: "User" }, rows: { text: [] } },
			},
		} as never,
		selection: selectionOf(["rec-1"], {
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "rows", focusId: "rows" }],
		}),
	});

describe("EscapeSelectionCommand", () => {
	it("clears all selection and editing state when nothing is part-selected", () => {
		const state = baseState({
			selection: selectionOf(["a", "b"]),
			multiSelectGroup: { id: "ms" } as never,
			mode: { kind: "draw", preset: { objectType: "rect" } } as never,
			objectMenuOpenId: "a",
		});
		const next = EscapeSelectionCommand.execute(state, registries);
		expect(next.selection.objectIds).toEqual([]);
		expect(next.selection.part).toBeNull();
		expect(next.multiSelectGroup).toBeNull();
		expect(next.mode.kind).toBe("normal");
		expect(next.objectMenuOpenId).toBeNull();
	});

	it("drops the rubber band along with the path of the tool it disarms", () => {
		const state = baseState({
			mode: createTestPathDrawMode(),
			pathPreview: createTestPathPreview(),
		});
		const next = EscapeSelectionCommand.execute(state, registries);
		expect(next.mode.kind).toBe("normal");
		expect(next.pathPreview).toBeNull();
	});

	it("leaves an open text edit's mode for reconcileSelection to settle", () => {
		const mode = {
			kind: "textEdit",
			draft: { text: "a" },
		} as const;
		const state = baseState({ selection: selectionOf(["a"]), mode });
		expect(EscapeSelectionCommand.execute(state, registries).mode).toBe(mode);
	});

	it("steps back from a picked connector label to the connector on the first press", () => {
		const state = baseState({
			objects: {
				c1: {
					id: "c1",
					type: "connector",
					points: [],
					...connectorLabelToState({ text: "Yes" }),
				},
			} as never,
			selection: selectionOf(["c1"], connectorLabelPartSelection()),
		});
		const next = EscapeSelectionCommand.execute(state, registries);
		expect(next.selection).toEqual(selectionOf(["c1"]));
	});

	it("drops only a picked vertex on the first press, keeping the object selected", () => {
		const state = baseState({
			objects: {
				p1: { id: "p1", type: "polyline", points: [] },
			} as never,
			selection: selectionOf(["p1"], vertexPartSelection(0)),
		});
		const next = EscapeSelectionCommand.execute(state, registries);
		expect(next.selection.part).toBeNull();
		expect(next.selection.objectIds).toEqual(["p1"]);
	});

	describe("staged deselection of a text slot", () => {
		it("drops only the slot on the first press, keeping the object selected", () => {
			const next = EscapeSelectionCommand.execute(
				slotSelectedState(),
				registries,
			);
			expect(next.selection.part).toBeNull();
			expect(next.selection.objectIds).toEqual(["rec-1"]);
		});

		it("clears the object selection on the next press", () => {
			const afterFirst = EscapeSelectionCommand.execute(
				slotSelectedState(),
				registries,
			);
			const next = EscapeSelectionCommand.execute(afterFirst, registries);
			expect(next.selection.objectIds).toEqual([]);
		});

		it("closes an open ObjectMenu submenu on the step out of the slot", () => {
			const state = { ...slotSelectedState(), objectMenuOpenId: "alignment" };
			const next = EscapeSelectionCommand.execute(state, registries);
			expect(next.objectMenuOpenId).toBeNull();
		});
	});

	it("closes the Other shapes popover", () => {
		const state = baseState({ isOtherShapesPopoverOpen: true });
		expect(
			EscapeSelectionCommand.execute(state, registries)
				.isOtherShapesPopoverOpen,
		).toBe(false);
	});

	it("closes an open StencilLibrary category flyout", () => {
		const state = baseState({ stencilLibraryOpenCategory: "flowchart" });
		expect(
			EscapeSelectionCommand.execute(state, registries)
				.stencilLibraryOpenCategory,
		).toBeNull();
	});

	describe("canExecute", () => {
		it("is executable when there is an object selection", () => {
			expect(
				EscapeSelectionCommand.canExecute(
					baseState({ selection: selectionOf(["a"]) }),
					registries,
				),
			).toBe(true);
		});

		it("is executable when a text slot is selected", () => {
			expect(
				EscapeSelectionCommand.canExecute(slotSelectedState(), registries),
			).toBe(true);
		});

		it("is not executable when nothing is selected", () => {
			expect(EscapeSelectionCommand.canExecute(baseState({}), registries)).toBe(
				false,
			);
		});

		it("leaves Escape to finishPathDraw while a path is open, selection or not", () => {
			for (const selection of [selectionOf([]), selectionOf(["a"])]) {
				expect(
					EscapeSelectionCommand.canExecute(
						baseState({ mode: createTestPathDrawMode(), selection }),
						registries,
					),
				).toBe(false);
			}
		});
	});
});
