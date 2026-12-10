import { describe, expect, it } from "vitest";

import { createFitTest } from "./support/createFitTest";
import { REGION_FAMILIES } from "./support/regionFamilies";
import type { RichText } from "../../../../model/objects/types/text/RichText";
import { TextVerticalBases } from "../../../../model/objects/types/text/TextVerticalBasis";
import { FALLBACK_FONT } from "../../layout/__tests__/support/fallbackFont";
import { measureUnder } from "../../measure/__tests__/support/measureUnder";
import type { TextMeasureFont } from "../../measure/TextMeasureFont";
import { calcAutoShapeHeight } from "../calcAutoShapeHeight";

/** Deterministic PRNG (mulberry32), so a failing seed reproduces. */
const createRandom = (seed: number): (() => number) => {
	let current = seed >>> 0;
	return () => {
		current = (current + 0x6d2b79f5) >>> 0;
		let mixed = current;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
};

const pickFrom = <T>(random: () => number, choices: readonly T[]): T =>
	choices[Math.floor(random() * choices.length)];

const LATIN_LETTERS = [..."abcdefgilmwWM"];
const CJK_CHARACTERS = [..."承認フローを開始して担当者へ通知を送る、。「」"];

/** One thing a line may break around: a word with its space, a CJK character, an authored newline, or a word too long for a narrow box. */
const createWrapPiece = (random: () => number): string => {
	const roll = random();
	if (roll < 0.2) {
		return pickFrom(random, CJK_CHARACTERS);
	}
	if (roll < 0.25) {
		return "\n";
	}
	const letterCount =
		roll < 0.3 ? 12 + Math.floor(random() * 20) : 1 + Math.floor(random() * 9);
	const word = Array.from({ length: letterCount }, () =>
		pickFrom(random, LATIN_LETTERS),
	).join("");
	return `${word} `;
};

/** Type sizes a run may set, on both sides of every base size the trials use. */
const RUN_FONT_SIZES = [6, 8, 10, 12, 14, 16, 20, 24, 32];

/**
 * A text in up to eight runs, each setting any of its size, family, weight and
 * style or none of them — the texts whose line boxes differ in height, which is
 * where a height turned down without a layout has the most room to be wrong.
 */
const createStyledText = (random: () => number): RichText =>
	Array.from({ length: 1 + Math.floor(random() * 8) }, () => ({
		text: Array.from({ length: 1 + Math.floor(random() * 8) }, () =>
			createWrapPiece(random),
		).join(""),
		...(random() < 0.5 ? { fontSize: pickFrom(random, RUN_FONT_SIZES) } : {}),
		...(random() < 0.2 ? { fontFamily: "Noto Serif JP" } : {}),
		...(random() < 0.25 ? { fontWeight: "bold" as const } : {}),
		...(random() < 0.15 ? { fontStyle: "italic" as const } : {}),
	}));

const WIDTHS = [40, 88, 120, 160, 200, 264, 333, 400];

/**
 * The families whose region changes width with the height, which are the ones a
 * height can be turned down wrongly in: where the width holds there is one
 * layout and nothing to bound. Three trials in four run on these.
 */
const WIDTH_MOVING_FAMILIES = REGION_FAMILIES.filter(
	({ textRegion }) =>
		textRegion({ width: 400, height: 40 }, "body").width !==
		textRegion({ width: 400, height: 200 }, "body").width,
);
const BASE_FONT_SIZES = [10, 12, 16, 24];
const PADDING_EMS = [0, 0.5, 0.75, 1.25];

/**
 * How far the exhaustive walk climbs, which bounds what one trial can cost.
 * Above it a trial is still checked for holding its text. What lands there is a
 * narrow box whose region keeps its width, a few characters wide. A region the
 * box closes on its width does not: the delay family closes by twice the widest
 * box drawn here, and the null a text it has not fitted by then answers is
 * walked up to here like any other.
 */
const EXHAUSTIVE_WALK_CEILING = 3000;

describe("calcAutoShapeHeight (property)", () => {
	it("draws three families whose region changes width with the height", () => {
		expect(WIDTH_MOVING_FAMILIES).toHaveLength(3);
	});

	// Widths that follow the family and the weight as well as the size, so that a
	// run setting either moves where the lines break, as it does with real fonts.
	measureUnder({
		source: "estimate",
		createMeasurer: (font: TextMeasureFont) => {
			const familyRatio = font.fontFamily === "Noto Serif JP" ? 0.52 : 0.6;
			const weightRatio = font.fontWeight === "bold" ? 1.08 : 1;
			return (measured) =>
				measured.length * font.fontSize * familyRatio * weightRatio;
		},
	});

	const TRIALS = 1000;

	it("answers what walking every height from one pixel up answers, for styled texts", () => {
		let checkedExhaustively = 0;
		let checkedWhereRegionNarrows = 0;
		for (let seed = 1; seed <= TRIALS; seed += 1) {
			const random = createRandom(seed);
			const text = createStyledText(random);
			const { name, textRegion } = pickFrom(
				random,
				random() < 0.75 ? WIDTH_MOVING_FAMILIES : REGION_FAMILIES,
			);
			const basis = pickFrom(random, TextVerticalBases);
			const font = {
				...FALLBACK_FONT,
				fontSize: pickFrom(random, BASE_FONT_SIZES),
			};
			const paddingEm = pickFrom(random, PADDING_EMS);
			const shape = {
				width: pickFrom(random, WIDTHS),
				height: 0,
				headerHeight: 40,
			};
			const where = `seed ${seed}: ${name}, ${basis} basis, ${shape.width}px/${font.fontSize}px, padding ${paddingEm}em`;
			const holdsTextAt = createFitTest(
				text,
				font,
				textRegion,
				basis,
				paddingEm,
			);

			const height = calcAutoShapeHeight(
				shape,
				text,
				font,
				textRegion,
				basis,
				paddingEm,
			);

			if (height === null) {
				for (let tried = 1; tried <= EXHAUSTIVE_WALK_CEILING; tried += 1) {
					if (holdsTextAt(shape, tried)) {
						expect.fail(`${where}: answered null but ${tried} holds the text`);
					}
				}
				continue;
			}
			expect(holdsTextAt(shape, height), where).toBe(true);
			if (height > EXHAUSTIVE_WALK_CEILING) {
				continue;
			}
			for (let shorter = 1; shorter < height; shorter += 1) {
				if (holdsTextAt(shape, shorter)) {
					expect.fail(
						`${where}: answered ${height} but ${shorter} holds the text too`,
					);
				}
			}
			checkedExhaustively += 1;
			if (
				textRegion({ ...shape, height: 1 }, "body").width !==
				textRegion({ ...shape, height }, "body").width
			) {
				checkedWhereRegionNarrows += 1;
			}
		}
		// Guards the trials themselves: generators drifting towards texts no
		// height holds, or towards regions that keep their width, would leave the
		// walk checking little and the test still passing.
		expect(checkedExhaustively).toBeGreaterThan(TRIALS / 2);
		expect(checkedWhereRegionNarrows).toBeGreaterThan(TRIALS / 8);
	}, 60_000);
});
