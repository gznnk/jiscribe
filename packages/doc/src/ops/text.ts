import { isObject } from "@jiscribe/basic-validators";

import { DocOperationError, TextKeptInOwnFieldsError } from "./errors";
import { batchItemError } from "./utils/batchErrors";
import type { ObjectLocation } from "./utils/objectAccess";
import {
	locateObjects,
	requireLocatedObject,
	requireObject,
} from "./utils/objectAccess";
import {
	readConnectorLabelText,
	requireConnectorLabelSlot,
	readTextSlots,
	readTextField,
	requireTextSlotId,
	writeBodyText,
} from "./utils/textFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import type { ParagraphDoc } from "../model/objects/primitives/ParagraphDoc";
import { ParagraphFeatures } from "../model/objects/primitives/ParagraphDoc";
import { TEXT_INLINE_STYLE_KEYS } from "../model/objects/types/text/InlineTextStyle";
import type { RichText } from "../model/objects/types/text/RichText";
import {
	isRichText,
	PARAGRAPH_TEXT_RUN_KEYS,
} from "../model/objects/types/text/RichText";
import type { TextRunStyleChange } from "../model/objects/types/text/TextRunMarks";
import {
	TEXT_RUN_MARK_KEYS,
	TEXT_RUN_STYLE_KEYS,
} from "../model/objects/types/text/TextRunMarks";
import { isTextRows } from "../model/objects/types/text/TextSlot";
import type { TextType } from "../model/objects/types/text/TextType";
import { isSingleBodyText } from "../model/objects/types/text/TextType";
import { pickDefined } from "../model/objects/utils/pickDefined";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import {
	remapRichText,
	styleRichTextMatches,
} from "../rules/text/rich/richText";
import type { RichTextMatch } from "../rules/text/rich/richText";
import {
	readTextSlotContent,
	writeTextSlotContent,
} from "../rules/text/slot/textSlotContent";
import { findTextRunStyleProblem } from "../validators/fieldGroups/findTextRunStyleProblem";

/**
 * The new text for a body that may be styled per range: the characters the
 * rewrite left in place keep the styling they had (remapRichText), the way an
 * edit in the canvas does. A body that was never styled stays the plain string
 * it is.
 */
const rewriteBody = (previous: unknown, text: string): RichText =>
	isRichText(previous) ? remapRichText(previous, text) : text;

/**
 * Set a connector's label text, keeping the styling of the characters the rewrite
 * left in place as a body does (rewriteBody); an empty string drops the label
 * entirely.
 */
const setConnectorLabelText = (object: ObjectRecord, text: string): void => {
	if (text === "") {
		delete object.label;
		return;
	}
	const label = object.label;
	if (isObject(label)) {
		label.text = rewriteBody(label.text, text);
		return;
	}
	object.label = { text };
};

/**
 * The refusal for a `"slots"` type whose doc has no `text` map: its text lives in
 * properties of its own (a table's `cells`), which the text ops do not reach.
 *
 * @param action - The verb the refused op performs, as it reads after "to be"
 */
const textKeptInOwnPropertiesError = (
	object: ObjectRecord,
	id: string,
	action: "set" | "read" | "styled",
): TextKeptInOwnFieldsError =>
	new TextKeptInOwnFieldsError(
		`${id} ("${object.type}") holds no text under \`text\` to be ${action}: this type keeps its texts in fields of its own, which the text ops do not reach`,
		id,
		object.type,
	);

/**
 * Where one rewrite will be written, resolved while nothing has been mutated yet.
 * The new content is built at write time rather than here, so two rewrites of the
 * same object stack the way two separate calls would.
 */
