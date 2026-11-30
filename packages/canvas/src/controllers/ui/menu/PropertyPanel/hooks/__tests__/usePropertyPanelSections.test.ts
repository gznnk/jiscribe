import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import { describe, expect, it } from "vitest";

import {
	createObjectPartKindRegistry,
	TEXT_SLOT_PART_KIND,
} from "../../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../../../states/objects/connector/ConnectorMapper";
import type { GroupState } from "../../../../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../../../selection/__tests__/support/textSlotPartSelection";
import type { ObjectPartSelection } from "../../../../../selection/CanvasSelection";
import { createTextSlotPartKindDefinition } from "../../../../../selection/partKinds/textSlotPartKind";
import { TEXT_STYLE_INTENT_KINDS } from "../../../../../style/StyleIntent";
import { createPropertyPanelRegistry } from "../../PropertyPanelRegistry";
import type { PropertyPanelSection } from "../../PropertyPanelTypes";
import { getPropertyPanelSections } from "../usePropertyPanelSections";

const RECT_SECTIONS: PropertyPanelSection[] = [
	{
		id: "layout",
		label: "Layout",
		items: [{ type: "position" }, { type: "size" }, { type: "autoHeight" }],
	},
	{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
	{
		id: "text",
		label: "Text",
		items: [{ type: "fontSize" }, { type: "textAlign" }],
	},
];

const ELLIPSE_SECTIONS: PropertyPanelSection[] = [
	{
		id: "layout",
		label: "Layout",
		items: [{ type: "position" }, { type: "size" }],
	},
	{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
	{ id: "text", label: "Text", items: [{ type: "fontSize" }] },
];

/** A type whose own declaration already carries the aspect-ratio lock. */
const BOX_SECTIONS: PropertyPanelSection[] = [
	{
		id: "layout",
		label: "Layout",
		items: [
			{ type: "position" },
			{ type: "size" },
			{ type: "lockAspectRatio" },
		],
	},
	{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
];

const LINE_SECTIONS: PropertyPanelSection[] = [
	{ id: "line", label: "Line", items: [{ type: "strokeColor" }] },
];

/** Stands in for a plugin's row component; only its identity is compared. */
const HeaderRow = (): null => null;
/** A second one, so two types can offer a custom row under different ids. */
const BadgeRow = (): null => null;

/** A plugin type whose fill and text sections each carry a row of its own. */
const CONTAINER_SECTIONS: PropertyPanelSection[] = [
	{
		id: "fill",
		label: "Fill",
		items: [
			{ type: "fill" },
			{ type: "custom", id: "header-fill", component: HeaderRow },
		],
	},
	{
		id: "text",
		label: "Text",
		items: [
			{ type: "fontSize" },
			{ type: "custom", id: "header-font", component: HeaderRow },
		],
	},
];

/**
 * A plugin type whose second section is offered only for a selection of one, so
 * the `isShown` predicate has something to turn on.
 */
const GAUGE_SECTIONS: PropertyPanelSection[] = [
	{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
	{
		id: "gauge",
		label: "Gauge",
		isShown: (selection) => selection.selection.objectIds.length === 1,
		items: [{ type: "custom", id: "gauge-range", component: BadgeRow }],
	},
];

/** Another plugin type, offering the fill row under its own id. */
const BADGE_SECTIONS: PropertyPanelSection[] = [
	{
		id: "fill",
		label: "Fill",
		items: [
			{ type: "fill" },
			{ type: "custom", id: "badge-fill", component: BadgeRow },
		],
	},
];

/** A plugin type offering the gauge section unconditionally, beside one hiding it. */
const OPEN_GAUGE_SECTIONS: PropertyPanelSection[] = [
	{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
	{
		id: "gauge",
		label: "Gauge",
		items: [{ type: "custom", id: "gauge-range", component: BadgeRow }],
	},
];

/** A plugin type whose gauge section turns every selection down. */
const HIDDEN_GAUGE_SECTIONS: PropertyPanelSection[] = [
	{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
	{
		id: "gauge",
		label: "Gauge",
		isShown: () => false,
		items: [{ type: "custom", id: "gauge-range", component: BadgeRow }],
	},
];

const registry = createPropertyPanelRegistry();
registry.register("rect", RECT_SECTIONS);
registry.register("ellipse", ELLIPSE_SECTIONS);
registry.register("connector", LINE_SECTIONS);
registry.register("container", CONTAINER_SECTIONS);
registry.register("badge", BADGE_SECTIONS);
registry.register("gauge", GAUGE_SECTIONS);
registry.register("open-gauge", OPEN_GAUGE_SECTIONS);
registry.register("hidden-gauge", HIDDEN_GAUGE_SECTIONS);
registry.register("box", BOX_SECTIONS);
// The rect's sections, from a type that says where a fill lands under a pick.
registry.register("filled-rect", RECT_SECTIONS);

// The slot kind applyObjectDefinition gives every text-holding type, and one
// whose pick receives the fill as well.
const coreTextSlot = createTextSlotPartKindDefinition();
const partKindRegistry = createObjectPartKindRegistry();
for (const type of [
	"rect",
	"ellipse",
	"container",
	"badge",
	"gauge",
	"open-gauge",
	"hidden-gauge",
	"box",
]) {
	partKindRegistry.register(type, [coreTextSlot]);
}
// A table-like type whose whole rows receive the text and the fill of their
// cells, but not the background's opacity.
registry.register("grid", [
	{
		id: "fill",
		label: "Fill",
		items: [{ type: "fill" }, { type: "fillOpacity" }],
	},
	{ id: "line", label: "Line", items: [{ type: "strokeColor" }] },
	{ id: "text", label: "Text", items: [{ type: "fontSize" }] },
]);
partKindRegistry.register("grid", [
	coreTextSlot,
	{
		kind: "row",
		has: () => true,
		styleIntentKinds: new Set([...TEXT_STYLE_INTENT_KINDS, "fill"]),
	},
]);
partKindRegistry.register("filled-rect", [
	{
		...coreTextSlot,
		styleIntentKinds: new Set([...TEXT_STYLE_INTENT_KINDS, "fill"]),
	},
]);

/** A shape holding one named text slot, so a slot selection can resolve against it. */
const shape = (id: string, type: string): ObjectState =>
	({
		id,
		type,
		features: { text: "slots" },
		text: { body: { text: "hi" } },
	}) as unknown as ObjectState;

const group = (id: string, childIds: string[]): ObjectState =>
	({
		id,
		type: "group",
		features: GroupFeatures,
		childIds,
	}) as unknown as ObjectState;

/** The box a multi-selection is held in; the panel only reads that it is there. */
const multiSelectGroupOf = (childIds: string[]): GroupState =>
	({
		id: "multi-select",
		type: "group",
		childIds,
	}) as unknown as GroupState;

const stateOf = (
	overrides: Partial<CanvasControllerState>,
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		objects: {},
		selection: selectionOf([]),
		multiSelectGroup: null,
		...overrides,
	}) as unknown as CanvasControllerState;

describe("getPropertyPanelSections", () => {
	it("offers nothing while nothing is selected", () => {
		expect(
			getPropertyPanelSections(stateOf({}), registry, partKindRegistry),
		).toEqual([]);
	});

	it("returns the selected type's sections untouched", () => {
		const state = stateOf({
			objects: { "r-1": shape("r-1", "rect") },
			selection: selectionOf(["r-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			RECT_SECTIONS,
		);
	});

	it("returns the connector's sections when one is selected", () => {
		const state = stateOf({
			objects: { "c-1": shape("c-1", "connector") },
			selection: selectionOf(["c-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			LINE_SECTIONS,
		);
	});

	it("keeps only the rows every selected type offers", () => {
		const state = stateOf({
			objects: {
				"r-1": shape("r-1", "rect"),
				"e-1": shape("e-1", "ellipse"),
			},
			selection: selectionOf(["r-1", "e-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[
				{
					id: "layout",
					label: "Layout",
					items: [{ type: "position" }, { type: "size" }],
				},
				{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
				{ id: "text", label: "Text", items: [{ type: "fontSize" }] },
			],
		);
	});

	it("drops a section a selected type does not offer at all", () => {
		const state = stateOf({
			objects: {
				"r-1": shape("r-1", "rect"),
				"c-1": shape("c-1", "connector"),
			},
			selection: selectionOf(["r-1", "c-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[],
		);
	});

	it("expands a selected group into the types it holds", () => {
		const state = stateOf({
			objects: {
				"g-1": group("g-1", ["r-1", "e-1"]),
				"r-1": shape("r-1", "rect"),
				"e-1": shape("e-1", "ellipse"),
			},
			selection: selectionOf(["g-1"]),
		});

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry).map(
				(section) => section.id,
			),
		).toEqual(["layout", "fill", "text"]);
	});

	it("keeps only the text section once a slot is selected", () => {
		const state = stateOf({
			objects: { "r-1": shape("r-1", "rect") },
			selection: selectionOf(["r-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "body", focusId: "body" }],
			}),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[
				{
					id: "text",
					label: "Text",
					items: [{ type: "fontSize" }, { type: "textAlign" }],
				},
			],
		);
	});

	it("keeps a plugin's custom row beside the built-in ones", () => {
		const state = stateOf({
			objects: { "k-1": shape("k-1", "container") },
			selection: selectionOf(["k-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			CONTAINER_SECTIONS,
		);
	});

	it("keeps a custom row two selected types declare under the same id", () => {
		const state = stateOf({
			objects: {
				"k-1": shape("k-1", "container"),
				"k-2": shape("k-2", "container"),
			},
			selection: selectionOf(["k-1", "k-2"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			CONTAINER_SECTIONS,
		);
	});

	it("drops custom rows the selected types spell differently", () => {
		const state = stateOf({
			objects: {
				"k-1": shape("k-1", "container"),
				"b-1": shape("b-1", "badge"),
			},
			selection: selectionOf(["k-1", "b-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[{ id: "fill", label: "Fill", items: [{ type: "fill" }] }],
		);
	});

	it("drops the custom rows of the text section once a slot is selected", () => {
		const state = stateOf({
			objects: { "k-1": shape("k-1", "container") },
			selection: selectionOf(["k-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "body", focusId: "body" }],
			}),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[{ id: "text", label: "Text", items: [{ type: "fontSize" }] }],
		);
	});

	it("keeps a section whose isShown accepts the selection", () => {
		const state = stateOf({
			objects: { "g-1": shape("g-1", "gauge") },
			selection: selectionOf(["g-1"]),
		});

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry).map(
				(section) => section.id,
			),
		).toEqual(["fill", "gauge"]);
	});

	it("drops a section whose isShown turns the selection down, heading and all", () => {
		const state = stateOf({
			objects: {
				"g-1": shape("g-1", "gauge"),
				"g-2": shape("g-2", "gauge"),
			},
			selection: selectionOf(["g-1", "g-2"]),
		});

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry).map(
				(section) => section.id,
			),
		).toEqual(["fill"]);
	});

	it("drops a section one of two selected types hides, whichever comes first", () => {
		const sectionIdsOf = (selectedIds: string[]): string[] =>
			getPropertyPanelSections(
				stateOf({
					objects: {
						"o-1": shape("o-1", "open-gauge"),
						"h-1": shape("h-1", "hidden-gauge"),
					},
					selection: selectionOf(selectedIds),
				}),
				registry,
				partKindRegistry,
			).map((section) => section.id);

		expect(sectionIdsOf(["o-1", "h-1"])).toEqual(["fill"]);
		expect(sectionIdsOf(["h-1", "o-1"])).toEqual(["fill"]);
	});

	it("offers the aspect-ratio lock to a multi-selection no selected type carries it", () => {
		const state = stateOf({
			objects: {
				"r-1": shape("r-1", "rect"),
				"e-1": shape("e-1", "ellipse"),
			},
			selection: selectionOf(["r-1", "e-1"]),
			multiSelectGroup: multiSelectGroupOf(["r-1", "e-1"]),
		});

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry)[0],
		).toEqual({
			id: "layout",
			label: "Layout",
			items: [
				{ type: "position" },
				{ type: "size" },
				{ type: "lockAspectRatio" },
			],
		});
	});

	it("offers the aspect-ratio lock to a selected group", () => {
		const state = stateOf({
			objects: {
				"g-1": group("g-1", ["r-1", "e-1"]),
				"r-1": shape("r-1", "rect"),
				"e-1": shape("e-1", "ellipse"),
			},
			selection: selectionOf(["g-1"]),
		});

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry)[0].items,
		).toContainEqual({
			type: "lockAspectRatio",
		});
	});

	it("builds the layout section when the selected types shared nothing", () => {
		const state = stateOf({
			objects: {
				"r-1": shape("r-1", "rect"),
				"c-1": shape("c-1", "connector"),
			},
			selection: selectionOf(["r-1", "c-1"]),
			multiSelectGroup: multiSelectGroupOf(["r-1", "c-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[
				{
					id: "layout",
					label: "Layout",
					items: [{ type: "lockAspectRatio" }],
				},
			],
		);
	});

	it("leaves the aspect-ratio lock where it is when the selected types carry it", () => {
		const state = stateOf({
			objects: {
				"b-1": shape("b-1", "box"),
				"b-2": shape("b-2", "box"),
			},
			selection: selectionOf(["b-1", "b-2"]),
			multiSelectGroup: multiSelectGroupOf(["b-1", "b-2"]),
		});

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry)[0].items,
		).toEqual([
			{ type: "position" },
			{ type: "size" },
			{ type: "lockAspectRatio" },
		]);
	});

	it("does not add the aspect-ratio lock to a selection of one shape", () => {
		const state = stateOf({
			objects: { "r-1": shape("r-1", "rect") },
			selection: selectionOf(["r-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			RECT_SECTIONS,
		);
	});

	// A slot selection holds for a selection of one alone (the reducer's own
	// reconciliation), so the
	// multi-selection box is put beside one to reach the narrowing at all.
	it("keeps the aspect-ratio lock out of a selected slot's sections", () => {
		const state = stateOf({
			objects: { "r-1": shape("r-1", "rect") },
			selection: selectionOf(["r-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "body", focusId: "body" }],
			}),
			multiSelectGroup: multiSelectGroupOf(["r-1"]),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[
				{
					id: "text",
					label: "Text",
					items: [{ type: "fontSize" }, { type: "textAlign" }],
				},
			],
		);
	});

	it("keeps only the text section while a shape's text is being edited", () => {
		const state = stateOf({
			objects: { "r-1": shape("r-1", "rect") },
			selection: selectionOf(["r-1"], textSlotPartSelection("body")),
			mode: { kind: "textEdit", draft: {} },
		} as unknown as Partial<CanvasControllerState>);

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry).map(
				(section) => section.id,
			),
		).toEqual(["text"]);
	});

	it("keeps a row whose every kind the picked kind receives", () => {
		const state = stateOf({
			objects: { "r-1": shape("r-1", "filled-rect") },
			selection: selectionOf(["r-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "body", focusId: "body" }],
			}),
		});

		expect(getPropertyPanelSections(state, registry, partKindRegistry)).toEqual(
			[
				{ id: "fill", label: "Fill", items: [{ type: "fill" }] },
				{
					id: "text",
					label: "Text",
					items: [{ type: "fontSize" }, { type: "textAlign" }],
				},
			],
		);
	});

	it("keeps it while the type's one body is being edited, the body picked", () => {
		const state = stateOf({
			objects: { "r-1": shape("r-1", "filled-rect") },
			selection: selectionOf(["r-1"], textSlotPartSelection("body")),
			mode: { kind: "textEdit", draft: {} },
		} as unknown as Partial<CanvasControllerState>);

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry).map(
				(section) => section.id,
			),
		).toEqual(["fill", "text"]);
	});

	it("narrows under a pick of any kind declaring what it receives, a row's fill kept and its opacity hidden", () => {
		const state = stateOf({
			objects: { "g-1": shape("g-1", "grid") },
			selection: selectionOf(["g-1"], {
				kind: "row",
				ranges: [{ anchorId: "0", focusId: "0" }],
			}),
		});

		expect(
			getPropertyPanelSections(state, registry, partKindRegistry).map(
				(section) => [section.id, section.items.map((item) => item.type)],
			),
		).toEqual([
			["fill", ["fill"]],
			["text", ["fontSize"]],
		]);
	});

	it("keeps a custom row naming the picked kind, and drops it under a kind it does not name", () => {
		const tableRegistry = createPropertyPanelRegistry();
		tableRegistry.register("grid", [
			{ id: "text", label: "Text", items: [{ type: "fontSize" }] },
			{
				id: "insert",
				label: "Insert",
				items: [
					{
						type: "custom",
						id: "insert-rows",
						component: BadgeRow,
						pickedPartKinds: ["row"],
					},
				],
			},
		]);
		const sectionIdsUnder = (kind: string, partId: string): string[] =>
			getPropertyPanelSections(
				stateOf({
					objects: { "g-1": shape("g-1", "grid") },
					selection: selectionOf(["g-1"], {
						kind,
						ranges: [{ anchorId: partId, focusId: partId }],
					}),
				}),
				tableRegistry,
				partKindRegistry,
			).map((section) => section.id);

		expect(sectionIdsUnder("row", "0")).toEqual(["text", "insert"]);
		expect(sectionIdsUnder(TEXT_SLOT_PART_KIND, "body")).toEqual(["text"]);
	});
});

describe("getPropertyPanelSections - a connector's picked label", () => {
	const registries = createTestRegistries();
	const connectorState = (part: ObjectPartSelection | null) =>
		stateOf({
			objects: {
				c1: {
					id: "c1",
					type: "connector",
					points: [],
					...connectorLabelToState({ text: "Yes" }),
				} as unknown as ObjectState,
			},
			selection: selectionOf(["c1"], part),
		});
	const rowKeysOf = (sections: PropertyPanelSection[]): string[] =>
		sections.flatMap((section) =>
			section.items.map((item) =>
				item.type === "custom" ? item.id : item.type,
			),
		);

	it("keeps the label sections whole, dropping the line's rows", () => {
		const unpicked = getPropertyPanelSections(
			connectorState(null),
			registries.propertyPanel,
			registries.objectPartKind,
		);
		expect(rowKeysOf(unpicked)).toEqual(
			expect.arrayContaining(["strokeColor", "connector-routing"]),
		);

		const picked = getPropertyPanelSections(
			connectorState(connectorLabelPartSelection()),
			registries.propertyPanel,
			registries.objectPartKind,
		);
		expect(picked.map((section) => section.id)).toEqual([
			"text",
			"label",
			"label-border",
		]);
		expect(rowKeysOf(picked)).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textFormat",
			"label-background",
			"label-border-color",
			"label-border-width",
			"label-border-type",
		]);
	});
});
