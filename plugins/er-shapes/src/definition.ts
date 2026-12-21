import type {
	ConnectionAnchorSpec,
	ConnectionAnchors,
	ObjectTextEditLineBreaksResolver,
	ObjectTextEditOverflowResolver,
	ObjectTransformHandles,
	ObjectTypeDefinition,
	PropertyPanelSection,
	SelectionControlDefinition,
} from "@jiscribe/canvas-sdk";
import {
	createDefaultPropertyPanel,
	createFrameBehavior,
	createTextSlotPartKindDefinition,
} from "@jiscribe/canvas-sdk";

import { appendErEntityColumnOnTab } from "./columns/appendErEntityColumnOnTab";
import { ErEntityColumnGripControl } from "./controls/ErEntityColumnGripControl";
import { CONNECTION_ANCHOR_OFFSET_PAST_GRIPS } from "./controls/ErEntityGrip";
import { ErEntityLaneGripControl } from "./controls/ErEntityLaneGripControl";
import { ErEntitySlotBoundaryControl } from "./controls/ErEntitySlotBoundaryControl";
import { ErEntityTrailingEdgeControl } from "./controls/ErEntityTrailingEdgeControl";
import { handleErEntityColumnGrip } from "./controls/handleErEntityColumnGrip";
import { handleErEntityLaneGrip } from "./controls/handleErEntityLaneGrip";
import { handleErEntitySlotBoundary } from "./controls/handleErEntitySlotBoundary";
import { handleErEntityTrailingEdge } from "./controls/handleErEntityTrailingEdge";
import { erEntityDocDefinition } from "./doc";
import { ErEntityColumnMenu } from "./menu/ErEntityColumnMenu";
import { ER_ENTITY_INSERT_PICKED_PART_KINDS } from "./menu/readOfferedErEntityInsertCommands";
import { collectErEntityTextSlotRange } from "./parts/collectErEntityTextSlotRange";
import { ER_ENTITY_COLUMN_PART_DEFINITION } from "./parts/erEntityColumnPartKind";
import { ER_ENTITY_LANE_PART_DEFINITION } from "./parts/erEntityLanePartKind";
import { calcErEntityConnectPoints } from "./presentation/calcErEntityConnectPoints";
import {
	calcErEntityTextSlotRegion,
	calcErEntityTextSlotRegions,
} from "./presentation/calcErEntityTextSlotRegions";
import { ErEntityBox } from "./presentation/ErEntityBox";
import { erEntityGeometryKey } from "./presentation/erEntityGeometryKey";
import { ErEntityColumnProperty } from "./propertyPanel/ErEntityColumnProperty";
import {
	erEntityColumnConnectPointId,
	countErEntityColumns,
} from "./schema/erEntityColumnIds";
import { ER_ENTITY_NAME_TEXT_SLOT_ID } from "./schema/ErEntityDoc";
import type { ErEntityDoc } from "./schema/ErEntityDoc";
import { clearErEntityTextSlots } from "./state/clearErEntityTextSlots";
import { erEntityToDoc, erEntityToState } from "./state/ErEntityMapper";
import type { ErEntityState } from "./state/ErEntityState";
import { reconcileErEntityBox } from "./state/reconcileErEntityBox";
import { isValidErEntityState } from "./state/validateErEntityState";
import { ErEntityStencils } from "./stencil/ErEntityStencils";

/**
 * The title band is sized from its own text (calcErEntityLayout), so the editor
 * may grow with the draft; a column slot is one row tall and scrolls, or it
 * would spill over the row below.
 */
const resolveErEntityTextEditOverflow: ObjectTextEditOverflowResolver = (
	slotId,
) => (slotId === ER_ENTITY_NAME_TEXT_SLOT_ID ? "grow" : "scroll");

/**
 * A column slot is one row tall (calcErEntityRowHeight), with no room for a
 * second line; the title band is sized from its text (calcErEntityLayout).
 */
const resolveErEntityTextEditLineBreaks: ObjectTextEditLineBreaksResolver = (
	slotId,
) => (slotId === ER_ENTITY_NAME_TEXT_SLOT_ID ? "allow" : "reject");

/**
 * The left and right handles alone: the height is derived from the columns, and
 * a width the handles write is spread over the name and the type by their px
 * (reconcileErEntityBox). Declared at module scope because the registry memoizes
 * on the declaration itself.
 */