type TextWrite =
	| {
			kind: "connectorLabel";
			/** The connector whose label the text becomes. */
			connector: ObjectRecord;
			/** The text to write; empty drops the label. */
			text: string;
	  }
	| {
			kind: "body";
			/** The object whose own `text` field is rewritten. */
			object: ObjectRecord;
			/** The text to write. */
			text: string;
			/**
			 * Whether the body may keep the styling of the characters the rewrite
			 * left in place; false for a source body, which is a plain string
			 * (SourceTextStyleDoc), and for a paragraph of code, which shows none.
			 */
			keepsRunStyle: boolean;
	  }
	| {
			kind: "slot";
			/** The slot record whose `text` field is rewritten. */
			slot: Record<string, unknown>;
			/** The text to write. */
			text: string;
	  };

/** Whether an object is a paragraph of code, which shows its text plain whatever its runs carry. */
const isCodeParagraph = (object: ObjectRecord): boolean =>
	object.type === ParagraphFeatures.type &&
	(object as ParagraphDoc).kind === "code";

/** Resolve where one object's text lives, failing before any of it is written. */
const planTextWrite = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	id: string,
	text: string,
	slot: string | undefined,
	definitions: DocDefinitions,
): TextWrite => {
	const { object } = requireLocatedObject(locatedObjects, id);
	if (isConnectorObject(object)) {
		requireConnectorLabelSlot(id, slot, "write");
		return { kind: "connectorLabel", connector: object, text };
	}

	const textType = definitions.get(object.type)?.features.text;
	if (isSingleBodyText(textType)) {
		return {
			kind: "body",
			object,
			text,
			keepsRunStyle: textType !== "source" && !isCodeParagraph(object),
		};
	}
	if (textType !== "slots") {
		throw new DocOperationError(
			`${id} ("${object.type}") holds no text that can be set`,
		);
	}

	const slots = readTextSlots(object);
	if (slots === null) {
		throw textKeptInOwnPropertiesError(object, id, "set");
	}
	const textSlotIds = Object.keys(slots);
	if (textSlotIds.length === 0) {
		throw new DocOperationError(`${id} ("${object.type}") has no text slot`);
	}
	return {
		kind: "slot",
		slot: slots[
			requireTextSlotId(object, id, textSlotIds, slot, "write")
		] as Record<string, unknown>,
		text,
	};
};

/** Carry out a planned rewrite, reading the current content to keep its styling. */
const applyTextWrite = (write: TextWrite): void => {
	if (write.kind === "connectorLabel") {
		setConnectorLabelText(write.connector, write.text);
		return;
	}
	if (write.kind === "body") {
		writeBodyText(
			write.object,
			write.keepsRunStyle
				? rewriteBody(write.object.text, write.text)
				: write.text,
		);
		return;
	}
	const { slot } = write;
	// Only the type's own validator holds a slot's content to a TextSlotContent,
	// so a slot holding anything else reads as an empty body and takes the new
	// text as one body.
	const previous =
		isRichText(slot.text) || isTextRows(slot.text) ? slot.text : "";
	slot.text = writeTextSlotContent(
		previous,
		remapRichText(readTextSlotContent(previous), write.text),
	);
};

/**
 * Rewrite one object's text, mutating `doc` in place.
 *
 * What "text" means follows the type: a single-body shape takes the string as it is, a
 * slotted shape rewrites one named slot, and a connector's text is its label. An empty
 * string leaves a single body with no `text` field, and removes a connector's label
 * rather than leaving a blank one.
 *
 * @param doc - Mutated in place
 * @param id - Id of the object to retext; must exist in the root tree
 * @param text - The new text. Newlines are kept for a single body and split into one row
 *   each for a slot that holds rows, which "" empties to `[]`. Styling applied to parts
 *   of the old text survives on the characters the rewrite kept (see
 *   {@link rewriteBody}); a `text: "source"` body carries none and a paragraph of code
 *   shows none, so both take the characters as they are
 * @param slot - Which slot to write, for a slotted type only. `undefined` is allowed when
 *   the object has exactly one slot; the slot must already exist, since its content shape
 *   (one string or a list of rows) is not inferable for a slot that is absent. On a
 *   connector only `undefined` or `"label"` is accepted
 * @param definitions - Type table `features.text` is read from
 * @throws {@link DocOperationError} when the id is missing, when the type holds no text at
 *   all, when `slot` is absent/unknown on a slotted type — the message lists the slots
 *   the object actually has — or when `slot` names anything but the label on a connector
 */
