import { describe, expect, it } from "vitest";

import { createFitTest } from "./support/createFitTest";
import { MATRIX_TEXTS, REGION_FAMILIES } from "./support/regionFamilies";
import { TextVerticalBases } from "../../../../model/objects/types/text/TextVerticalBasis";
import { FALLBACK_FONT } from "../../layout/__tests__/support/fallbackFont";
import { AUTO_HEIGHT_COMFORT_PADDING_EM } from "../autoHeightComfortPadding";
import { calcAutoShapeHeight } from "../calcAutoShapeHeight";

/**
 * Widths the matrix runs at: narrow enough that a region taking its inset off
 * the height leaves almost nothing to wrap in, wide enough that the same region
 * barely notices, and the awkward sizes in between.
 */
const WIDTHS = [40, 88, 120, 200, 264, 400];

/** Type sizes: the smallest that reads, the shipped default, and one twice it. */
const FONT_SIZES = [10, 16, 32];

/**
 * How far the exhaustive walk is willing to climb. A region that takes its inset
 * off the height turns a narrow box into a very tall one — the delay family at
 * width 40 needs thousands of pixels for a wrapping text — and walking to that
 * one pixel at a time would cost more than the rest of the suite together. Cases
 * whose answer is above this are still checked for not overflowing; only the
 * "and nothing shorter would have done" half is left to the cases below it.
 */
const EXHAUSTIVE_WALK_CEILING = 700;

/** Every family crossed with every basis, which is the matrix each case runs. */
const REGION_FAMILY_BASES = REGION_FAMILIES.flatMap((family) =>
	TextVerticalBases.map((basis) => ({ ...family, basis })),
);

describe("the derived height is the smallest one the text fits in", () => {
	it.each(REGION_FAMILY_BASES)(
		"is what walking every height from one pixel up answers: $name on the $basis basis",
		({ textRegion, basis }) => {
			let checkedExhaustively = 0;
			let answered = 0;
			for (const { name, text } of MATRIX_TEXTS) {
				for (const width of WIDTHS) {
					for (const fontSize of FONT_SIZES) {
						const font = { ...FALLBACK_FONT, fontSize };
						const shape = { width, height: 0, headerHeight: 40 };
						const where = `${name} at ${width}px/${fontSize}px`;
						const holdsTextAt = createFitTest(
							text,
							font,
							textRegion,
							basis,
							AUTO_HEIGHT_COMFORT_PADDING_EM,
						);
						const height = calcAutoShapeHeight(
							shape,
							text,
							font,
							textRegion,
							basis,
							AUTO_HEIGHT_COMFORT_PADDING_EM,
						);
						if (height === null) {
							// A region whose height the box does not move: no height fits,
							// so there is none to check.
							expect(holdsTextAt(shape, EXHAUSTIVE_WALK_CEILING), where).toBe(
								false,
							);
							continue;
						}
						answered += 1;
						// The half that holds however tall the answer is.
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
					}
				}
			}
			// Guards the matrix itself: a ceiling put too low, or a region that
			// stopped answering, would leave the walk checking nothing and the test
			// still passing. A family that answers nowhere — the one that holds no
			// text at all — has nothing to check by the same token.
			expect(checkedExhaustively === 0 && answered > 0).toBe(false);
		},
	);
});
