import { describe, expect, it } from "vitest";

import {
	createObjectPartKindRegistry,
	TEXT_SLOT_PART_KIND,
} from "../../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../../../states/objects/connector/ConnectorMapper";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import type { ObjectPartSelection } from "../../../../../selection/CanvasSelection";
import { createTextSlotPartKindDefinition } from "../../../../../selection/partKinds/textSlotPartKind";
import { TEXT_STYLE_INTENT_KINDS } from "../../../../../style/StyleIntent";
import { createObjectMenuRegistry } from "../../ObjectMenuRegistry";
import type { ObjectMenuSection } from "../../ObjectMenuTypes";
import { getMenuSections } from "../useMenuSections";

const CustomItemComponent = (): null => null;

/** A record-like shape: multiple text slots, declared via features.text = "slots". */
const slotShape = (id: string): ObjectState =>
	({
		id,
		type: "record",
		features: { text: "slots" },
		text: { name: { text: "User" }, rows: { text: ["id: string"] } },
	}) as unknown as ObjectState;

const RECORD_SECTIONS: ObjectMenuSection[] = [
	{
		id: "style",
		items: [
			{ type: "backgroundColor" },
			{ type: "borderColor" },
			{ type: "borderStyle", radius: true },
		],
	},
	{
		id: "text",
		items: [
			{ type: "font" },
			{ type: "textFormat" },
			{ type: "textAlignment" },
		],
	},
	{
		id: "record-extras",
		items: [
			{ type: "custom", id: "record-header", component: CustomItemComponent },
		],
	},
];

const makeState = (
	part: ObjectPartSelection | null,
	type = "record",
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		objects: { "rec-1": { ...slotShape("rec-1"), type } },
		selection: selectionOf(["rec-1"], part),
	}) as unknown as CanvasControllerState;

const NAME_TEXT_SLOT_PICK: ObjectPartSelection = {
	kind: TEXT_SLOT_PART_KIND,
	ranges: [{ anchorId: "name", focusId: "name" }],
};

const registry = createObjectMenuRegistry();
registry.register("record", RECORD_SECTIONS);
// The same menu, from a type that says where a fill lands under a pick.
registry.register("filled-record", RECORD_SECTIONS);

const coreTextSlot = createTextSlotPartKindDefinition();
const partKindRegistry = createObjectPartKindRegistry();
// A vertex-like kind beside the slots, declaring no style kinds.
partKindRegistry.register("record", [
	coreTextSlot,
	{ kind: "vertex", has: () => true },
]);
partKindRegistry.register("filled-record", [
	{
		...coreTextSlot,
		styleIntentKinds: new Set([...TEXT_STYLE_INTENT_KINDS, "fill"]),
	},
]);

const VERTEX_PICK: ObjectPartSelection = {
	kind: "vertex",
	ranges: [{ anchorId: "0", focusId: "0" }],
};

describe("getMenuSections", () => {
	it("returns every registered section while no slot is selected", () => {
		expect(
			getMenuSections(makeState(null), registry, partKindRegistry),
		).toEqual(RECORD_SECTIONS);
	});

	it("keeps only the text items once a slot is selected", () => {
		const state = makeState(NAME_TEXT_SLOT_PICK);
		expect(getMenuSections(state, registry, partKindRegistry)).toEqual([
			{
				id: "text",
				items: [
					{ type: "font" },
					{ type: "textFormat" },
					{ type: "textAlignment" },
				],
			},
		]);
	});

	it("keeps an item whose every kind the picked kind receives", () => {
		const state = makeState(NAME_TEXT_SLOT_PICK, "filled-record");
		expect(getMenuSections(state, registry, partKindRegistry)).toEqual([
			{ id: "style", items: [{ type: "backgroundColor" }] },
			{
				id: "text",
				items: [
					{ type: "font" },
					{ type: "textFormat" },
					{ type: "textAlignment" },
				],
			},
		]);
	});

	it("keeps it while the picked slot is being edited", () => {
		const state = {
			...makeState(NAME_TEXT_SLOT_PICK, "filled-record"),
			mode: { kind: "textEdit", draft: {} },
		} as unknown as CanvasControllerState;
		expect(
			getMenuSections(state, registry, partKindRegistry).map(
				(section) => section.id,
			),
		).toEqual(["style", "text"]);
	});

	it("leaves every section under a pick of a kind declaring no style kinds", () => {
		expect(
			getMenuSections(makeState(VERTEX_PICK), registry, partKindRegistry),
		).toEqual(RECORD_SECTIONS);
	});

	it("keeps a custom item naming the picked kind, and drops it under a kind it does not name", () => {
		const gridRegistry = createObjectMenuRegistry();
		gridRegistry.register("grid", [
			{ id: "text", items: [{ type: "font" }] },
			{
				id: "insert",
				items: [
					{
						type: "custom",
						id: "insert-rows",
						component: CustomItemComponent,
						pickedPartKinds: ["row"],
					},
				],
			},
		]);
		const gridPartKindRegistry = createObjectPartKindRegistry();
		gridPartKindRegistry.register("grid", [
			coreTextSlot,
			{
				kind: "row",
				has: () => true,
				styleIntentKinds: TEXT_STYLE_INTENT_KINDS,
			},
		]);
		const sectionIdsUnder = (pick: ObjectPartSelection): string[] =>
			getMenuSections(
				makeState(pick, "grid"),
				gridRegistry,
				gridPartKindRegistry,
			).map((section) => section.id);

		expect(
			sectionIdsUnder({
				kind: "row",
				ranges: [{ anchorId: "0", focusId: "0" }],
			}),
		).toEqual(["text", "insert"]);
		expect(sectionIdsUnder(NAME_TEXT_SLOT_PICK)).toEqual(["text"]);
	});
});