export const setText = (
	doc: CanvasDoc,
	id: string,
	text: string,
	slot: string | undefined,
	definitions: DocDefinitions,
): void => {
	applyTextWrite(
		planTextWrite(
			locateObjects(doc, new Set([id]), definitions),
			id,
			text,
			slot,
			definitions,
		),
	);
};

/** One object's new text in a {@link setTexts} call. */
export type SetTextEntry = {
	/** Id of the object to retext; must exist in the root tree. */
	id: string;
	/** The new text, read exactly as {@link setText} reads it. */
	text: string;
	/** Which slot to write, for a slotted type only; see {@link setText}. */
	slot?: string;
};

/**
 * Rewrite the text of several objects in one call, mutating `doc` in place.
 *
 * Every entry is resolved before any of them is written, so a call that throws leaves the
 * document exactly as it was — the point of using this over a loop of {@link setText},
 * which would stop half way through with the earlier rewrites already applied.
 *
 * @param doc - Mutated in place
 * @param entries - One entry per object, written in the order given; an empty array is a
 *   no-op. An id may appear more than once, and each entry rewrites what the one before
 *   it left, so the last text wins and styling survives across them exactly as it does
 *   across separate {@link setText} calls
 * @param definitions - Type table `features.text` is read from
 * @throws {@link DocOperationError} for any reason {@link setText} throws for, with the
 *   offending entry named as `entries[i] (id)` and the document still untouched
 */
export const setTexts = (
	doc: CanvasDoc,
	entries: readonly SetTextEntry[],
	definitions: DocDefinitions,
): void => {
	const locatedObjects = locateObjects(
		doc,
		new Set(entries.map(({ id }) => id)),
		definitions,
	);
	const writes = entries.map((entry, index) => {
		try {
			return planTextWrite(
				locatedObjects,
				entry.id,
				entry.text,
				entry.slot,
				definitions,
			);
		} catch (error) {
			throw batchItemError("entries", index, entry.id, error);
		}
	});
	for (const write of writes) {
		applyTextWrite(write);
	}
};

/**
 * Read one object's text back as plain characters, the counterpart of {@link setText}:
 * what it returns is what `setText` would take to write the same text again.
 *
 * Styling is dropped — a body styled in parts reads as its characters alone — and what
 * "text" means follows the type exactly as it does when writing: a shape's single body,
 * one named slot, or a connector's label.
 *
 * @param doc - Searched but not modified
 * @param id - Id of the object to read; must exist in the root tree
 * @param slot - Which slot to read, for a slotted type only. `undefined` is allowed when
 *   the object has exactly one slot, as in {@link setText}; on a connector only `undefined`
 *   or `"label"` is accepted
 * @param definitions - Type table `features.text` is read from
 * @returns The characters: the rows of a row-partitioned slot joined by "\n", and "" for a
 *   connector carrying no label
 * @throws {@link DocOperationError} when the id is missing, when the type holds no text at
 *   all, when `slot` is absent/unknown on a slotted type — the message lists the slots
 *   the object actually has — or when `slot` names anything but the label on a connector
 */
