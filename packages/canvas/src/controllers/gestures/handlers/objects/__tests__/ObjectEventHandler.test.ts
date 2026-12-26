import type { CanvasDoc } from "@jiscribe/doc";
import { RectFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { TEXT_SLOT_PART_KIND } from "../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import { textSlotPart } from "../../../../../rendering/objects/utils/partAddress";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { registerTextSlotParts } from "../../../../parts/kinds/__tests__/support/textSlotPartRegistry";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import {
	createCanvasRegistries,
	createTestRegistries,
} from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../../selection/__tests__/support/textSlotPartSelection";
import type { ObjectPartSelection } from "../../../../selection/CanvasSelection";
import { readTextEditDraft } from "../../../../utils/uiState/readTextEditDraft";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import type { Mods } from "../../../registry/ObjectBehaviorTypes";
import { ObjectEventHandler } from "../ObjectEventHandler";

const registries = createTestRegistries();
// "record" below stands in for a plugin type, so the built-in bundle does not
// carry it: register the textSlot kind applyObjectDefinition would give it.
registerTextSlotParts(registries.objectPartKind, "record");

const SIZE = 10;

const makeRect = (id: string, cx: number, cy: number): ObjectState =>
	({
		id,
		type: "rect",
		features: RectFeatures,
		cx,
		cy,
		width: SIZE,
		height: SIZE,
	}) as unknown as ObjectState;

/** Build keyPoints from the rect's four corners plus midpoints (calcKeyPointsBoundingBox only reads the four corners). */
const makeKeyPoints = (cx: number, cy: number) => {
	const half = SIZE / 2;
	const left = cx - half;
	const right = cx + half;
	const top = cy - half;
	const bottom = cy + half;
	return {
		topLeft: { x: left, y: top },
		topCenter: { x: cx, y: top },
		topRight: { x: right, y: top },
		rightCenter: { x: right, y: cy },
		bottomRight: { x: right, y: bottom },
		bottomCenter: { x: cx, y: bottom },
		bottomLeft: { x: left, y: bottom },
		leftCenter: { x: left, y: cy },
	};
};

/**
 * Build the state during a drag. Disable snap correction by leaving snapCandidates empty,
 * so that only the Shift axis-lock logic is exercised. keyPoints are used to compute the
 * line position (center coordinates) of the axis-lock feedback.
 */
const makeDragState = (cx = 0, cy = 0): CanvasControllerState => {
	const rect = makeRect("rect-1", cx, cy);
	return {
		registries,
		objects: { "rect-1": rect },
		rootIds: ["rect-1"],
		selection: selectionOf(["rect-1"]),
		multiSelectGroup: null,
		mode: { kind: "normal" },
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
		drag: {
			kind: "move",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				objects: { "rect-1": rect },
				keyPoints: { "rect-1": makeKeyPoints(cx, cy) },
				snapCandidates: { x: [], y: [] },
				selection: selectionOf(["rect-1"]),
				selectedIdsWithDescendants: new Set(["rect-1"]),
				multiSelectGroup: null,
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
			},
		},
	} as unknown as CanvasControllerState;
};