describe("getMenuSections - a connector's picked label", () => {
	const registries = createTestRegistries();
	const connectorState = (part: ObjectPartSelection | null) =>
		({
			mode: { kind: "normal" },
			objects: {
				c1: {
					id: "c1",
					type: "connector",
					points: [],
					...connectorLabelToState({ text: "Yes" }),
				},
			},
			selection: selectionOf(["c1"], part),
		}) as unknown as CanvasControllerState;
	const itemKeysOf = (sections: ObjectMenuSection[]): string[] =>
		sections.flatMap((section) =>
			section.items.map((item) =>
				item.type === "custom" ? item.id : item.type,
			),
		);

	it("keeps the label items alone, dropping the line's arrows, colour, style and routing", () => {
		const unpicked = itemKeysOf(
			getMenuSections(
				connectorState(null),
				registries.objectMenu,
				registries.objectPartKind,
			),
		);
		expect(unpicked).toEqual(
			expect.arrayContaining([
				"arrowHead",
				"connector-routing",
				"lineColor",
				"lineStyle",
			]),
		);

		expect(
			itemKeysOf(
				getMenuSections(
					connectorState(connectorLabelPartSelection()),
					registries.objectMenu,
					registries.objectPartKind,
				),
			),
		).toEqual([
			"label-bg-color",
			"label-border-color",
			"label-border-style",
			"font",
			"textFormat",
			"textAlignment",
		]);
	});

	it("offers the label's text section only while the label has text", () => {
		const sectionIdsOf = (labelText: string): string[] =>
			getMenuSections(
				{
					mode: { kind: "normal" },
					objects: {
						c1: {
							id: "c1",
							type: "connector",
							points: [],
							...connectorLabelToState({ text: labelText }),
						},
					},
					selection: selectionOf(["c1"]),
				} as unknown as CanvasControllerState,
				registries.objectMenu,
				registries.objectPartKind,
			).map((section) => section.id);

		expect(sectionIdsOf("")).not.toContain("text");
		expect(sectionIdsOf("Yes")).toContain("text");
	});
});

describe("getMenuSections - a section's isShown", () => {
	const shownRegistry = createObjectMenuRegistry();
	const hiddenSection: ObjectMenuSection = {
		id: "text",
		isShown: () => false,
		items: [{ type: "font" }],
	};
	shownRegistry.register("hiding", [
		{ id: "style", items: [{ type: "backgroundColor" }] },
		hiddenSection,
	]);
	shownRegistry.register("showing", [
		{ id: "style", items: [{ type: "backgroundColor" }] },
		{ id: "text", items: [{ type: "font" }] },
	]);
	shownRegistry.register("connector", [
		{ id: "line", items: [{ type: "lineColor" }] },
		hiddenSection,
	]);

	const stateOfTypes = (...types: string[]): CanvasControllerState =>
		({
			mode: { kind: "normal" },
			objects: Object.fromEntries(
				types.map((type, index) => [`o${index}`, { id: `o${index}`, type }]),
			),
			selection: selectionOf(types.map((_type, index) => `o${index}`)),
		}) as unknown as CanvasControllerState;
	const sectionIdsOf = (state: CanvasControllerState): string[] =>
		getMenuSections(state, shownRegistry, createObjectPartKindRegistry()).map(
			(section) => section.id,
		);

	it("leaves out a section whose isShown is false", () => {
		expect(sectionIdsOf(stateOfTypes("hiding"))).toEqual(["style"]);
	});

	it("offers a section that leaves isShown out", () => {
		expect(sectionIdsOf(stateOfTypes("showing"))).toEqual(["style", "text"]);
	});

	it("leaves out a section one of two selected types hides", () => {
		expect(sectionIdsOf(stateOfTypes("showing", "hiding"))).toEqual(["style"]);
		expect(sectionIdsOf(stateOfTypes("hiding", "showing"))).toEqual(["style"]);
	});

	it("leaves out a section whose isShown is false for a lone connector", () => {
		expect(sectionIdsOf(stateOfTypes("connector"))).toEqual(["line"]);
	});

	it("hands isShown the selection and the objects", () => {
		const seen: unknown[] = [];
		const askingRegistry = createObjectMenuRegistry();
		askingRegistry.register("asking", [
			{
				id: "text",
				isShown: (selection) => {
					seen.push(selection);
					return true;
				},
				items: [{ type: "font" }],
			},
		]);
		const state = stateOfTypes("asking");
		getMenuSections(state, askingRegistry, createObjectPartKindRegistry());
		expect(seen).toEqual([
			{ objects: state.objects, selection: state.selection },
		]);
	});
});