export const getText = (
	doc: CanvasDoc,
	id: string,
	slot: string | undefined,
	definitions: DocDefinitions,
): string => {
	const { object } = requireObject(doc, id, definitions);
	if (isConnectorObject(object)) {
		requireConnectorLabelSlot(id, slot, "read");
		return readConnectorLabelText(object);
	}

	const textType = definitions.get(object.type)?.features.text;
	if (isSingleBodyText(textType)) {
		return readTextField(object);
	}
	if (textType !== "slots") {
		throw new DocOperationError(
			`${id} ("${object.type}") holds no text that can be read`,
		);
	}

	const slots = readTextSlots(object);
	if (slots === null) {
		throw textKeptInOwnPropertiesError(object, id, "read");
	}
	const textSlotIds = Object.keys(slots);
	if (textSlotIds.length === 0) {
		throw new DocOperationError(`${id} ("${object.type}") has no text slot`);
	}
	return readTextField(
		slots[requireTextSlotId(object, id, textSlotIds, slot, "read")],
	);
};

/**
 * Which characters to style and how: a style field given is set on them, a mark
 * (`link`, `highlight`, `code`) given as `null` is taken off them, and one left out
 * stays as each run has it. The stretch is named by the text it holds
 * rather than by offsets: an offset is something a caller would have to count out
 * of the string it just wrote, and a miscount styles the wrong words without
 * failing.
 */
export type InlineTextStyleParams = TextRunStyleChange & {
	/**
	 * The text to style, matched literally against the object's own. Must occur in
	 * it; a stretch that does not is an error rather than a silent no-op.
	 */
	match: string;
	/**
	 * Which occurrence to style when the text holds several, counted from 1.
	 * Omitted styles every occurrence.
	 */
	occurrence?: number;
	/** Which slot to style, for a type whose text is keyed. Omitted takes the object's only slot. */
	slot?: string;
};

/** The styling fields the params actually ask for, `match` / `occurrence` / `slot` left out. */
const requestedStyle = (params: InlineTextStyleParams): TextRunStyleChange =>
	pickDefined(params, TEXT_RUN_STYLE_KEYS);

/**
 * What to do instead about a text no stretch of can be styled. The typography is
 * settable on the whole of it; a mark has no such form (TextRunMarks) and has to be
 * written into the text.
 *
 * @param markRoute - Where a mark goes on this text, read after the names of the ones asked for
 */
const describeWholeTextRoute = (
	style: TextRunStyleChange,
	markRoute: string,
): string => {
	const markNames = TEXT_RUN_MARK_KEYS.filter(
		(key) => style[key] !== undefined,
	);
	const asksForTypography = TEXT_INLINE_STYLE_KEYS.some(
		(key) => style[key] !== undefined,
	);
	return [
		...(asksForTypography || markNames.length === 0
			? ["use setStyle to style the whole of it"]
			: []),
		...(markNames.length > 0
			? [`change ${markNames.join(" / ")} ${markRoute}`]
			: []),
	].join(", and ");
};

/**
 * Refuse a styling a paragraph would not show: any at all on one of code, and a font or
 * a size of its own on part of another, both being what the paragraph's kind decides
 * (PARAGRAPH_TEXT_RUN_KEYS).
 *
 * @throws {@link DocOperationError} saying what to change instead
 */
const requireShownParagraphStyle = (
	paragraph: ObjectRecord,
	id: string,
	style: TextRunStyleChange,
): void => {
	if (isCodeParagraph(paragraph)) {
		throw new DocOperationError(
			`${id} is a paragraph of kind "code", which shows its text plain, so no part of it can be styled: give it another kind with setExtraProps first`,
		);
	}
	const kindDecidedKeys = TEXT_RUN_STYLE_KEYS.filter(
		(key) =>
			style[key] !== undefined &&
			!(PARAGRAPH_TEXT_RUN_KEYS as readonly string[]).includes(key),
	);
	if (kindDecidedKeys.length > 0) {
		throw new DocOperationError(
			`${id} is a paragraph, whose kind decides its ${kindDecidedKeys.join(" and ")}, so no part of it takes another: change the kind with setExtraProps instead`,
		);
	}
};

/** The body a styling job reads: a target holding no text yet reads as empty. */
const readStyledBody = (target: Record<string, unknown>): RichText =>
	isRichText(target.text) ? target.text : "";

