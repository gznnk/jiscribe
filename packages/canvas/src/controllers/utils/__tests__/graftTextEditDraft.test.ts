import type { ConnectorLabel } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { calcTextObjectFrameSize } from "@jiscribe/doc/rules/text/object/calcTextObjectFrameSize";
import { describe, it, expect } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import { resolveTextObjectFont } from "../../../states/objects/primitives/text/resolveTextObjectFont";
import type { TextSlots } from "../../../states/objects/types/TextSlots";
import { createObjectContentResizerRegistry } from "../../../states/registry/ObjectContentResizerRegistry";
import type { TextEditDraft } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../selection/__tests__/support/connectorLabelPartSelection";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import { graftTextEditDraft } from "../graftTextEditDraft";

/** The real per-type wiring, so only `text` is re-measured here. */
const contentResizer = createTestRegistries().objectContentResizer;

const textObj = (id: string, text: TextSlots): ObjectState =>
	({ id, type: "rect", text }) as unknown as ObjectState;

const readTextSlots = (
	objects: Record<string, ObjectState>,
	id: string,
): TextSlots => (objects[id] as unknown as { text: TextSlots }).text;

type GraftInput = Parameters<typeof graftTextEditDraft>[0];

/** The objects with nothing being edited. */
const noEdit = (objects: Record<string, ObjectState>): GraftInput => ({
	objects,
	selection: { objectIds: [], part: null },
	mode: { kind: "normal" },
});

/** The objects with one slot edit open: the draft, and the selection that owns it. */
const shapeEdit = (
	objects: Record<string, ObjectState>,
	objectId: string,
	slotId: string,
	text: string,
): GraftInput => ({
	objects,
	selection: { objectIds: [objectId], part: textSlotPartSelection(slotId) },
	mode: { kind: "textEdit", draft: { text } },
});

/** The objects with a connector label edit open, a label being created carrying its pending placement. */
const labelEdit = (
	objects: Record<string, ObjectState>,
	connectorId: string,
	text: string,
	slotFieldsAlongsideText?: TextEditDraft["slotFieldsAlongsideText"],
): GraftInput => ({
	objects,
	selection: { objectIds: [connectorId], part: connectorLabelPartSelection() },
	mode: {
		kind: "textEdit",
		draft: {
			text,
			...(slotFieldsAlongsideText && { slotFieldsAlongsideText }),
		},
	},
});

const connectorObj = (label?: ConnectorLabel): ConnectorState =>
	({
		id: "c1",
		type: "connector",
		points: [],
		source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
		target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
		...connectorLabelToState(label),
	}) as unknown as ConnectorState;

