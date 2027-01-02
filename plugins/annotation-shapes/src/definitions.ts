import type { ObjectTypeDefinition } from "@jiscribe/canvas-sdk";
import {
	createFrameObjectDefinition,
	createTypeStencils,
} from "@jiscribe/canvas-sdk";

import {
	CalloutTailTipControl,
	GroupMarkerTipControl,
	handleCalloutTailTip,
	handleGroupMarkerDirection,
	handleGroupMarkerTip,
} from "./controls";
import {
	braceDocDefinition,
	bracketDocDefinition,
	bracketWithStemDocDefinition,
	calloutDocDefinition,
	noteDocDefinition,
} from "./doc";
import { Brace } from "./presentation/Brace";
import { Bracket } from "./presentation/Bracket";
import { BracketWithStem } from "./presentation/BracketWithStem";
import { Callout, calloutGeometryKey } from "./presentation/Callout";
import { Note } from "./presentation/Note";
import {
	calcGroupMarkerConnectPoints,
	calcGroupMarkerTextRegion,
	calcGroupMarkerVisualBounds,
	groupMarkerGeometryKey,
} from "./presentation/shared";
import type { BraceDoc } from "./schema/brace/BraceDoc";
import type { BracketDoc } from "./schema/bracket/BracketDoc";
import type { BracketWithStemDoc } from "./schema/bracketWithStem/BracketWithStemDoc";
import type { CalloutDoc } from "./schema/callout/CalloutDoc";
import { isCalloutTail } from "./schema/callout/CalloutDoc";
import type { NoteDoc } from "./schema/note/NoteDoc";
import {
	calcCalloutTextRegion,
	calcNoteTextRegion,
} from "./schema/textRegions";
import type { BraceState } from "./state/brace/BraceState";
import type { BracketState } from "./state/bracket/BracketState";
import type { BracketWithStemState } from "./state/bracketWithStem/BracketWithStemState";
import type { CalloutState } from "./state/callout/CalloutState";
import type { NoteState } from "./state/note/NoteState";
import {
	isValidGroupMarkerDirection,
	isValidGroupMarkerTipFields,
} from "./state/shared/isValidGroupMarkerFields";
import { BraceIcon } from "./stencil/BraceIcon";
import { BracketIcon } from "./stencil/BracketIcon";
import { BracketWithStemIcon } from "./stencil/BracketWithStemIcon";
import { CalloutIcon } from "./stencil/CalloutIcon";
import { NoteIcon } from "./stencil/NoteIcon";
import {
	GROUP_MARKER_DIRECTION_STYLE_ENTRIES,
	GROUP_MARKER_TIP_STYLE_ENTRIES,
} from "./style/groupMarkerStyleEntries";

/**
 * The label hangs off the tip, outside the geometry box, so these `"label"`
 * types place it themselves: `textRegion` and `visualBounds` together, the
 * latter being what keeps zoom-to-fit and the export viewBox from cropping it. `outline`
 * stays undeclared on all three group markers: the box is the marker band itself, so the
 * default bounding-box outline is already the shape's extent. The one place a
 * connector should really land is the tip, so all three declare it as an
 * `extraConnectPoints` anchor (`"tip"`), paired with the `geometryKey` that keeps
 * such a connector live while the tip is dragged. `menu` likewise stays derived
 * from the features: the tip handle covers both `direction` and `tipPosition`,
 * so neither needs a section (they stay reachable through `onStyleIntent`
 * via the type's own style table, GROUP_MARKER_TIP_STYLE_ENTRIES).
 */
export const braceDefinition: ObjectTypeDefinition<BraceDoc, BraceState> =
	createFrameObjectDefinition<BraceDoc, BraceState>({
		doc: braceDocDefinition,
		isExtraStateValid: isValidGroupMarkerTipFields,
		component: Brace,
		visualBounds: calcGroupMarkerVisualBounds,
		extraConnectPoints: calcGroupMarkerConnectPoints,
		geometryKey: groupMarkerGeometryKey,
		textRegion: calcGroupMarkerTextRegion,
		selectionControls: [
			{
				name: "tip",
				Component: GroupMarkerTipControl,
				handle: handleGroupMarkerTip,
			},
		],
		styleEntries: GROUP_MARKER_TIP_STYLE_ENTRIES,
		/**
		 * One stencil, not one per direction: drag-drawing already picks the axis from
		 * the drawn proportions (createGroupMarkerObjectFactory), so four palette entries would be
		 * four ways to reach the same shape.
		 */
		stencils: createTypeStencils({
			objectType: "brace",
			label: { en: "Brace", ja: "波括弧" },
			icon: BraceIcon,
		}),
	});