/**
 * One validated styling job: where the text lives, the stretch to find in it, and
 * the styling to lay over it. The stretch is found again at write time so that two
 * jobs on the same body stack — styling only splits runs and never changes the
 * characters, so what was found while planning is still there.
 */
type TextStyleWrite = {
	/** The record holding the text: the object itself, one of its slots, or a connector's label. */
	target: Record<string, unknown>;
	/** The stretch to style, already checked against the text. */
	stretch: RichTextMatch;
	/** The styling to apply to every one of those stretches. */
	style: TextRunStyleChange;
};

/** Resolve and match one styling request, failing before any of it is written. */
const planTextStyle = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	id: string,
	params: InlineTextStyleParams,
	definitions: DocDefinitions,
): TextStyleWrite => {
	const { object } = requireLocatedObject(locatedObjects, id);
	const definition = definitions.get(object.type);
	const target: Record<string, unknown> = isConnectorObject(object)
		? resolveConnectorLabelTarget(object, id, params.slot)
		: resolveTextTarget(object, id, definition?.features.text, params.slot);
	const style = requestedStyle(params);
	if (definition?.features.text === "source") {
		throw new DocOperationError(
			`${id} ("${object.type}") holds its text as a plain string that takes no styling on part of it, so ${describeWholeTextRoute(style, "in the text itself with setText, where its syntax has a form for it")}`,
		);
	}
	if (isTextRows(target.text)) {
		throw new DocOperationError(
			`${id} ("${object.type}") holds rows in that slot, which take no styling on part of one, so ${describeWholeTextRoute(style, "on the runs of the row's own text in the document")}`,
		);
	}
	if (definition?.features.text === "paragraph") {
		requireShownParagraphStyle(object, id, style);
	}
	const styleProblem = findTextRunStyleProblem(style);
	if (styleProblem !== null) {
		throw new DocOperationError(styleProblem);
	}

	const stretch: RichTextMatch = {
		match: params.match,
		occurrence: params.occurrence,
	};
	const styling = styleRichTextMatches(readStyledBody(target), stretch, style);
	if (styling.kind === "emptyMatch") {
		throw new DocOperationError(`${id}: match must not be empty`);
	}
	if (styling.kind === "notFound") {
		throw new DocOperationError(
			`${id} does not contain ${JSON.stringify(params.match)}`,
		);
	}
	if (styling.kind === "occurrenceOutOfRange") {
		throw new DocOperationError(
			`${id} contains ${JSON.stringify(params.match)} ${styling.occurrenceCount} time(s), so occurrence ${params.occurrence} does not exist`,
		);
	}
	return { target, stretch, style };
};

/** Carry out a planned styling job over the content as it stands now. */
const applyTextStyle = (write: TextStyleWrite): void => {
	const styling = styleRichTextMatches(
		readStyledBody(write.target),
		write.stretch,
		write.style,
	);
	// Always "styled": planning found the stretch, and styling since has not
	// changed a character.
	if (styling.kind === "styled") {
		write.target.text = styling.styled;
	}
};

/**
 * Style a stretch of one object's text, leaving the rest of it as it is: the
 * programmatic counterpart of selecting a few words and pressing bold.
 *
 * Only what a stretch of characters can carry on its own is settable: its
 * typography (InlineTextStyle) and its marks (TextRunMarks) — the alignment places
 * the whole slot, and `setStyle` is where it and the shape-wide typography live.
 * Styling a stretch and then styling the whole shape drops the overlap: a property
 * set on the shape wins over the ranges it was set on part of the text (see
 * applyStyle). The marks are no property of the shape, so they stay.
 *
 * @param doc - Mutated in place
 * @param id - Id of the object to style; must exist in the root tree
 * @param params - The stretch to style and the styling to give it; on a connector, its label's
 *   text is styled, and `slot` may only be omitted or `"label"`
 * @param definitions - Type table `features.text` is read from
 * @throws {@link DocOperationError} when the id is missing, when the type holds no
 *   text a stretch can be styled in (a slot of rows and a `text: "source"` body are
 *   styled as a whole, through `setStyle`, and take their marks in the text itself),
 *   when a paragraph would not show the styling (`fontSize` and `fontFamily`, and any
 *   on one of code), when a value is one the document could not hold
 *   (findTextRunStyleProblem), when a connector carries no label, when `slot` is absent
 *   or unknown on a slotted type (or not the label's on a connector), when `match` does
 *   not occur in the text, or when `occurrence` is not a whole number from 1 to the
 *   count found
 */
