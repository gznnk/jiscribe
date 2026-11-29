import { ConnectorFeatures } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { EllipseFeatures } from "@jiscribe/doc/model/objects/primitives/ellipse/EllipseDoc";
import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import { RectFeatures } from "@jiscribe/doc/model/objects/primitives/rect/RectDoc";
import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import type { RichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import { BODY_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/types/text/TextSlot";
import type { ObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectShapeStyleDefaultsRegistry";
import { createObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectShapeStyleDefaultsRegistry";
import type { ObjectTextStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectTextStyleDefaultsRegistry";
import { createObjectTextStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectTextStyleDefaultsRegistry";

import { TEXT_SLOT_PART_KIND } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectPartKindRegistry } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import type { TextSlots } from "../../../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createCanvasRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { createTextSlotPartRegistry } from "../../../selection/__tests__/support/textSlotPartRegistry";
import type { ObjectPartSelection } from "../../../selection/CanvasSelection";
import { createConnectorLabelTextSlotPartKind } from "../../../selection/partKinds/connectorLabelTextSlotPartKind";
import { createVertexPartKindDefinition } from "../../../selection/partKinds/vertexPartKind";
import type { StyleContext, TextEditRange } from "../../StyleEntry";
import { CONNECTOR_STYLE_TABLE } from "../../tables/connectorStyleTable";
import { coreStyleTable } from "../../tables/coreStyleTable";
import { createObjectStyleRegistry } from "../../tables/ObjectStyleRegistry";
import type { StyleIntentRegistries } from "../../walk/StyleIntentRegistries";

/**
 * A state of one built-in type, carrying only what a style walk reads: an id, the
 * type's name and the declarations its table is derived from.
 *
 * The one cast the object builders need: ObjectState is the union of the
 * built-in states, and a bag naming those few fields is none of its members.
 *
 * @param features - The type whose declarations the object claims; its `type` is the object's too
 * @param id - The object id
 * @param own - Extra fields to load onto the object (its style fields, its slots, a `type` or `features` of its own)
 */
const objectOf = (
	features: ObjectFeatures,
	id: string,
	own: Record<string, unknown> = {},
): ObjectState =>
	({ id, type: features.type, features, ...own }) as unknown as ObjectState;

/** A rect: both paint groups and the radius, so it takes all of their intents. */
export const rectOf = (
	id: string,
	own: Record<string, unknown> = {},
): ObjectState => objectOf(RectFeatures, id, own);

/** An ellipse, for a selection holding two types that both take the intent. */
export const ellipseOf = (
	id: string,
	own: Record<string, unknown> = {},
): ObjectState => objectOf(EllipseFeatures, id, own);

/**
 * A connector: stroke and the two arrowheads but no fill, so the face intents
 * pass it by.
 *
 * @param id - The object id
 * @param own - Extra fields to load onto the object; its stroke is set either way
 */
export const connectorOf = (
	id: string,
	own: Record<string, unknown> = {},
): ObjectState =>
	objectOf(ConnectorFeatures, id, { stroke: "#000000", ...own });

/** A group: no style of its own, its members answering instead. */
export const groupOf = (id: string, childIds: string[]): ObjectState =>
	objectOf(GroupFeatures, id, { childIds });

/**
 * A shape holding text slots. Its features are a rect's, so it takes the shape
 * intents as well as the text ones.
 *
 * @param id - The object id
 * @param text - Its slots, keyed by slot id; the first key is the default slot
 * @param own - Extra fields to load onto the object (its `type`, say)
 */
export const textRectOf = (
	id: string,
	text: TextSlots,
	own: Record<string, unknown> = {},
): ObjectState => rectOf(id, { text, ...own });

/** A rect's features with its text type replaced, for the types that hold a source-language body. */
export const featuresWithText = (
	text: ObjectFeatures["text"],
): ObjectFeatures => ({ ...RectFeatures, text });

/**
 * A type whose body is written in a source language, declared as one — so the
 * table built for it is the one such a type really gets, rather than a rect's
 * with an object claiming otherwise.
 */
export const SourceFeatures: ObjectFeatures = {
	...RectFeatures,
	type: "sourceRect",
	text: "source",
};

/**
 * A shape of {@link SourceFeatures}.
 *
 * @param id - The object id
 * @param text - Its slots; a source body is a plain string and takes no emphasis styling
 */
export const sourceRectOf = (id: string, text: TextSlots): ObjectState =>
	objectOf(SourceFeatures, id, { text });

/**
 * The part kinds the fixtures' picks expand through: the slot kind
 * applyObjectDefinition registers for every text-holding type, given to each
 * one the fixtures build (the slotted rects of {@link textRectOf} stand in for
 * a `features.text === "slots"` type), and the connector's own — its vertex and
 * its label's slot, the one listing nothing while the label is empty.
 */
const slotPartKindsOf = (): ObjectPartKindRegistry => {
	const registry = createTextSlotPartRegistry(
		RectFeatures.type,
		EllipseFeatures.type,
		SourceFeatures.type,
	);
	registry.register<ConnectorState>(ConnectorFeatures.type, [
		createVertexPartKindDefinition<ConnectorState>(0),
		createConnectorLabelTextSlotPartKind(createCanvasRegistries()),
	]);
	return registry;
};

/** A pick naming one text slot, the way a press on a slot stores it. */
export const slotPickOf = (slotId: string): ObjectPartSelection => ({
	kind: TEXT_SLOT_PART_KIND,
	ranges: [{ anchorId: slotId, focusId: slotId }],
});

/**
 * A state holding just what the style walk reads.
 *
 * @param selectedIds - The selection, in selection order
 * @param objects - Every object, keyed by id
 * @param part - What is picked inside the sole selected object, omitted for nothing
 */
export const stateOf = (
	selectedIds: readonly string[],
	objects: Record<string, ObjectState>,
	part: ObjectPartSelection | null = null,
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		selection: selectionOf(selectedIds, part),
		objects,
	}) as CanvasControllerState;

/**
 * A state with a shape editor open on one object's body, which a session is
 * always the sole selected one of, its slot picked below it (readOpenTextEdit).
 *
 * @param objects - Every object, keyed by id
 * @param ownerId - The object being edited, which is also the selection; its
 *   `body` slot is the one picked
 * @param draft - The body the editor holds, which the committed slot need not match
 * @param selection - What the editor has selected, omitted for an editor that has not reported one
 */
export const editingStateOf = (
	objects: Record<string, ObjectState>,
	ownerId: string,
	draft: RichText,
	selection?: { start: number; end: number },
): CanvasControllerState =>
	({
		selection: selectionOf([ownerId], slotPickOf(BODY_TEXT_SLOT_ID)),
		objects,
		mode: {
			kind: "textEdit",
			draft: { text: draft, selection },
		},
	}) as unknown as CanvasControllerState;

/**
 * The style wiring of every built-in type used by these fixtures, built the way
 * applyObjectDefinition builds it: each type's core table from its own
 * declarations, plus the table the type itself declares (the connector's label).
 *
 * @param shapeStyleDefaults - The defaults the shape `read`s resolve through; a fresh empty registry by default, so only SHAPE_STYLE_FALLBACK applies
 * @param textStyleDefaults - The defaults the slot `read`s resolve through; a fresh empty registry by default, so a field no slot sets reads as unset
 */
export const registriesOf = (
	shapeStyleDefaults: ObjectShapeStyleDefaultsRegistry = createObjectShapeStyleDefaultsRegistry(),
	textStyleDefaults: ObjectTextStyleDefaultsRegistry = createObjectTextStyleDefaultsRegistry(),
): StyleIntentRegistries => {
	const objectStyle = createObjectStyleRegistry();
	for (const features of [
		RectFeatures,
		EllipseFeatures,
		ConnectorFeatures,
		GroupFeatures,
		SourceFeatures,
	]) {
		objectStyle.register(features.type, {
			...coreStyleTable(features),
			// The connector's own declarations ride along, as they do in the real
			// wiring (applyObjectDefinition).
			...(features.type === ConnectorFeatures.type
				? CONNECTOR_STYLE_TABLE
				: {}),
		});
	}
	return {
		objectStyle,
		objectShapeStyleDefaults: shapeStyleDefaults,
		objectTextStyleDefaults: textStyleDefaults,
		objectPartKind: slotPartKindsOf(),
	};
};

/**
 * The context one entry is called with, outside any walk.
 *
 * @param overrides - What this case cares about; the rest is a selected target, empty defaults registries, the slot kind on rect and no open editor
 */
export const contextOf = (
	overrides: Partial<StyleContext> = {},
): StyleContext => ({
	selected: true,
	shapeStyleDefaults: createObjectShapeStyleDefaultsRegistry(),
	textStyleDefaults: createObjectTextStyleDefaultsRegistry(),
	objectPartKind: slotPartKindsOf(),
	textEditRange: null,
	...overrides,
});

/**
 * A range naming the body slot of one object, as the walks hand it to an entry.
 *
 * @param objectId - The object being edited
 * @param start - First selected offset, in UTF-16 code units
 * @param end - First offset past the selection
 * @param slotId - The slot being edited; the single-body id by default
 */
export const rangeOf = (
	objectId: string,
	start: number,
	end: number,
	slotId = BODY_TEXT_SLOT_ID,
): TextEditRange => ({ objectId, textSlotId: slotId, start, end });
