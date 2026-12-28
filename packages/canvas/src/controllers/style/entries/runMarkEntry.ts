import { isString } from "@jiscribe/basic-validators";
import type {
	RichText,
	TextRunMarks,
	TextRunStyleChange,
	TextSlotContent,
} from "@jiscribe/doc";
import {
	isEmptyRichText,
	isSameRichText,
	isTextRows,
	richTextLength,
	sliceRichText,
	styleRichTextRange,
	writeTextSlotContent,
} from "@jiscribe/doc";

import { textSlotEntry } from "./textSlotEntry";
import type { StyleEntry } from "../StyleEntry";
import type { StyleIntentValueType } from "../StyleIntent";
import { readRangeEdit } from "./utils/readRangeEdit";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { writeRichTextSlot } from "../../../states/objects/types/TextSlots";

/**
 * A mark only characters carry (`TextRunMarks`): a link, a highlight, inline code.
 * A slot has no field for one, so both sides work on the runs alone: the stretch
 * the edit names (`ctx.textEditRange`), or every character of the slots it reaches
 * otherwise, a row-partitioned slot going row by row.
 *
 * A slot holding no character reports nothing, there being nothing to mark: a
 * selection of such slots alone reads as `none`, and one beside a slot with text
 * leaves the answer to the text.
 *
 * @param mark - The mark written and read; its name is the intent's, and fixes the value type (StyleIntentValueType)
 * @returns The pair, reporting one value per run the edit covers; its value `undefined` (`false` for `code`) takes the mark off
 * @template TState - The state the entry is written against
 * @template K - The mark, which decides the value type
 */
export const runMarkEntry = <
	TState extends ObjectState,
	K extends keyof TextRunMarks,
>(
	mark: K,
): StyleEntry<TState, StyleIntentValueType<K>> => {
	type V = StyleIntentValueType<K>;

	/** One run's mark as the intent's value; a run without `code` is `false` there. */
	const readRunMark = (run: TextRunMarks): V =>
		(mark === "code" ? run.code === true : run[mark]) as V;

	const readMarks = (rich: RichText): readonly V[] => {
		if (isEmptyRichText(rich)) {
			return [];
		}
		return isString(rich) ? [readRunMark({})] : rich.map(readRunMark);
	};

	const readContentMarks = (content: TextSlotContent): readonly V[] =>
		isTextRows(content) ? content.flatMap(readMarks) : readMarks(content);

	const markRange = (
		rich: RichText,
		start: number,
		end: number,
		value: V,
	): RichText => {
		const isTakenOff = value === undefined || value === false;
		const change: TextRunStyleChange = { [mark]: isTakenOff ? null : value };
		const marked = styleRichTextRange(rich, start, end, change);
		return isSameRichText(marked, rich) ? rich : marked;
	};

	const wholeSlot = textSlotEntry<TState, V>(
		(slot, value) => {
			const markWhole = (rich: RichText): RichText =>
				markRange(rich, 0, richTextLength(rich), value);
			if (!isTextRows(slot.text)) {
				const marked = markWhole(slot.text);
				return marked === slot.text ? slot : { ...slot, text: marked };
			}
			const rows = slot.text;
			const markedRows = rows.map(markWhole);
			return markedRows.every((row, index) => row === rows[index])
				? slot
				: { ...slot, text: markedRows };
		},
		(slot) => readContentMarks(slot.text),
	);

	return {
		apply: (object, pick, value, ctx) => {
			const range = readRangeEdit(object, ctx);
			if (range === null) {
				return wholeSlot.apply(object, pick, value, ctx);
			}
			const marked = markRange(range.content, range.start, range.end, value);
			if (marked === range.content) {
				return object;
			}
			return {
				...object,
				text: writeRichTextSlot(range.textSlots, range.textSlotId, marked),
			} as TState;
		},
		read: (object, pick, ctx) => {
			const range = readRangeEdit(object, ctx);
			if (range === null) {
				return wholeSlot.read(object, pick, ctx);
			}
			// Read in the slot's own form: the newline joining two of its rows is not
			// stored, so counted as a character it would never hold the mark.
			return readContentMarks(
				writeTextSlotContent(
					range.textSlots[range.textSlotId].text,
					sliceRichText(range.content, range.start, range.end),
				),
			);
		},
	};
};