export const setInlineTextStyle = (
	doc: CanvasDoc,
	id: string,
	params: InlineTextStyleParams,
	definitions: DocDefinitions,
): void => {
	applyTextStyle(
		planTextStyle(
			locateObjects(doc, new Set([id]), definitions),
			id,
			params,
			definitions,
		),
	);
};

/** One stretch of text to style in a {@link setInlineTextStyles} call. */
export type SetInlineTextStyleEntry = {
	/** Id of the object to style; must exist in the root tree. */
	id: string;
} & InlineTextStyleParams;

/**
 * Style a stretch of text on each of several objects in one call, mutating `doc` in place.
 *
 * Every entry is matched against the text it names before any styling is written, so a
 * call that throws leaves the document exactly as it was — a loop of {@link setInlineTextStyle}
 * would stop half way through with the earlier stretches already styled.
 *
 * @param doc - Mutated in place
 * @param entries - One entry per stretch, styled in the order given; an empty array is a
 *   no-op. An id may appear more than once, which is how several stretches of one text
 *   get styled: the entries stack, and where two of them overlap the later one wins on
 *   the properties it sets
 * @param definitions - Type table `features.text` is read from
 * @throws {@link DocOperationError} for any reason {@link setInlineTextStyle} throws for, with the
 *   offending entry named as `entries[i] (id)` and the document still untouched
 */
export const setInlineTextStyles = (
	doc: CanvasDoc,
	entries: readonly SetInlineTextStyleEntry[],
	definitions: DocDefinitions,
): void => {
	const locatedObjects = locateObjects(
		doc,
		new Set(entries.map(({ id }) => id)),
		definitions,
	);
	const writes = entries.map((entry, index) => {
		try {
			return planTextStyle(locatedObjects, entry.id, entry, definitions);
		} catch (error) {
			throw batchItemError("entries", index, entry.id, error);
		}
	});
	for (const write of writes) {
		applyTextStyle(write);
	}
};

/**
 * The label a connector's text is styled in. A connector without label text is
 * refused as such, rather than as a label that does not contain the stretch.
 */
const resolveConnectorLabelTarget = (
	object: ObjectRecord,
	id: string,
	slot: string | undefined,
): Record<string, unknown> => {
	requireConnectorLabelSlot(id, slot, "style");
	const label = object.label;
	if (!isObject(label) || readConnectorLabelText(object) === "") {
		throw new DocOperationError(
			`${id} is a connector carrying no label, so there is no text to style: give it one with setText first`,
		);
	}
	return label;
};

/**
 * The record the text lives on: the object itself for a single body, one of its
 * slots for a keyed type.
 */
const resolveTextTarget = (
	object: ObjectRecord,
	id: string,
	textType: TextType | undefined,
	slot: string | undefined,
): ObjectRecord => {
	if (isSingleBodyText(textType)) {
		return object;
	}
	if (textType !== "slots") {
		throw new DocOperationError(
			`${id} ("${object.type}") holds no text that can be styled`,
		);
	}
	const slots = readTextSlots(object);
	if (slots === null) {
		throw textKeptInOwnPropertiesError(object, id, "styled");
	}
	const targetSlotId = requireTextSlotId(
		object,
		id,
		Object.keys(slots),
		slot,
		"style",
	);
	return (slots as Record<string, ObjectRecord>)[targetSlotId];
};
