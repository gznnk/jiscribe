import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "../../model/objects/connector/ConnectorDoc";
import {
	isRichText,
	type RichText,
} from "../../model/objects/types/text/RichText";
import { isTextRows } from "../../model/objects/types/text/TextSlot";
import { isSingleBodyText } from "../../model/objects/types/text/TextType";
import { type DocDefinitions } from "../../plugin/DocDefinitions";
import { isConnectorObject } from "../../rules/connector/isConnectorObject";
import {
	isEmptyRichText,
	richTextToPlain,
} from "../../rules/text/rich/richText";
import { DocOperationError } from "../errors";

/** Slot objects of a `text: "slots"` doc, keyed by slot id. */
export const readTextSlots = (
	object: ObjectRecord,
): Record<string, unknown> | null => {
	const slots = object.text;
	return typeof slots === "object" && slots !== null
		? (slots as Record<string, unknown>)
		: null;
};

/**
 * Which slot of a keyed type an op works on: the one named, or the object's only
 * slot when `slot` is omitted.
 *
 * @param action - The verb the failure message reads with
 */
export const requireTextSlotId = (
	object: ObjectRecord,
	id: string,
	textSlotIds: readonly string[],
	slot: string | undefined,
	action: string,
): string => {
	const targetSlotId =
		slot ?? (textSlotIds.length === 1 ? textSlotIds[0] : undefined);
	if (targetSlotId === undefined || !textSlotIds.includes(targetSlotId)) {
		throw new DocOperationError(
			`${id} ("${object.type}") needs the slot to ${action}: ${textSlotIds.join(" / ")}`,
		);
	}
	return targetSlotId;
};

/**
 * The text slot id a connector answers to, checked: the label's, whether named
 * or omitted. A connector has no other slot, so any other name is refused rather
 * than read past.
 *
 * @param action - The verb the failure message reads with
 */
export const requireConnectorLabelSlot = (
	id: string,
	slot: string | undefined,
	action: "write" | "style" | "read",
): void => {
	if (slot !== undefined && slot !== CONNECTOR_LABEL_TEXT_SLOT_ID) {
		throw new DocOperationError(
			`${id} is a connector, whose only text is its label: omit slot or pass "${CONNECTOR_LABEL_TEXT_SLOT_ID}" to ${action} it`,
		);
	}
};

/** A connector's label text, styling dropped; "" for a connector carrying no label. */
export const readConnectorLabelText = (object: ObjectRecord): string =>
	readTextField(object.label);

/**
 * The characters the `text` field of an object or of one of its slots holds, styling
 * dropped: a row-partitioned slot reads as its rows joined by newlines, which is the form
 * {@link setText} takes them back in. A record holding no readable text reads as "".
 */
export const readTextField = (record: unknown): string => {
	const content =
		typeof record === "object" && record !== null
			? (record as Record<string, unknown>).text
			: undefined;
	return isTextRows(content)
		? content.map(richTextToPlain).join("\n")
		: richTextToPlain(isRichText(content) ? content : "");
};

/**
 * Store a single body the way the canvas saves it (mapTextStateToDoc): a body
 * holding no character is no `text` key at all, the body's typography staying
 * where it is.
 *
 * @param object - An object of a single-body type, mutated in place
 * @param content - The new body; `""`, `[]` and runs holding no character all
 *   remove the key
 */
export const writeBodyText = (
	object: ObjectRecord,
	content: RichText,
): void => {
	if (isEmptyRichText(content)) {
		delete object.text;
		return;
	}
	object.text = content;
};

/**
 * A new object of a single-body type, spelled the way the canvas saves it: one whose
 * body holds no character comes back as a copy without the `text` key (see
 * {@link writeBodyText}), any other as itself. A copy rather than `delete`, so an
 * object just built keeps the fast shape V8 gave it.
 *
 * @param object - An object of a single-body type that nothing else holds yet
 */
export const omitEmptyBodyText = (object: ObjectRecord): ObjectRecord => {
	if (!isRichText(object.text) || !isEmptyRichText(object.text)) {
		return object;
	}
	const { text: _emptyText, ...withoutText } = object;
	return withoutText as ObjectRecord;
};

/**
 * The plain characters of one object's text, or null for a type holding none — the rule
 * `listObjects` summarizes text by, sharing {@link getText}'s reading of every form.
 *
 * @param object - Any doc object; a slotted type reads as all of its slots joined by
 *   newlines, there being no slot to single out where nothing named one
 * @param definitions - Type table `features.text` is read from
 * @returns The characters, or null for a type declaring no text at all
 */
export const readObjectText = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): string | null => {
	if (isConnectorObject(object)) {
		return readConnectorLabelText(object);
	}
	const textType = definitions.get(object.type)?.features.text;
	if (isSingleBodyText(textType)) {
		return readTextField(object);
	}
	if (textType !== "slots") {
		return null;
	}
	const slots = readTextSlots(object);
	return slots === null
		? ""
		: Object.values(slots).map(readTextField).join("\n");
};