describe("graftTextEditDraft", () => {
	it("returns the same reference when nothing is being edited", () => {
		const objects = { r1: textObj("r1", { name: { text: "User" } }) };
		expect(graftTextEditDraft(noEdit(objects), contentResizer)).toBe(objects);
	});

	it("grafts a connector label's draft text onto its slot, keeping its other fields", () => {
		const objects = {
			c1: connectorObj({ text: "Yes", fill: "#dc2626", position: 0.3 }),
		};
		const grafted = graftTextEditDraft(
			labelEdit(objects, "c1", "calls"),
			contentResizer,
		)["c1"] as ConnectorState;
		expect(grafted.text).toEqual({
			label: { text: "calls", fill: "#dc2626", position: 0.3 },
		});
		expect(objects.c1.text.label.text).toBe("Yes");
	});

	it("grafts the slot fields written alongside the text before the first keystroke, an empty label being created drawn at its placement", () => {
		const objects = {
			c1: connectorObj({ text: "", fill: "#dc2626" }),
		};
		const grafted = graftTextEditDraft(
			labelEdit(objects, "c1", "", { position: 0.25, offset: 12 }),
			contentResizer,
		)["c1"] as ConnectorState;
		expect(grafted.text).toStrictEqual({
			label: { text: "", fill: "#dc2626", position: 0.25, offset: 12 },
		});
		expect(objects.c1.text.label).toStrictEqual({
			text: "",
			fill: "#dc2626",
		});
	});

	it("returns the same reference while a label being re-edited still reads as committed", () => {
		const objects = { c1: connectorObj({ text: "Yes" }) };
		expect(
			graftTextEditDraft(labelEdit(objects, "c1", "Yes"), contentResizer),
		).toBe(objects);
	});

	it("returns the same reference while the draft still equals the committed text", () => {
		const objects = { r1: textObj("r1", { name: { text: "User" } }) };
		expect(
			graftTextEditDraft(
				shapeEdit(objects, "r1", "name", "User"),
				contentResizer,
			),
		).toBe(objects);
	});

	it("throws for a missing object or an unknown slot", () => {
		const objects = { r1: textObj("r1", { name: { text: "User" } }) };
		expect(() =>
			graftTextEditDraft(
				shapeEdit(objects, "gone", "name", "X"),
				contentResizer,
			),
		).toThrow(/gone/);
		expect(() =>
			graftTextEditDraft(shapeEdit(objects, "r1", "rows", "X"), contentResizer),
		).toThrow(/rows/);
	});

	it("replaces only the edited slot's text on the edited object", () => {
		const objects = {
			r1: textObj("r1", {
				name: { text: "User", fontSize: 20 },
				rows: { text: ["id: string"] },
			}),
			r2: textObj("r2", { name: { text: "Order" } }),
		};

		const grafted = graftTextEditDraft(
			shapeEdit(objects, "r1", "name", "User\nAccount"),
			contentResizer,
		);

		expect(grafted).not.toBe(objects);
		expect(readTextSlots(grafted, "r1").name).toEqual({
			text: "User\nAccount",
			fontSize: 20,
		});
		// Objects other than the edited one, and the edited object's other slots,
		// keep their identity so their memoized components bail out.
		expect(grafted.r2).toBe(objects.r2);
		expect(readTextSlots(grafted, "r1").rows).toBe(
			readTextSlots(objects, "r1").rows,
		);
		expect(objects.r1).not.toBe(grafted.r1);
	});

	it("splits the draft back into rows for a slot holding rows", () => {
		const objects = {
			r1: textObj("r1", { name: { text: "User" }, rows: { text: ["id"] } }),
		};

		const grafted = graftTextEditDraft(
			shapeEdit(objects, "r1", "rows", "id\nname"),
			contentResizer,
		);

		expect(readTextSlots(grafted, "r1").rows.text).toEqual(["id", "name"]);
		expect(readTextSlots(grafted, "r1").name).toBe(
			readTextSlots(objects, "r1").name,
		);
	});

	it("re-measures the box of an object whose size is derived from its text", () => {
		const { width, height } = calcTextObjectFrameSize(
			"a",
			resolveTextObjectFont({ fontSize: 16 }),
		);
		const objects = {
			t1: {
				id: "t1",
				type: "text",
				cx: 100 + width / 2,
				cy: 60 + height / 2,
				width,
				height,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				text: { body: { text: "a", fontSize: 16 } },
			} as unknown as ObjectState,
		};

		const grafted = graftTextEditDraft(
			shapeEdit(objects, "t1", "body", "a much longer draft"),
			contentResizer,
		) as unknown as Record<string, { cx: number; width: number }>;

		expect(grafted.t1.width).toBeGreaterThan(width);
		// The top-left is what the doc stores, so the draft may only extend right.
		expect(grafted.t1.cx - grafted.t1.width / 2).toBeCloseTo(100, 6);
	});

	it("never calls a resizer for a type that has none registered", () => {
		// The rect is grafted, but the registry holds nothing for its type, so the
		// resizer is not consulted and the stored box passes through.
		const registry = createObjectContentResizerRegistry();
		const seenTypes: string[] = [];
		registry.register("text", (state) => {
			seenTypes.push(state.type);
			return state;
		});
		const objects = { r1: textObj("r1", { name: { text: "User" } }) };

		const grafted = graftTextEditDraft(
			shapeEdit(objects, "r1", "name", "Account"),
			registry,
		);

		expect(seenTypes).toEqual([]);
		expect(readTextSlots(grafted, "r1").name.text).toBe("Account");
	});

	it("throws for an object whose text is not the keyed normal form", () => {
		const objects = {
			r1: { id: "r1", type: "rect", text: 123 } as unknown as ObjectState,
		};
		expect(() =>
			graftTextEditDraft(
				shapeEdit(objects, "r1", "name", "User"),
				contentResizer,
			),
		).toThrow(/no text slots/);
	});

	describe("placeAroundDraft", () => {
		it("runs on the grafted map once the edited object is resized, its result returned", () => {
			const registry = createObjectContentResizerRegistry();
			registry.register(
				"rect",
				(state) => ({ ...state, height: 99 }) as ObjectState,
			);
			const below = textObj("below", { name: { text: "Below" } });
			const objects = { r1: textObj("r1", { name: { text: "User" } }), below };
			const seen: { height: unknown; editedId: string }[] = [];

			const grafted = graftTextEditDraft(
				shapeEdit(objects, "r1", "name", "Account"),
				registry,
				(graftedObjects, editedId) => {
					seen.push({
						height: (graftedObjects[editedId] as { height?: unknown }).height,
						editedId,
					});
					return {
						...graftedObjects,
						below: { ...graftedObjects.below, cy: 120 } as ObjectState,
					};
				},
			);

			expect(seen).toEqual([{ height: 99, editedId: "r1" }]);
			expect((grafted.below as { cy?: unknown }).cy).toBe(120);
			expect(objects.below).toBe(below);
		});

		it("hands it a map of its own to write into, never the committed one", () => {
			const below = textObj("below", { name: { text: "Below" } });
			const objects = { r1: textObj("r1", { name: { text: "User" } }), below };
			const moved = { ...below, cy: 120 } as ObjectState;

			const grafted = graftTextEditDraft(
				shapeEdit(objects, "r1", "name", "Account"),
				contentResizer,
				(graftedObjects) => {
					expect(graftedObjects).not.toBe(objects);
					graftedObjects.below = moved;
					return graftedObjects;
				},
			);

			expect(grafted.below).toBe(moved);
			expect(objects.below).toBe(below);
		});

		it("is not run while there is nothing to graft", () => {
			const objects = { r1: textObj("r1", { name: { text: "User" } }) };
			let calls = 0;
			const placeAroundDraft = (
				graftedObjects: Record<string, ObjectState>,
			) => {
				calls += 1;
				return graftedObjects;
			};

			expect(
				graftTextEditDraft(noEdit(objects), contentResizer, placeAroundDraft),
			).toBe(objects);
			expect(
				graftTextEditDraft(
					shapeEdit(objects, "r1", "name", "User"),
					contentResizer,
					placeAroundDraft,
				),
			).toBe(objects);
			expect(calls).toBe(0);
		});
	});
});