const makeDragEvent = (
	delta: { x: number; y: number },
	shift: boolean,
): CanvasEvent =>
	({
		type: "drag",
		targetKind: "object",
		targetId: "rect-1",
		button: 0,
		delta,
		mods: { shift, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const movedRect = (state: CanvasControllerState) =>
	state.objects["rect-1"] as unknown as { cx: number; cy: number };

const makeTextRect = (id: string, text: string): ObjectState =>
	({
		id,
		type: "rect",
		features: RectFeatures,
		cx: 0,
		cy: 0,
		width: SIZE,
		height: SIZE,
		text: { body: { text } },
	}) as unknown as ObjectState;

const bodyTextOf = (state: CanvasControllerState, id: string): string =>
	(state.objects[id] as unknown as { text: { body: { text: string } } }).text
		.body.text;

/** State while editing `editingId`'s text, with a pending (uncommitted) `pendingText`. */
const makeEditState = (
	editingId: string,
	objectText: string,
	pendingText: string,
): CanvasControllerState =>
	({
		registries,
		objects: {
			[editingId]: makeTextRect(editingId, objectText),
			"rect-2": makeTextRect("rect-2", "other"),
		},
		rootIds: [editingId, "rect-2"],
		selection: selectionOf([editingId], textSlotPartSelection("body")),
		multiSelectGroup: null,
		mode: { kind: "textEdit", draft: { text: pendingText } },
		commitVersion: 5,
		drag: null,
		contextMenuPosition: { x: 1, y: 1 },
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
	}) as unknown as CanvasControllerState;

const makeTapEvent = (
	type: "pressed" | "click" | "doubleClick",
	targetId: string,
	pointerType?: string,
): CanvasEvent =>
	({
		type,
		targetKind: "object",
		targetId,
		button: 0,
		pointerType,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

describe("ObjectEventHandler - text edit commit", () => {
	it("a pressed on the object being edited commits the pending edit (the editing overlay covers the shape, so a gesture-visible tap is outside it)", () => {
		const next = ObjectEventHandler.handle(
			makeEditState("rect-1", "old", "new"),
			makeTapEvent("pressed", "rect-1"),
			registries,
		);
		expect(bodyTextOf(next, "rect-1")).toBe("new");
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.commitVersion).toBe(6);
	});

	it("a double click after the pressed commit re-opens editing prefilled with the committed text (exactly one commit)", () => {
		const afterPressed = ObjectEventHandler.handle(
			makeEditState("rect-1", "old", "new"),
			makeTapEvent("pressed", "rect-1"),
			registries,
		);
		const afterDouble = ObjectEventHandler.handle(
			afterPressed,
			makeTapEvent("doubleClick", "rect-1"),
			registries,
		);
		// The pending text was committed by the pressed and prefilled again — not lost.
		expect(readTextEditDraft(afterDouble)).toEqual({
			text: "new",
		});
		// The rect's one body is the slot being edited, picked like any other.
		expect(afterDouble.selection).toEqual({
			objectIds: ["rect-1"],
			part: textSlotPartSelection("body"),
		});
		expect(afterDouble.commitVersion).toBe(6);
	});

	it("a pressed on a different object commits the pending edit", () => {
		const next = ObjectEventHandler.handle(
			makeEditState("rect-1", "old", "new"),
			makeTapEvent("pressed", "rect-2"),
			registries,
		);
		// The edit is committed to rect-1 and the session is cleared.
		expect(bodyTextOf(next, "rect-1")).toBe("new");
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.commitVersion).toBe(6);
	});

	it("a touch pressed defers the commit (the press may still become a pinch), while still closing the context menu", () => {
		const state = makeEditState("rect-1", "old", "new");
		const next = ObjectEventHandler.handle(
			state,
			makeTapEvent("pressed", "rect-2", "touch"),
			registries,
		);
		expect(readTextEditDraft(next)).toBe(readTextEditDraft(state));
		expect(bodyTextOf(next, "rect-1")).toBe("old");
		expect(next.commitVersion).toBe(5);
		// The context-menu close on pressed is deliberately not deferred.
		expect(next.contextMenuPosition).toBeNull();
	});

	it("the touch tap that resolves (click) commits the deferred edit", () => {
		const afterPressed = ObjectEventHandler.handle(
			makeEditState("rect-1", "old", "new"),
			makeTapEvent("pressed", "rect-2", "touch"),
			registries,
		);
		const next = ObjectEventHandler.handle(
			afterPressed,
			makeTapEvent("click", "rect-2", "touch"),
			registries,
		);
		expect(bodyTextOf(next, "rect-1")).toBe("new");
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.commitVersion).toBe(6);
	});

	it("the touch drag that resolves the press commits into its snapshot, so its frames keep the text", () => {
		const editing = makeEditState("rect-1", "old", "new");
		// As handleGesture opens it: frozen over the uncommitted objects
		const opened = {
			...editing,
			drag: {
				kind: "inert",
				snapFeedback: null,
				axisLockFeedback: null,
				edgeScrollEnabled: false,
				startSnapshot: {
					objects: editing.objects,
					keyPoints: { "rect-1": makeKeyPoints(0, 0) },
					snapCandidates: { x: [], y: [] },
					selectedIds: ["rect-1"],
					selectedIdsWithDescendants: new Set(["rect-1"]),
					multiSelectGroup: null,
					viewport: editing.viewport,
				},
			},
		} as unknown as CanvasControllerState;
		const touchDrag = (type: "dragStart" | "drag", dx: number): CanvasEvent =>
			({
				...makeDragEvent({ x: dx, y: 0 }, false),
				type,
				pointerType: "touch",
			}) as CanvasEvent;

		const started = ObjectEventHandler.handle(
			opened,
			touchDrag("dragStart", 10),
			registries,
		);
		expect(readTextEditDraft(started)).toBeNull();
		expect(started.drag?.kind).toBe("move");

		const dragged = ObjectEventHandler.handle(
			started,
			touchDrag("drag", 30),
			registries,
		);
		expect(bodyTextOf(dragged, "rect-1")).toBe("new");
		expect(movedRect(dragged).cx).toBe(30);
	});
});

/** A record-like shape: multiple text slots, declared via features.text = "slots". */
const makeSlotRecord = (id: string): ObjectState =>
	({
		id,
		type: "record",
		features: { text: "slots" },
		cx: 0,
		cy: 0,
		width: SIZE,
		height: SIZE,
		text: { name: { text: "User" }, rows: { text: ["id: string"] } },
	}) as unknown as ObjectState;

/** State holding one record and one plain rect, with `selection.objectIds` / `selection.part` given. */
const makeSlotState = (
	selectedIds: string[],
	part: ObjectPartSelection | null,
): CanvasControllerState =>
	({
		registries,
		objects: {
			"rec-1": makeSlotRecord("rec-1"),
			"rect-2": makeRect("rect-2", 0, 0),
		},
		rootIds: ["rec-1", "rect-2"],
		selection: selectionOf(selectedIds, part),
		multiSelectGroup: null,
		mode: { kind: "normal" },
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
	}) as unknown as CanvasControllerState;

const makeSlotClickEvent = (
	targetId: string,
	targetPart?: string,
	mods?: Partial<Mods>,
): CanvasEvent =>
	({
		type: "click",
		targetKind: "object",
		targetId,
		targetPart,
		button: 0,
		mods: { shift: false, alt: false, ctrl: false, meta: false, ...mods },
	}) as unknown as CanvasEvent;

describe("ObjectEventHandler - text slot selection", () => {
	it("selects the clicked slot when the record is already the whole selection", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], null),
			makeSlotClickEvent("rec-1", textSlotPart("rows")),
			registries,
		);
		expect(next.selection.part).toEqual({
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "rows", focusId: "rows" }],
		});
		expect(next.selection.objectIds).toEqual(["rec-1"]);
	});

	it("switches to the other slot on a click in it", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			}),
			makeSlotClickEvent("rec-1", textSlotPart("name")),
			registries,
		);
		expect(next.selection.part).toEqual({
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "name", focusId: "name" }],
		});
	});

	it("keeps the state identical when the same slot is clicked again", () => {
		const state = makeSlotState(["rec-1"], {
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "rows", focusId: "rows" }],
		});
		expect(
			ObjectEventHandler.handle(
				state,
				makeSlotClickEvent("rec-1", textSlotPart("rows")),
				registries,
			),
		).toBe(state);
	});

	it("clears the slot on a click that names no slot (back to the object level)", () => {
		const selected = makeSlotState(["rec-1"], {
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "rows", focusId: "rows" }],
		});
		expect(
			ObjectEventHandler.handle(
				selected,
				makeSlotClickEvent("rec-1"),
				registries,
			).selection.part,
		).toBeNull();
		expect(
			ObjectEventHandler.handle(
				selected,
				makeSlotClickEvent("rec-1", textSlotPart("unknown-part")),
				registries,
			).selection.part,
		).toBeNull();
	});

	it("selects only the object on the first click, leaving no slot selected", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState([], null),
			makeSlotClickEvent("rec-1", textSlotPart("rows")),
			registries,
		);
		expect(next.selection.objectIds).toEqual(["rec-1"]);
		expect(next.selection.part).toBeNull();
	});

	it("clears the slot when the selection moves to another object", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			}),
			makeSlotClickEvent("rect-2"),
			registries,
		);
		expect(next.selection.objectIds).toEqual(["rect-2"]);
		expect(next.selection.part).toBeNull();
	});

	it("edits the selection on a Shift click while no slot is selected", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], null),
			makeSlotClickEvent("rec-1", textSlotPart("name"), { shift: true }),
			registries,
		);
		// Shift toggles the record out of the selection; there is no range to grow.
		expect(next.selection.objectIds).toEqual([]);
		expect(next.selection.part).toBeNull();
	});

	it("extends the slot selection on a Shift click instead of editing the selection", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "name" }],
			}),
			makeSlotClickEvent("rec-1", textSlotPart("rows"), { shift: true }),
			registries,
		);
		expect(next.selection.objectIds).toEqual(["rec-1"]);
		expect(next.selection.part).toEqual({
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "name", focusId: "rows" }],
		});
	});

	it("extends backwards as readily as forwards, the anchor staying where it is", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			}),
			makeSlotClickEvent("rec-1", textSlotPart("name"), { shift: true }),
			registries,
		);
		expect(next.selection.part).toEqual({
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "rows", focusId: "name" }],
		});
	});

	it("keeps the anchor still while the other end of the range moves", () => {
		const widened = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "name" }],
			}),
			makeSlotClickEvent("rec-1", textSlotPart("rows"), { shift: true }),
			registries,
		);
		const narrowed = ObjectEventHandler.handle(
			widened,
			makeSlotClickEvent("rec-1", textSlotPart("name"), { shift: true }),
			registries,
		);
		expect(narrowed.selection.part).toEqual({
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "name", focusId: "name" }],
		});
	});

	it("keeps the state identical on a Shift click on the focus itself", () => {
		const state = makeSlotState(["rec-1"], {
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "name", focusId: "rows" }],
		});
		expect(
			ObjectEventHandler.handle(
				state,
				makeSlotClickEvent("rec-1", textSlotPart("rows"), { shift: true }),
				registries,
			),
		).toBe(state);
	});

	it("does not commit a Shift extension, which changes no document", () => {
		const state = {
			...makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "name" }],
			}),
			commitVersion: 3,
		} as CanvasControllerState;
		const next = ObjectEventHandler.handle(
			state,
			makeSlotClickEvent("rec-1", textSlotPart("rows"), { shift: true }),
			registries,
		);
		expect(next.commitVersion).toBe(3);
		expect(next.objects).toBe(state.objects);
	});

	it.each([
		["Ctrl", { ctrl: true }],
		["Meta", { meta: true }],
		["Ctrl + Shift", { ctrl: true, shift: true }],
	] as const)(
		"adds the slot to the pick instead of extending on a %s click",
		(_label, mods) => {
			const next = ObjectEventHandler.handle(
				makeSlotState(["rec-1"], {
					kind: TEXT_SLOT_PART_KIND,
					ranges: [{ anchorId: "name", focusId: "name" }],
				}),
				makeSlotClickEvent("rec-1", textSlotPart("rows"), mods),
				registries,
			);
			expect(next.selection.objectIds).toEqual(["rec-1"]);
			expect(next.selection.part).toEqual({
				kind: TEXT_SLOT_PART_KIND,
				ranges: [
					{ anchorId: "name", focusId: "name" },
					{ anchorId: "rows", focusId: "rows" },
				],
			});
		},
	);

	it("takes the last picked slot out on a Ctrl click, leaving the record selected", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "name" }],
			}),
			makeSlotClickEvent("rec-1", textSlotPart("name"), { ctrl: true }),
			registries,
		);
		expect(next.selection.objectIds).toEqual(["rec-1"]);
		expect(next.selection.part).toBeNull();
	});

	it("toggles the record out on a Ctrl click over a slot while no slot is picked", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], null),
			makeSlotClickEvent("rec-1", textSlotPart("rows"), { ctrl: true }),
			registries,
		);
		expect(next.selection.objectIds).toEqual([]);
		expect(next.selection.part).toBeNull();
	});

	it("leaves a Shift click naming no live slot to the object-level path", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "name" }],
			}),
			makeSlotClickEvent("rec-1", textSlotPart("unknown-part"), {
				shift: true,
			}),
			registries,
		);
		expect(next.selection.objectIds).toEqual([]);
		expect(next.selection.part).toBeNull();
	});

	it("resets a range to the one slot a plain click lands in", () => {
		const next = ObjectEventHandler.handle(
			makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "rows" }],
			}),
			makeSlotClickEvent("rec-1", textSlotPart("rows")),
			registries,
		);
		expect(next.selection.part).toEqual({
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "rows", focusId: "rows" }],
		});
	});

	it("closes the text edit before extending, the session not outliving the click", () => {
		const state = {
			...makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "name" }],
			}),
			mode: { kind: "textEdit", draft: { text: "User" } },
			commitVersion: 3,
		} as CanvasControllerState;
		const next = ObjectEventHandler.handle(
			state,
			makeSlotClickEvent("rec-1", textSlotPart("rows"), { shift: true }),
			registries,
		);
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.selection.part).toEqual({
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "name", focusId: "rows" }],
		});
	});

	it("closes an open ObjectMenu submenu when the slot changes or is dropped", () => {
		const withSubmenu = {
			...makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			}),
			objectMenuOpenId: "alignment",
		} as CanvasControllerState;
		expect(
			ObjectEventHandler.handle(
				withSubmenu,
				makeSlotClickEvent("rec-1", textSlotPart("name")),
				registries,
			).objectMenuOpenId,
		).toBeNull();
		expect(
			ObjectEventHandler.handle(
				withSubmenu,
				makeSlotClickEvent("rec-1"),
				registries,
			).objectMenuOpenId,
		).toBeNull();
	});

	it("selects the slot it opens for editing, even from an unselected record", () => {
		// The click before the double click only selects the object
		// (selectPartByClick addresses a part only inside an already-whole
		// selection), so without this the session would open over no slot at all.
		const next = ObjectEventHandler.handle(
			makeSlotState([], null),
			{
				...makeSlotClickEvent("rec-1", textSlotPart("rows")),
				type: "doubleClick",
			} as CanvasEvent,
			registries,
		);
		expect(readTextEditDraft(next)).toEqual({
			text: "id: string",
		});
		expect(next.selection).toEqual({
			objectIds: ["rec-1"],
			part: {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			},
		});
	});

	it("drops the multiSelectGroup when a double click on one member of a multi-selection opens its slot", () => {
		// The click before the double click leaves a multi-selection as it was, so
		// the group wrapping it is still there when the selection collapses here.
		const state = {
			...makeSlotState(["rec-1", "rect-2"], null),
			multiSelectGroup: { id: "multi-select-group" },
		} as unknown as CanvasControllerState;
		const next = ObjectEventHandler.handle(
			state,
			{
				...makeSlotClickEvent("rec-1", textSlotPart("rows")),
				type: "doubleClick",
			} as CanvasEvent,
			registries,
		);
		expect(next.selection).toEqual({
			objectIds: ["rec-1"],
			part: textSlotPartSelection("rows"),
		});
		expect(next.multiSelectGroup).toBeNull();
		expect(readTextEditDraft(next)).toEqual({
			text: "id: string",
		});
	});

	/** Otherwise the popover would take the editor's Escape. */
	it("closes the Other shapes popover when a double click on the picked slot opens the editor", () => {
		const state = {
			...makeSlotState(["rec-1"], textSlotPartSelection("rows")),
			isOtherShapesPopoverOpen: true,
		} as unknown as CanvasControllerState;
		const next = ObjectEventHandler.handle(
			state,
			{
				...makeSlotClickEvent("rec-1", textSlotPart("rows")),
				type: "doubleClick",
			} as CanvasEvent,
			registries,
		);
		expect(readTextEditDraft(next)).not.toBeNull();
		expect(next.isOtherShapesPopoverOpen).toBe(false);
	});

	it("keeps the selection reference when the slot it opens is already picked", () => {
		const state = makeSlotState(["rec-1"], {
			kind: TEXT_SLOT_PART_KIND,
			ranges: [{ anchorId: "rows", focusId: "rows" }],
		});
		const next = ObjectEventHandler.handle(
			state,
			{
				...makeSlotClickEvent("rec-1", textSlotPart("rows")),
				type: "doubleClick",
			} as CanvasEvent,
			registries,
		);
		expect(next.selection).toBe(state.selection);
	});

	it("closes an open ObjectMenu submenu when a double click opens the slot for editing", () => {
		const withSubmenu = {
			...makeSlotState(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "rows", focusId: "rows" }],
			}),
			objectMenuOpenId: "alignment",
		} as CanvasControllerState;
		const next = ObjectEventHandler.handle(
			withSubmenu,
			{
				...makeSlotClickEvent("rec-1", textSlotPart("rows")),
				type: "doubleClick",
			} as CanvasEvent,
			registries,
		);
		expect(readTextEditDraft(next)).not.toBeNull();
		expect(next.objectMenuOpenId).toBeNull();
	});

	it("picks the body of a one-body shape only through an element addressing it", () => {
		const state = {
			...makeSlotState(["rect-3"], null),
			objects: { "rect-3": makeTextRect("rect-3", "hello") },
		} as CanvasControllerState;
		// No shipped one-body shape marks an element so; the kind is registered all
		// the same, so an address that names the body is honored.
		expect(
			ObjectEventHandler.handle(
				state,
				makeSlotClickEvent("rect-3", textSlotPart("body")),
				registries,
			).selection.part,
		).toEqual(textSlotPartSelection("body"));
		expect(
			ObjectEventHandler.handle(state, makeSlotClickEvent("rect-3"), registries)
				.selection.part,
		).toBeNull();
	});
});