const ER_ENTITY_TRANSFORM_HANDLES: ObjectTransformHandles = {
	resize: "width",
};

/**
 * The column grips, the lane grips, the slot boundaries and the trailing edge,
 * all drawn over the selection outline and under the core handles, declared in
 * this order so the strips take the press over the grips. The outline
 * is sized in world units and the grips on screen, so far enough zoomed in the
 * outline reaches the grips' bars, which then stay drawn on top of it.
 *
 * The slot boundaries are two strips (key / name and name / type) under the
 * title band, each shown by a dashed guide; a drag resizes the slot left of the boundary and the box with it,
 * or with Shift held trades between the two slots (handleErEntitySlotBoundary),
 * writing the px of the slots that moved.
 *
 * The trailing edge is a strip down the right edge under the title band, with no
 * guide; a drag resizes the type column alone and the box with it
 * (handleErEntityTrailingEdge), the right width handle keeping its middle.
 *
 * The grips are thin bars standing clear of the entity: the column grips line
 * the rows down the left edge, the lane grips the key, name and type lanes
 * across the top edge above the title band. Both write the
 * pick and nothing else, so a click on one is never a document change; the left
 * width handle keeps the press where it overlaps a column grip.
 */
const ER_ENTITY_SELECTION_CONTROLS: SelectionControlDefinition<ErEntityState>[] =
	[
		{
			name: "columnGrip",
			layer: "belowHandles",
			events: ["click"],
			Component: ErEntityColumnGripControl,
			handle: handleErEntityColumnGrip,
		},
		{
			name: "laneGrip",
			layer: "belowHandles",
			events: ["click"],
			Component: ErEntityLaneGripControl,
			handle: handleErEntityLaneGrip,
		},
		{
			name: "slotBoundary",
			layer: "belowHandles",
			Component: ErEntitySlotBoundaryControl,
			handle: handleErEntitySlotBoundary,
		},
		{
			name: "trailingEdge",
			layer: "belowHandles",
			Component: ErEntityTrailingEdgeControl,
			handle: handleErEntityTrailingEdge,
		},
	];

/** An anchor the entity does not offer (see calcErEntityConnectionAnchors). */
const ER_ENTITY_HIDDEN_ANCHOR: ConnectionAnchorSpec = { hidden: true };

/** What an entity of no columns changes about its anchors: nothing, its left and right midpoints being the only points on those edges. */
const ER_ENTITY_NO_COLUMN_ANCHORS: ConnectionAnchors = {};

/**
 * While the entity has a column, the left and right edge midpoints are not
 * offered: every row already offers a point of its own on both edges
 * (calcErEntityConnectPoints), and the midpoint would sit on one of them, a
 * second dot meaning "this row" or "the entity" depending on which one the drop
 * lands nearer. A connector a doc attaches there still draws. Each column's left
 * point is pushed out past its row's grip, which it would otherwise sit on, and
 * the top midpoint past the lane grips, as a table's top and left midpoints are.
 * An entity of no columns draws no grips and offers its midpoints as any box
 * does.
 */
const calcErEntityConnectionAnchors = (
	state: ErEntityState,
): ConnectionAnchors => {
	const columnCount = countErEntityColumns(state.text);
	if (columnCount === 0) {
		return ER_ENTITY_NO_COLUMN_ANCHORS;
	}
	const pastGrips = { offset: CONNECTION_ANCHOR_OFFSET_PAST_GRIPS };
	const anchors: Record<string, ConnectionAnchorSpec> = {
		leftCenter: ER_ENTITY_HIDDEN_ANCHOR,
		rightCenter: ER_ENTITY_HIDDEN_ANCHOR,
		topCenter: pastGrips,
	};
	for (let columnIndex = 0; columnIndex < columnCount; columnIndex++) {
		anchors[erEntityColumnConnectPointId(columnIndex, "left")] = pastGrips;
	}
	return anchors;
};

/** Id of the column section of the sidebar and the menu, and of the custom item each holds. */
const ER_ENTITY_COLUMN_SECTION_ID = "erEntity-column";

