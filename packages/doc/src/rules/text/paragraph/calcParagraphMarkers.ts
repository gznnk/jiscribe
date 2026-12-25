import type {
	ParagraphDoc,
	ParagraphKind,
} from "../../../model/objects/primitives/ParagraphDoc";
import {
	DEFAULT_PARAGRAPH_KIND,
	isListParagraphKind,
} from "../../../model/objects/primitives/ParagraphDoc";

/** The kinds a heading's number is counted on, outermost first; the title is none of them. */
const NUMBERED_HEADING_KINDS: readonly ParagraphKind[] = [
	"heading1",
	"heading2",
	"heading3",
];

/** The mark of a bulleted item by its level, starting over every third level. */
const BULLET_MARKS = ["•", "◦", "▪"] as const;

/** `1` as `a`, `26` as `z`, `27` as `aa`: the way the columns of a spreadsheet are lettered. */
const toLetters = (value: number): string => {
	let letters = "";
	for (let rest = value; rest > 0; rest = Math.floor((rest - 1) / 26)) {
		letters = String.fromCharCode(97 + ((rest - 1) % 26)) + letters;
	}
	return letters;
};

/** What each roman numeral stands for, largest first, the subtractive pairs among them. */
const ROMAN_NUMERALS = [
	["m", 1000],
	["cm", 900],
	["d", 500],
	["cd", 400],
	["c", 100],
	["xc", 90],
	["l", 50],
	["xl", 40],
	["x", 10],
	["ix", 9],
	["v", 5],
	["iv", 4],
	["i", 1],
] as const;

const toRomanNumeral = (value: number): string => {
	let rest = value;
	let numeral = "";
	for (const [letters, worth] of ROMAN_NUMERALS) {
		while (rest >= worth) {
			numeral += letters;
			rest -= worth;
		}
	}
	return numeral;
};

/** How a numbered item's number is spelled by its level, starting over every third level. */
const LIST_NUMBER_SPELLINGS: readonly ((value: number) => string)[] = [
	String,
	toLetters,
	toRomanNumeral,
];

/**
 * What stands before each block of a page: the mark or number of a list item, the
 * number of a heading. The document stores none of them, so that moving a paragraph
 * renumbers what follows it.
 *
 * A numbered item goes on from the last one at its level, items deeper than it in
 * between or not, and starts at 1 after anything else: a block that is no list
 * item, an item of a shallower level, a bulleted one at its own level. A heading's
 * number counts a level that has no heading yet as 0, so a page opening with a
 * `heading2` starts at `0.1`.
 *
 * @param blocks - Every block of the page, top to bottom: the paragraphs, an omitted
 *   field reading as its default, and null for one of an unknown type, which ends a
 *   list and carries no marker
 * @param hasHeadingNumbers - The page's `headingNumbers`; false leaves the headings
 *   without a marker and the lists as they are
 * @returns One entry per block, in the same order: the marker without the space that
 *   sets it off from the text, or null for a block that has none
 */
export const calcParagraphMarkers = (
	blocks: readonly (Pick<ParagraphDoc, "kind" | "listLevel"> | null)[],
	hasHeadingNumbers: boolean,
): (string | null)[] => {
	// The last number given at each level of the list being walked, a level that is
	// to start at 1 holding 0 or nothing.
	const listNumbers: number[] = [];
	const headingNumbers = NUMBERED_HEADING_KINDS.map(() => 0);

	return blocks.map((block) => {
		const kind = block?.kind ?? DEFAULT_PARAGRAPH_KIND;
		if (isListParagraphKind(kind)) {
			const level = block?.listLevel ?? 0;
			listNumbers.length = Math.min(listNumbers.length, level + 1);
			if (kind === "bullet") {
				listNumbers[level] = 0;
				return BULLET_MARKS[level % BULLET_MARKS.length];
			}
			const number = (listNumbers[level] ?? 0) + 1;
			listNumbers[level] = number;
			return `${LIST_NUMBER_SPELLINGS[level % LIST_NUMBER_SPELLINGS.length](number)}.`;
		}
		listNumbers.length = 0;

		const headingLevel = NUMBERED_HEADING_KINDS.indexOf(kind);
		if (!hasHeadingNumbers || headingLevel === -1) {
			return null;
		}
		headingNumbers[headingLevel]++;
		headingNumbers.fill(0, headingLevel + 1);
		return headingLevel === 0
			? `${headingNumbers[0]}.`
			: headingNumbers.slice(0, headingLevel + 1).join(".");
	});
};