describe("ObjectEventHandler - Shift axis-lock drag", () => {
	it("without Shift, both axes move and no axis-lock feedback appears", () => {
		const next = ObjectEventHandler.handle(
			makeDragState(),
			makeDragEvent({ x: 30, y: 12 }, false),
			registries,
		);
		expect(movedRect(next)).toMatchObject({ cx: 30, cy: 12 });
		expect(next.drag?.axisLockFeedback).toBeNull();
	});

	it("Shift + horizontal dominant (|dx| >= |dy|) locks Y and moves only X", () => {
		const next = ObjectEventHandler.handle(
			makeDragState(),
			makeDragEvent({ x: 30, y: 12 }, true),
			registries,
		);
		expect(movedRect(next)).toMatchObject({ cx: 30, cy: 0 });
	});

	it("Shift + vertical dominant (|dy| > |dx|) locks X and moves only Y", () => {
		const next = ObjectEventHandler.handle(
			makeDragState(),
			makeDragEvent({ x: 8, y: 25 }, true),
			registries,
		);
		expect(movedRect(next)).toMatchObject({ cx: 0, cy: 25 });
	});

	it("the locked axis follows when the dominant axis of the accumulated delta swaps", () => {
		// First: horizontal dominant -> X moves, Y locked
		const afterX = ObjectEventHandler.handle(
			makeDragState(),
			makeDragEvent({ x: 20, y: 5 }, true),
			registries,
		);
		expect(movedRect(afterX)).toMatchObject({ cx: 20, cy: 0 });

		// Second: still the same drag, now switches to vertical dominant -> X locked, Y moves
		// drag uses the accumulated delta from the drag's start snapshot, so it is re-evaluated from the start state
		const afterY = ObjectEventHandler.handle(
			afterX,
			makeDragEvent({ x: 6, y: 40 }, true),
			registries,
		);
		expect(movedRect(afterY)).toMatchObject({ cx: 0, cy: 40 });
	});

	describe("axis-lock feedback", () => {
		it("horizontal move (Y locked) returns a horizontal line through center Y (y only)", () => {
			const next = ObjectEventHandler.handle(
				makeDragState(20, 30),
				makeDragEvent({ x: 50, y: 8 }, true),
				registries,
			);
			expect(next.drag?.axisLockFeedback).toEqual({ y: 30 });
		});

		it("vertical move (X locked) returns a vertical line through center X (x only)", () => {
			const next = ObjectEventHandler.handle(
				makeDragState(20, 30),
				makeDragEvent({ x: 8, y: 50 }, true),
				registries,
			);
			expect(next.drag?.axisLockFeedback).toEqual({ x: 20 });
		});

		it("the feedback axis switches when the dominant axis swaps", () => {
			const afterX = ObjectEventHandler.handle(
				makeDragState(20, 30),
				makeDragEvent({ x: 40, y: 5 }, true),
				registries,
			);
			expect(afterX.drag?.axisLockFeedback).toEqual({ y: 30 });

			const afterY = ObjectEventHandler.handle(
				afterX,
				makeDragEvent({ x: 5, y: 40 }, true),
				registries,
			);
			expect(afterY.drag?.axisLockFeedback).toEqual({ x: 20 });
		});
	});

	describe("origin snap (during axis lock, near start position)", () => {
		it("snaps to the start position when the free-axis movement is within the threshold", () => {
			// |dx|=4 dominant -> Y locked, X is the free axis. X movement 4 <= 6px (zoom=1), so it snaps to origin
			const next = ObjectEventHandler.handle(
				makeDragState(20, 30),
				makeDragEvent({ x: 4, y: 3 }, true),
				registries,
			);
			expect(movedRect(next)).toMatchObject({ cx: 20, cy: 30 });
		});

		it("returns a both-axis (crosshair) guide while origin-snapped", () => {
			const next = ObjectEventHandler.handle(
				makeDragState(20, 30),
				makeDragEvent({ x: 4, y: 3 }, true),
				registries,
			);
			expect(next.drag?.axisLockFeedback).toEqual({ x: 20, y: 30 });
		});

		it("beyond the threshold the snap releases and returns to single-axis lock", () => {
			// X movement 8 > 6px -> leaves the origin and does a Y-locked horizontal move
			const next = ObjectEventHandler.handle(
				makeDragState(20, 30),
				makeDragEvent({ x: 8, y: 3 }, true),
				registries,
			);
			expect(movedRect(next)).toMatchObject({ cx: 28, cy: 30 });
			expect(next.drag?.axisLockFeedback).toEqual({ y: 30 });
		});

		it("without Shift there is no snap even near the origin", () => {
			const next = ObjectEventHandler.handle(
				makeDragState(20, 30),
				makeDragEvent({ x: 4, y: 3 }, false),
				registries,
			);
			expect(movedRect(next)).toMatchObject({ cx: 24, cy: 33 });
			expect(next.drag?.axisLockFeedback).toBeNull();
		});
	});
});