/** The sections the features derive, and a column section after them. */
const ER_ENTITY_PROPERTY_PANEL: PropertyPanelSection[] = [
	...createDefaultPropertyPanel(erEntityDocDefinition.features),
	{
		id: ER_ENTITY_COLUMN_SECTION_ID,
		label: { en: "Column", ja: "カラム" },
		items: [
			{
				type: "custom",
				id: ER_ENTITY_COLUMN_SECTION_ID,
				component: ErEntityColumnProperty,
				pickedPartKinds: ER_ENTITY_INSERT_PICKED_PART_KINDS,
			},
		],
	},
];

/**
 * `createFrameObjectDefinition` is not used here for the reason its doc half is
 * not (see ./doc): it is built around a stored box. The mapper and the content
 * resizer replace it.
 *
 * Every text is a text slot placed by the `"textSlot"` part kind's `regions`
 * (calcErEntityTextSlotRegions), which is what gives each key, name and type its
 * own click, double click and Tab stop; a Shift range of slots is the rectangle
 * its two ends span, the title a full-width row above the columns
 * (collectErEntityTextSlotRange), and the arrows step or widen a slot pick
 * (ER_ENTITY_TEXT_SLOT_SELECTION_COMMANDS). A whole column is a part of its own kind
 * (ER_ENTITY_COLUMN_PART_DEFINITION), picked by its grip — several with Shift
 * or Ctrl / Meta, or Shift+Up / Down — and removed by Delete, where Delete over
 * picked slots only empties them (clearErEntityTextSlots). A whole lane — key,
 * name or type down every row — is a part too (ER_ENTITY_LANE_PART_DEFINITION),
 * picked by its grip above the title band; Delete empties it, the lanes being
 * fixed. Tab in the editor off the last slot appends a column
 * (appendErEntityColumnOnTab).
 * The column connect points (calcErEntityConnectPoints) are re-resolved by
 * `geometryKey` when a row is added, removed or changes its pitch.
 *
 * A text style lands where the pick says: on the picked slots, on the picked
 * columns' three slots each, on the picked lanes' slot in every row, or on every
 * slot when the entity itself is selected.
 * What a slot leaves unset resolves through its role
 * (readErEntityTextSlotStyleDefaults). The column section offers the insertions
 * (readOfferedErEntityInsertCommands); there is no delete button.
 */
export const erEntityDefinition: ObjectTypeDefinition<
	ErEntityDoc,
	ErEntityState
> = {
	...erEntityDocDefinition,
	mapper: { toDoc: erEntityToDoc, toState: erEntityToState },
	stateValidator: isValidErEntityState,
	contentResizer: (state) => reconcileErEntityBox(state as ErEntityState),
	component: ErEntityBox,
	extraConnectPoints: (state) =>
		calcErEntityConnectPoints(state as ErEntityState),
	connectionAnchors: calcErEntityConnectionAnchors,
	geometryKey: (state) => erEntityGeometryKey(state as ErEntityState),
	textEditOverflow: resolveErEntityTextEditOverflow,
	textEditLineBreaks: resolveErEntityTextEditLineBreaks,
	behavior: createFrameBehavior<ErEntityState>(),
	selectionControls: ER_ENTITY_SELECTION_CONTROLS,
	partKinds: [
		ER_ENTITY_COLUMN_PART_DEFINITION,
		ER_ENTITY_LANE_PART_DEFINITION,
		{
			...createTextSlotPartKindDefinition<ErEntityState>({
				regions: calcErEntityTextSlotRegions,
			}),
			// Declared beside `regions` (placeTextSlotRegions takes both), so a slot
			// asked for alone is placed without placing every other.
			region: calcErEntityTextSlotRegion,
			range: collectErEntityTextSlotRange,
			delete: (object, slotIds) => {
				const clearedEntity = clearErEntityTextSlots(object, slotIds);
				return clearedEntity === null ? null : { object: clearedEntity };
			},
			extend: appendErEntityColumnOnTab,
		},
	],
	transformHandles: ER_ENTITY_TRANSFORM_HANDLES,
	stencils: ErEntityStencils,
	menu: [
		{
			id: "style",
			items: [
				{ type: "backgroundColor" },
				{ type: "borderColor" },
				{ type: "borderStyle", radius: false },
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
			id: "column",
			items: [
				{
					type: "custom",
					id: ER_ENTITY_COLUMN_SECTION_ID,
					component: ErEntityColumnMenu,
					pickedPartKinds: ER_ENTITY_INSERT_PICKED_PART_KINDS,
				},
			],
		},
	],
	propertyPanel: ER_ENTITY_PROPERTY_PANEL,
};
