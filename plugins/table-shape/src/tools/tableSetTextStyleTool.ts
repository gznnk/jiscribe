import {
	findTextRunStyleProblem,
	isRichText,
	styleRichTextMatches,
	type TextRunStyleChange,
} from "@jiscribe/canvas-sdk/doc";
import {
	canonicalizeFontWeight,
	defineObjectAiTool,
	inlineTextStyleSchema,
	textMatchSchema,
	textRunMarkSchema,
} from "@jiscribe/canvas-sdk/tools";

import {
	describeTableCellRange,
	resolveTableCellRange,
} from "./resolveTableCellRange";
import { tableCellRangeSchema } from "./tableToolSchemas";
import { TABLE_ADDRESSING_NOTE } from "./tableToolText";
import { writeTableDocGrid } from "./writeTableDocGrid";
import { readTableDocGrid } from "../grid/readTableDocGrid";
import type { TableDoc } from "../schema/TableDoc";

/** The most decorated cells a result lists by address; past it, only their count is given. */
const MAX_LISTED_CELL_COUNT = 20;

/** What the matched characters may be given: the typography and the marks. */
const textRunStyleSchema = { ...inlineTextStyleSchema, ...textRunMarkSchema };

/** The style arguments, named in the refusal of a call that gives none. */
const TEXT_RUN_STYLE_ARG_NAMES = Object.keys(textRunStyleSchema);

/** What a call did to the stretch: the fields it set, and the marks it took off (given as null). */
const describeStyleChange = (change: TextRunStyleChange): string => {
	const fields = Object.entries(change);
	const setFields = fields.flatMap(([name, value]) =>
		value === null ? [] : [name],
	);
	const clearedFields = fields.flatMap(([name, value]) =>
		value === null ? [name] : [],
	);
	return [
		...(setFields.length > 0 ? [`set ${setFields.join(", ")}`] : []),
		...(clearedFields.length > 0
			? [`cleared ${clearedFields.join(", ")}`]
			: []),
	].join(" and ");
};

/** table_set_text_style: a stretch of characters decorated in every cell of a range that holds it. */
export const tableSetTextStyleTool = defineObjectAiTool({
	name: "table_set_text_style",
	description: [
		"Decorate part of the text in a rectangle of cells, leaving the rest of each cell's text as it was.",
		"Whole cells are table_set_cell_style's, and a later one setting the same typography overrides this. A link, highlight or code is held by a stretch alone: it stays through that, and null here takes it off.",
		"A stretch is named by its characters (match); occurrence picks one, counted within each cell, and omitted every occurrence is decorated.",
		"A cell without the match, or with fewer occurrences, is left as it was; the call fails only when no cell is decorated.",
		TABLE_ADDRESSING_NOTE,
	].join(" "),
	objectType: "table",
	inputSchema: {
		...tableCellRangeSchema,
		...textMatchSchema,
		match: textMatchSchema.match.describe(
			"The characters to decorate, matched literally against each cell's text.",
		),
		...textRunStyleSchema,
	},
	apply: (
		table: TableDoc,
		{ row, column, rowCount, columnCount, match, occurrence, ...style },
	) => {
		const styleChange: TextRunStyleChange = Object.fromEntries(
			Object.entries(style).filter(([, value]) => value !== undefined),
		);
		if (Object.keys(styleChange).length === 0) {
			throw new Error(
				`no style given: pass at least one of ${TEXT_RUN_STYLE_ARG_NAMES.join(", ")}`,
			);
		}
		const styleProblem = findTextRunStyleProblem(styleChange);
		if (styleProblem !== null) {
			throw new Error(styleProblem);
		}
		if (styleChange.fontWeight !== undefined) {
			styleChange.fontWeight = canonicalizeFontWeight(styleChange.fontWeight);
		}

		const grid = readTableDocGrid(table);
		const range = resolveTableCellRange(grid, {
			row,
			column,
			rowCount,
			columnCount,
		});
		const text = { ...grid.text };
		const decoratedCells: string[] = [];
		let mostOccurrences = 0;
		range.cellIds.forEach((cellId, index) => {
			const cell = text[cellId];
			const styling = styleRichTextMatches(
				isRichText(cell.text) ? cell.text : "",
				{ match, occurrence },
				styleChange,
			);
			if (styling.kind === "emptyMatch") {
				throw new Error("match must not be empty");
			}
			if (styling.kind === "notFound") {
				return;
			}
			mostOccurrences = Math.max(mostOccurrences, styling.occurrenceCount);
			if (styling.kind === "styled") {
				text[cellId] = { ...cell, text: styling.styled };
				decoratedCells.push(
					`[${range.row + Math.floor(index / range.columnCount)},${range.column + (index % range.columnCount)}]`,
				);
			}
		});

		const quotedMatch = JSON.stringify(match);
		const rangeText = describeTableCellRange(range);
		const isSingleCell = range.cellIds.length === 1;
		if (mostOccurrences === 0) {
			throw new Error(
				isSingleCell
					? `${rangeText} does not contain ${quotedMatch}`
					: `no cell of ${rangeText} contains ${quotedMatch}`,
			);
		}
		if (decoratedCells.length === 0) {
			throw new Error(
				isSingleCell
					? `${rangeText} contains ${quotedMatch} ${mostOccurrences} time(s), so occurrence ${occurrence} does not exist`
					: `no cell of ${rangeText} contains ${quotedMatch} more than ${mostOccurrences} time(s), so occurrence ${occurrence} does not exist in any of them`,
			);
		}
		const stretchText =
			occurrence === undefined
				? quotedMatch
				: `occurrence ${occurrence} of ${quotedMatch}`;
		const decoratedCellsText =
			decoratedCells.length > MAX_LISTED_CELL_COUNT
				? `${decoratedCells.length} of ${rangeText}`
				: `${decoratedCells.length} of ${rangeText}: ${decoratedCells.join(", ")}`;
		const cellsText = isSingleCell ? rangeText : decoratedCellsText;
		return {
			doc: writeTableDocGrid(table, { ...grid, text }),
			text: `${describeStyleChange(styleChange)} on ${stretchText} in ${cellsText}`,
		};
	},
});