/**
 * Same as the brace, except that the tip does not move: the handle only ever
 * re-attaches the bracket to another edge (handleGroupMarkerDirection), and
 * `tipPosition` is in neither its doc nor its style table: the bracket's doc definition
 * leaves it out of `extraKeys`, so one written onto a bracket doc is refused by
 * doc-ops and dropped by the mapper rather than travelling as dead state.
 */
export const bracketDefinition: ObjectTypeDefinition<BracketDoc, BracketState> =
	createFrameObjectDefinition<BracketDoc, BracketState>({
		doc: bracketDocDefinition,
		isExtraStateValid: isValidGroupMarkerDirection,
		component: Bracket,
		visualBounds: calcGroupMarkerVisualBounds,
		extraConnectPoints: calcGroupMarkerConnectPoints,
		geometryKey: groupMarkerGeometryKey,
		textRegion: calcGroupMarkerTextRegion,
		selectionControls: [
			{
				name: "tip",
				Component: GroupMarkerTipControl,
				handle: handleGroupMarkerDirection,
			},
		],
		styleEntries: GROUP_MARKER_DIRECTION_STYLE_ENTRIES,
		/** One stencil; the drawn proportions pick the axis (createGroupMarkerObjectFactory). */
		stencils: createTypeStencils({
			objectType: "bracket",
			label: { en: "Bracket", ja: "角括弧" },
			icon: BracketIcon,
		}),
	});

/** Same as the brace, with the stem's end standing in for the brace's cusp. */
export const bracketWithStemDefinition: ObjectTypeDefinition<
	BracketWithStemDoc,
	BracketWithStemState
> = createFrameObjectDefinition<BracketWithStemDoc, BracketWithStemState>({
	doc: bracketWithStemDocDefinition,
	isExtraStateValid: isValidGroupMarkerTipFields,
	component: BracketWithStem,
	visualBounds: calcGroupMarkerVisualBounds,
	extraConnectPoints: calcGroupMarkerConnectPoints,
	geometryKey: groupMarkerGeometryKey,
	textRegion: calcGroupMarkerTextRegion,
	selectionControls: [
		{
			name: "tip",
			Component: GroupMarkerTipControl,
			handle: handleGroupMarkerTip,
		},
	],
	styleEntries: GROUP_MARKER_TIP_STYLE_ENTRIES,
	/** One stencil; the drawn proportions pick the axis (createGroupMarkerObjectFactory). */
	stencils: createTypeStencils({
		objectType: "bracketWithStem",
		label: { en: "Bracket with stem", ja: "角括弧（枝つき）" },
		icon: BracketWithStemIcon,
	}),
});

/**
 * Its `geometryKey` covers the outline rather than a connect point: the tail tip
 * handle moves the silhouette while every frame field stands still, so without it
 * a connector attached to the callout keeps the endpoints it resolved before the
 * drag. Text
 * goes inside the bubble body as it does in the note, so there is no label
 * outside the box and no `visualBounds` to widen.
 */
export const calloutDefinition: ObjectTypeDefinition<CalloutDoc, CalloutState> =
	createFrameObjectDefinition<CalloutDoc, CalloutState>({
		doc: calloutDocDefinition,
		isExtraStateValid: (state) =>
			state.tail === undefined || isCalloutTail(state.tail),
		component: Callout,
		geometryKey: calloutGeometryKey,
		textRegion: calcCalloutTextRegion,
		selectionControls: [
			{
				name: "tailTip",
				Component: CalloutTailTipControl,
				handle: handleCalloutTailTip,
			},
		],
		stencils: createTypeStencils({
			objectType: "callout",
			label: { en: "Callout", ja: "吹き出し" },
			icon: CalloutIcon,
		}),
	});

/**
 * Like the callout, and unlike the group markers, the note takes its text inside
 * the box, so there is no label hanging outside it and no `visualBounds` to
 * widen.
 */
export const noteDefinition: ObjectTypeDefinition<NoteDoc, NoteState> =
	createFrameObjectDefinition<NoteDoc, NoteState>({
		doc: noteDocDefinition,
		component: Note,
		textRegion: calcNoteTextRegion,
		stencils: createTypeStencils({
			objectType: "note",
			label: { en: "Note", ja: "ノート" },
			icon: NoteIcon,
		}),
	});
