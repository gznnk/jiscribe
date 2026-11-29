import { describe, expect, it } from "vitest";

import {
	createObjectPartKindRegistry,
	TEXT_SLOT_PART_KIND,
} from "../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import {
	textSlotPart,
	vertexPart,
} from "../../../../../rendering/objects/utils/partAddress";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../../selection/__tests__/support/vertexPartSelection";
import type { ObjectPartSelection } from "../../../../selection/CanvasSelection";
import { createTextSlotPartKindDefinition } from "../../../../selection/partKinds/textSlotPartKind";
import { createVertexPartKindDefinition } from "../../../../selection/partKinds/vertexPartKind";
import { selectPartByClick } from "../selectPartByClick";

/** A record-like shape: multiple text slots, declared via features.text = "slots". */
const slotShape = (id: string): ObjectState =>
	({
		id,
		type: "record",
		features: { text: "slots" },
		text: { name: { text: "User" }, rows: { text: ["id: string"] } },
	}) as unknown as ObjectState;

/** A polyline carrying two vertices, the parts of its `vertex` kind. */
const poly = (id: string): ObjectState =>
	({
		id,
		type: "polyline",
		points: [
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
		],
	}) as unknown as ObjectState;

/** A rect: a type that registers no part kind at all. */
const rect = (id: string): ObjectState =>
	({ id, type: "rect" }) as unknown as ObjectState;

/** The registry every case here is checked against, as applyObjectDefinition builds it. */
const objectPartKind = createObjectPartKindRegistry();
objectPartKind.register("record", [createTextSlotPartKindDefinition()]);
objectPartKind.register("polyline", [createVertexPartKindDefinition(2)]);

const makeState = (
	part: ObjectPartSelection | null,
	objectMenuOpenId: string | null = null,
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		objects: {
			"rec-1": slotShape("rec-1"),
			"poly-1": poly("poly-1"),
			"rect-1": rect("rect-1"),
		},
		selection: selectionOf(["rec-1"], part),
		objectMenuOpenId,
		stencilLibraryOpenCategory: "basic",
	}) as unknown as CanvasControllerState;

const textSlotSelection = (slotId: string): ObjectPartSelection => ({
	kind: TEXT_SLOT_PART_KIND,
	ranges: [{ anchorId: slotId, focusId: slotId }],
});

describe("selectPartByClick", () => {
	it("picks the part the address names, as one collapsed range", () => {
		const state = makeState(null);

		const next = selectPartByClick(
			state,
			state.objects["rec-1"],
			textSlotPart("rows"),
			objectPartKind,
		);

		expect(next.selection.part).toEqual(textSlotSelection("rows"));
	});

	it("reads a vertex handle's address through the same path", () => {
		const state = makeState(null);

		const next = selectPartByClick(
			state,
			state.objects["poly-1"],
			vertexPart(1),
			objectPartKind,
		);

		expect(next.selection.part).toEqual(vertexPartSelection(1));
	});

	it("replaces whatever was picked, including a part of another kind", () => {
		const state = makeState(vertexPartSelection(1));

		const next = selectPartByClick(
			state,
			state.objects["rec-1"],
			textSlotPart("name"),
			objectPartKind,
		);

		expect(next.selection.part).toEqual(textSlotSelection("name"));
	});

	it("closes the open submenu and the stencil flyout on the part that is picked", () => {
		const state = makeState(null, "alignment");

		const next = selectPartByClick(
			state,
			state.objects["rec-1"],
			textSlotPart("rows"),
			objectPartKind,
		);

		expect(next.objectMenuOpenId).toBeNull();
		expect(next.stencilLibraryOpenCategory).toBeNull();
	});

	it("clears the pick when the id names no part the object still has", () => {
		const state = makeState(textSlotSelection("rows"), "alignment");

		const next = selectPartByClick(
			state,
			state.objects["rec-1"],
			textSlotPart("gone"),
			objectPartKind,
		);

		expect(next.selection.part).toBeNull();
		expect(next.objectMenuOpenId).toBeNull();
	});

	it("clears the pick when the object's type declares no such kind", () => {
		const state = makeState(textSlotSelection("rows"));

		expect(
			selectPartByClick(
				state,
				state.objects["rec-1"],
				vertexPart(0),
				objectPartKind,
			).selection.part,
		).toBeNull();
		expect(
			selectPartByClick(
				state,
				state.objects["rect-1"],
				textSlotPart("body"),
				objectPartKind,
			).selection.part,
		).toBeNull();
	});

	it("clears the pick on a click beside the parts, which steps up to the object", () => {
		const state = makeState(textSlotSelection("rows"));

		expect(
			selectPartByClick(
				state,
				state.objects["rec-1"],
				undefined,
				objectPartKind,
			).selection.part,
		).toBeNull();
		// A bare slot id, the way the plugins spelled it before the address.
		expect(
			selectPartByClick(state, state.objects["rec-1"], "rows", objectPartKind)
				.selection.part,
		).toBeNull();
	});

	it("hands back the state itself when the picked part is clicked again", () => {
		const state = makeState(textSlotSelection("rows"), "alignment");

		expect(
			selectPartByClick(
				state,
				state.objects["rec-1"],
				textSlotPart("rows"),
				objectPartKind,
			),
		).toBe(state);
	});

	it("hands back the state itself when there was nothing to clear", () => {
		const state = makeState(null, "alignment");

		expect(
			selectPartByClick(
				state,
				state.objects["rec-1"],
				undefined,
				objectPartKind,
			),
		).toBe(state);
	});
});