/** State with one snap candidate on x, at `coordinate`, belonging to another object. */
const makeSnapDragState = (coordinate: number): CanvasControllerState => {
	const state = makeDragState();
	return {
		...state,
		drag: {
			kind: "move",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				...state.drag?.startSnapshot,
				snapCandidates: {
					x: [
						{
							objectId: "rect-2",
							coordinate,
							edge: "hCenter",
							perpendicularMin: -100,
							perpendicularMax: 100,
						},
					],
					y: [],
				},
			},
		},
	} as unknown as CanvasControllerState;
};

const makeScrollingDragEvent = (
	type: "drag" | "dragEnd",
	delta: { x: number; y: number },
	scrollDelta?: { deltaX: number; deltaY: number },
): CanvasEvent =>
	({
		type,
		targetKind: "object",
		targetId: "rect-1",
		button: 0,
		delta,
		scrollDelta,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

describe("ObjectEventHandler - snap during edge scroll", () => {
	// The dragged center lands on 20; the candidate at 22 is inside the threshold.
	it("snaps to the candidate on an ordinary drag tick", () => {
		const next = ObjectEventHandler.handle(
			makeSnapDragState(22),
			makeScrollingDragEvent("drag", { x: 20, y: 0 }),
			registries,
		);
		expect(movedRect(next)).toMatchObject({ cx: 22, cy: 0 });
		expect(next.drag?.snapFeedback?.x).toHaveLength(1);
	});

	it("leaves the position uncorrected on a tick that scrolled the viewport", () => {
		const next = ObjectEventHandler.handle(
			makeSnapDragState(22),
			makeScrollingDragEvent("drag", { x: 20, y: 0 }, { deltaX: 8, deltaY: 0 }),
			registries,
		);
		expect(movedRect(next)).toMatchObject({ cx: 20, cy: 0 });
		expect(next.drag?.snapFeedback?.x).toHaveLength(0);
	});

	it("snaps again on dragEnd, which carries no scroll of its own", () => {
		const next = ObjectEventHandler.handle(
			makeSnapDragState(22),
			makeScrollingDragEvent("dragEnd", { x: 20, y: 0 }),
			registries,
		);
		expect(movedRect(next)).toMatchObject({ cx: 22, cy: 0 });
	});
});

describe("ObjectEventHandler - commit", () => {
	it("commits a move once, at its dragEnd", () => {
		const state = { ...makeDragState(), commitVersion: 3 };

		const dragged = ObjectEventHandler.handle(
			state,
			makeDragEvent({ x: 30, y: 12 }, false),
			registries,
		);
		expect(dragged.commitVersion).toBe(3);

		const ended = ObjectEventHandler.handle(
			dragged,
			{ ...makeDragEvent({ x: 30, y: 12 }, false), type: "dragEnd" },
			registries,
		);
		expect(movedRect(ended)).toMatchObject({ cx: 30, cy: 12 });
		expect(ended.commitVersion).toBe(4);
	});
});

describe("ObjectEventHandler - move preview", () => {
	it("declares the snapped delta, the translated ids and the start snapshot it moved from", () => {
		const state = makeSnapDragState(22);
		const next = ObjectEventHandler.handle(
			state,
			makeScrollingDragEvent("drag", { x: 20, y: 0 }),
			registries,
		);

		expect(movedRect(next)).toMatchObject({ cx: 22, cy: 0 });
		const movePreview =
			next.drag?.kind === "move" ? next.drag.movePreview : undefined;
		expect(movePreview?.delta).toEqual({ x: 22, y: 0 });
		expect([...(movePreview?.translatedIds ?? [])]).toEqual(["rect-1"]);
		expect(movePreview?.startObjects).toBe(state.drag?.startSnapshot.objects);
	});

	it("lists a moved group's descendants, and neither a selected connector nor an unselected object", () => {
		const group = {
			id: "group-1",
			type: "group",
			cx: 0,
			cy: 0,
			width: 30,
			height: 10,
			childIds: ["rect-1", "rect-2"],
		} as unknown as ObjectState;
		const connector = {
			id: "connector-1",
			type: "connector",
			source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
			target: { owner: { id: "rect-3" }, anchor: { kind: "center" } },
			points: [],
		} as unknown as ObjectState;
		const objects = {
			"group-1": group,
			"rect-1": makeRect("rect-1", -10, 0),
			"rect-2": makeRect("rect-2", 10, 0),
			"rect-3": makeRect("rect-3", 100, 0),
			"connector-1": connector,
		};
		const base = makeDragState();
		const state = {
			...base,
			objects,
			rootIds: ["group-1", "rect-3", "connector-1"],
			selection: selectionOf(["group-1", "connector-1"]),
			drag: {
				kind: "move",
				snapFeedback: null,
				axisLockFeedback: null,
				edgeScrollEnabled: false,
				...base.drag,
				startSnapshot: {
					...base.drag?.startSnapshot,
					objects,
					keyPoints: {},
				},
			},
		} as unknown as CanvasControllerState;

		const next = ObjectEventHandler.handle(
			state,
			{ ...makeDragEvent({ x: 5, y: 5 }, false), targetId: "rect-1" },
			registries,
		);

		expect(
			[
				...((next.drag?.kind === "move" &&
					next.drag.movePreview?.translatedIds) ||
					[]),
			].sort(),
		).toEqual(["group-1", "rect-1", "rect-2"]);
	});
});

describe("ObjectEventHandler - a drag frame that moves nothing", () => {
	const dragFrame = (
		state: CanvasControllerState,
		delta: { x: number; y: number },
		shift = false,
	) =>
		ObjectEventHandler.handle(state, makeDragEvent(delta, shift), registries);

	it("hands back the previous frame's objects and preview when the delta stands", () => {
		const first = dragFrame(makeDragState(), { x: 30, y: 12 });
		const second = dragFrame(first, { x: 30, y: 12 });

		expect(second).not.toBe(first);
		expect(second.objects).toBe(first.objects);
		expect(second.drag?.kind === "move" && second.drag.movePreview).toBe(
			first.drag?.kind === "move" && first.drag.movePreview,
		);
	});

	it("hands back the previous objects for a move along the locked axis's normal", () => {
		// Shift locks Y: moving the pointer up and down leaves the delta at x 30.
		const first = dragFrame(makeDragState(), { x: 30, y: 2 }, true);
		const second = dragFrame(first, { x: 30, y: 8 }, true);

		expect(second.objects).toBe(first.objects);
	});

	it("moves again, into new objects, once the delta changes", () => {
		const first = dragFrame(makeDragState(), { x: 30, y: 12 });
		const second = dragFrame(first, { x: 31, y: 12 });

		expect(second.objects).not.toBe(first.objects);
		expect(movedRect(second)).toMatchObject({ cx: 31, cy: 12 });
	});
});

describe("ObjectEventHandler — a double-click on a canvas object", () => {
	const doc = {
		version: 1,
		root: [
			{ id: "rect-1", type: "rect", x: 0, y: 0, width: 40, height: 40 },
			{
				id: "frame",
				type: "canvas",
				x: 100,
				y: 0,
				width: 200,
				height: 100,
				doc: { version: 1, root: [] },
			},
		],
	} as unknown as CanvasDoc;

	const doubleClickFrame = (
		overrides: Partial<CanvasControllerState> = {},
		handlerRegistries = registries,
	): CanvasControllerState =>
		ObjectEventHandler.handle(
			{
				...createInitialControllerState(doc, handlerRegistries),
				selection: selectionOf(["frame"]),
				...overrides,
			},
			{
				type: "doubleClick",
				targetKind: "object",
				targetId: "frame",
				button: 0,
				mods: { shift: false, alt: false, ctrl: false, meta: false },
			} as unknown as CanvasEvent,
			handlerRegistries,
		);

	it("asks for it to be opened, and leaves it alone selected", () => {
		const state = doubleClickFrame({
			selection: selectionOf(["rect-1", "frame"]),
			objectMenuOpenId: "fill",
		});
		expect(state.crossDocumentRequest).toEqual({
			kind: "openCanvas",
			canvasId: "frame",
		});
		expect(state.selection).toEqual(selectionOf(["frame"]));
		expect(state.multiSelectGroup).toBeNull();
		expect(state.objectMenuOpenId).toBeNull();
	});

	it("asks for it in an opened canvas as well", () => {
		expect(
			doubleClickFrame({ isOpenedCanvas: true }).crossDocumentRequest,
		).toEqual({ kind: "openCanvas", canvasId: "frame" });
	});

	it("does nothing while no canvas may be opened", () => {
		const selection = selectionOf(["rect-1", "frame"]);
		const state = doubleClickFrame({
			selection,
			pendingBusyCommandId: "exportPng",
		});
		expect(state.crossDocumentRequest).toBeNull();
		expect(state.selection).toBe(selection);
	});

	it("asks for nothing on a canvas whose host left the command out", () => {
		expect(
			doubleClickFrame({}, createCanvasRegistries({ commands: ["undo"] }))
				.crossDocumentRequest,
		).toBeNull();
	});
});
