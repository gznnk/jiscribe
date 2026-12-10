import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { TextVerticalBasis } from "../../../../model/objects/types/text/TextVerticalBasis";
import type { ObjectDocTextRegionCalculator } from "../../../../plugin/ObjectDocTextRegion";
import {
	FALLBACK_CHAR_WIDTH,
	FALLBACK_FONT,
} from "../../layout/__tests__/support/fallbackFont";
import { layoutVisualLines } from "../../layout/layoutVisualLines";
import { measureUnder } from "../../measure/__tests__/support/measureUnder";
import type { TextMeasureFont } from "../../measure/TextMeasureFont";
import { AUTO_HEIGHT_COMFORT_PADDING_EM } from "../autoHeightComfortPadding";
import { calcAutoShapeHeight } from "../calcAutoShapeHeight";
import { calcFullBoxTextRegion } from "../calcFullBoxTextRegion";
import { calcTextContentBox } from "../calcTextContentBox";
import { REGION_FAMILIES } from "./support/regionFamilies";

/** Padding the text box adds around the text, left+right and top+bottom. */
const HORIZONTAL_PADDING = 6 * 2;
const VERTICAL_PADDING = 2 * 2;

/** Room a derived height leaves above and below its text together, at `fontSize`. */
const comfortPaddingAt = (fontSize: number): number =>
	fontSize * AUTO_HEIGHT_COMFORT_PADDING_EM * 2;

/** {@link comfortPaddingAt} for {@link FALLBACK_FONT}, which is what most cases run at. */
const COMFORT_PADDING = comfortPaddingAt(10);

/** Line box of {@link FALLBACK_FONT}: its size times the shared line height. */
const LINE_HEIGHT = 10 * 1.5;

/** Box width fitting exactly `charCount` characters of {@link FALLBACK_FONT}. */
const widthFor = (charCount: number): number =>
	charCount * FALLBACK_CHAR_WIDTH + HORIZONTAL_PADDING;

/** Lines the text is drawn as inside the region a shape of this height leaves. */
const heightOfTextAt = (
	shapeHeight: number,
	text: string,
	textRegion: ObjectDocTextRegionCalculator,
	width: number,
): number => {
	const region = textRegion({ width, height: shapeHeight }, "body");
	const box = calcTextContentBox(region as Rect);
	return layoutVisualLines(text, FALLBACK_FONT, box.width).reduce(
		(total, line) => total + line.height,
		0,
	);
};

describe("calcAutoShapeHeight", () => {
	it("answers the height whose region holds the wrapped lines and their room", () => {
		// Ten characters of room, four words of four: two words per line, two lines.
		const width = widthFor(10);
		const height = calcAutoShapeHeight(
			{ width, height: 0 },
			"aaaa bbbb cccc dddd",
			FALLBACK_FONT,
			calcFullBoxTextRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(height).toBe(LINE_HEIGHT * 2 + VERTICAL_PADDING + COMFORT_PADDING);
	});

	it("sizes an empty text to a single line, which is the floor of the answer", () => {
		const height = calcAutoShapeHeight(
			{ width: widthFor(10), height: 0 },
			"",
			FALLBACK_FONT,
			calcFullBoxTextRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(height).toBe(LINE_HEIGHT + VERTICAL_PADDING + COMFORT_PADDING);
	});

	it("leaves the room above and below in proportion to the type size", () => {
		const heightAt = (fontSize: number): number | null =>
			calcAutoShapeHeight(
				{ width: 400, height: 0 },
				"one line",
				{ ...FALLBACK_FONT, fontSize },
				calcFullBoxTextRegion,
				undefined,
				AUTO_HEIGHT_COMFORT_PADDING_EM,
			);
		// The same line at twice the size leaves twice the room, so the difference
		// between the two answers is a line box and a comfort band over again.
		expect(heightAt(20)! - heightAt(10)!).toBe(
			LINE_HEIGHT + comfortPaddingAt(10),
		);
	});

	it("leaves the room it is asked for, none included", () => {
		const heightWith = (paddingEm: number): number | null =>
			calcAutoShapeHeight(
				{ width: 400, height: 0 },
				"one line",
				FALLBACK_FONT,
				calcFullBoxTextRegion,
				undefined,
				paddingEm,
			);
		// Each em of padding is charged above and below: 10px font × 0.5em × 2.
		expect(heightWith(1.25)! - heightWith(0.75)!).toBe(10);
		expect(heightWith(0)).toBe(LINE_HEIGHT + VERTICAL_PADDING);
	});

	it("ignores the height it is handed, that being the answer", () => {
		const shape = { width: widthFor(10) };
		const fromTall = calcAutoShapeHeight(
			{ ...shape, height: 4000 },
			"aaaa bbbb",
			FALLBACK_FONT,
			calcFullBoxTextRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		const fromFlat = calcAutoShapeHeight(
			{ ...shape, height: 0 },
			"aaaa bbbb",
			FALLBACK_FONT,
			calcFullBoxTextRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(fromTall).toBe(fromFlat);
	});

	it("rounds up to a whole pixel, never down into an overflow", () => {
		// Half a pixel of leading per line puts the exact answer between two pixels:
		// two line boxes and the comfort band come to 53.5 at this type size.
		const font = { ...FALLBACK_FONT, fontSize: 11 };
		const height = calcAutoShapeHeight(
			{ width: 200, height: 0 },
			"first line\nsecond line",
			font,
			calcFullBoxTextRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(height).toBe(
			Math.ceil(11 * 1.5 * 2 + VERTICAL_PADDING + comfortPaddingAt(11)),
		);
		expect(Number.isInteger(height)).toBe(true);
	});

	it("converges on the smallest fitting height: one less overflows", () => {
		const width = widthFor(12);
		const text = "aaaa bbbb cccc dddd eeee ffff";
		const height = calcAutoShapeHeight(
			{ width, height: 0 },
			text,
			FALLBACK_FONT,
			calcFullBoxTextRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(height).not.toBeNull();
		const fits = (shapeHeight: number): boolean =>
			heightOfTextAt(shapeHeight, text, calcFullBoxTextRegion, width) <=
			shapeHeight - VERTICAL_PADDING - COMFORT_PADDING;
		expect(fits(height!)).toBe(true);
		expect(fits(height! - 1)).toBe(false);
	});

	it("answers null where no height fits, a region of its own height here", () => {
		// A header band: as tall as the text box's padding whatever the shape does,
		// so a line of text never fits and the search reaches its ceiling.
		const headerBand: ObjectDocTextRegionCalculator = ({ width }) => ({
			x: -width / 2,
			y: 0,
			width,
			height: VERTICAL_PADDING,
		});
		expect(
			calcAutoShapeHeight(
				{ width: 200, height: 0 },
				"anything",
				FALLBACK_FONT,
				headerBand,
				undefined,
				AUTO_HEIGHT_COMFORT_PADDING_EM,
			),
		).toBeNull();
	});

	it("still answers a fitting height where the region narrows as the box grows", () => {
		// A stadium's caps: the taller the box, the less width is left to wrap in,
		// which is the case the search's monotonicity assumption is weakest on.
		const width = widthFor(24);
		const text = "aaaa bbbb cccc dddd";
		const cappedBox: ObjectDocTextRegionCalculator = (doc) => ({
			x: -doc.width / 2 + doc.height / 2,
			y: -doc.height / 2,
			width: Math.max(0, doc.width - doc.height),
			height: doc.height,
		});
		const height = calcAutoShapeHeight(
			{ width, height: 0 },
			text,
			FALLBACK_FONT,
			cappedBox,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(height).not.toBeNull();
		expect(heightOfTextAt(height!, text, cappedBox, width)).toBeLessThanOrEqual(
			height! - VERTICAL_PADDING - COMFORT_PADDING,
		);
	});

	it("finds a band lying wholly between two of the climb's probes under the probe its region closed at", () => {
		// A delay-like cap that keeps eating width as the box grows: the text fits
		// over a band of heights, and the fixture places that band strictly inside
		// the (256, 512) probe gap. The cap has taken the whole width by the 1024
		// probe, so no probe fits, and the walk below that one is what answers.
		const width = 400;
		const text = "a".repeat(740);
		const shrinkingBox: ObjectDocTextRegionCalculator = (doc) => ({
			x: -(doc.width as number) / 2,
			y: -(doc.height as number) / 2,
			width: Math.max(0, (doc.width as number) - (doc.height as number) / 2),
			height: doc.height as number,
		});
		const fitsMirror = (shapeHeight: number): boolean =>
			heightOfTextAt(shapeHeight, text, shrinkingBox, width) +
				COMFORT_PADDING <=
			shapeHeight - VERTICAL_PADDING;
		// The precondition: both probes around the band fail, so the bisection
		// alone never lands in it.
		expect(fitsMirror(256)).toBe(false);
		expect(fitsMirror(512)).toBe(false);

		const height = calcAutoShapeHeight(
			{ width, height: 0 },
			text,
			FALLBACK_FONT,
			shrinkingBox,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);

		expect(height).not.toBeNull();
		expect(fitsMirror(height!)).toBe(true);
		expect(fitsMirror(height! - 1)).toBe(false);
	});

	it("finds such a band under the probe its region closed at, for a text of differing runs", () => {
		// The same cap, on a region losing its height with its width, so every
		// probe of the climb fails: the walk below the first probe the region
		// closed at answers, as above.
		const width = 400;
		// The second family is what makes the runs differ under the estimate:
		// every line it reaches is a pixel taller.
		const runs = [
			{ text: "a".repeat(440) },
			{ text: "a".repeat(200), fontFamily: "Noto Serif JP" },
			{ text: "a".repeat(100) },
		];
		const closingBox: ObjectDocTextRegionCalculator = (doc) => {
			const regionWidth = Math.max(0, doc.width - doc.height / 2);
			return {
				x: -doc.width / 2,
				y: -doc.height / 2,
				width: regionWidth,
				height: regionWidth === 0 ? 0 : doc.height,
			};
		};
		const fitsMirror = (shapeHeight: number): boolean => {
			const box = calcTextContentBox(
				closingBox({ width, height: shapeHeight }, "body") as Rect,
			);
			const textHeight = layoutVisualLines(
				runs,
				FALLBACK_FONT,
				box.width,
			).reduce((total, line) => total + line.height, 0);
			return textHeight + COMFORT_PADDING <= box.height;
		};
		// Every probe of the climb fails, the last one at the search's cap
		// (MAX_AUTO_SHAPE_HEIGHT) included, so the climb brackets nothing.
		for (let probe = 1; probe < 1_000_000; probe *= 2) {
			expect(fitsMirror(probe), `probe ${probe}`).toBe(false);
		}
		expect(fitsMirror(1_000_000)).toBe(false);

		const height = calcAutoShapeHeight(
			{ width, height: 0 },
			runs,
			FALLBACK_FONT,
			closingBox,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);

		expect(height).not.toBeNull();
		expect(fitsMirror(height!)).toBe(true);
		expect(fitsMirror(height! - 1)).toBe(false);
	});

	it("rescues a band between two probes on a region that never closes on its width", () => {
		// Full width at every height, but no height at all once the box passes
		// 400px: the text fits over a band inside the (256, 512) probe gap, which
		// the band's top edge (400) falls in too, so no probe fits and no probe
		// closes the region either. Only the rescue answers that.
		const width = 400;
		const text = "a".repeat(1300);
		const flatteningBox: ObjectDocTextRegionCalculator = (doc) => ({
			x: -doc.width / 2,
			y: -doc.height / 2,
			width: doc.width,
			height: doc.height > 400 ? 0 : doc.height,
		});
		const contentBoxAt = (shapeHeight: number): Rect =>
			calcTextContentBox(flatteningBox({ width, height: shapeHeight }, "body"));
		const fitsMirror = (shapeHeight: number): boolean => {
			const box = contentBoxAt(shapeHeight);
			return (
				heightOfTextAt(shapeHeight, text, flatteningBox, width) +
					COMFORT_PADDING <=
				box.height
			);
		};
		for (let probe = 1; probe < 1_000_000; probe *= 2) {
			expect(fitsMirror(probe), `probe ${probe}`).toBe(false);
			expect(contentBoxAt(probe).width, `probe ${probe}`).toBeGreaterThan(0);
		}
		expect(fitsMirror(1_000_000)).toBe(false);
		let shortestFitting: number | null = null;
		for (let shapeHeight = 1; shapeHeight <= 512; shapeHeight += 1) {
			if (fitsMirror(shapeHeight)) {
				shortestFitting = shapeHeight;
				break;
			}
		}
		expect(shortestFitting).not.toBeNull();

		expect(
			calcAutoShapeHeight(
				{ width, height: 0 },
				text,
				FALLBACK_FONT,
				flatteningBox,
				undefined,
				AUTO_HEIGHT_COMFORT_PADDING_EM,
			),
		).toBe(shortestFitting);
	});

	it("walks under the probe its region closed at after opening, not one it was closed at from the start", () => {
		// No width below 100px, then the delay-like cap from 100px up: the probes
		// up to 64 find the region closed before it ever opened, and the one at
		// 1024 finds it closed again. The band of fitting heights lies between.
		const width = 400;
		const text = "a".repeat(740);
		const opensThenCloses: ObjectDocTextRegionCalculator = (doc) =>
			doc.height < 100
				? { x: 0, y: 0, width: 0, height: 0 }
				: {
						x: -doc.width / 2,
						y: -doc.height / 2,
						width: Math.max(0, doc.width - doc.height / 2),
						height: doc.height,
					};
		const fitsMirror = (shapeHeight: number): boolean =>
			shapeHeight >= 100 &&
			heightOfTextAt(shapeHeight, text, opensThenCloses, width) +
				COMFORT_PADDING <=
				shapeHeight - VERTICAL_PADDING;

		const height = calcAutoShapeHeight(
			{ width, height: 0 },
			text,
			FALLBACK_FONT,
			opensThenCloses,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);

		expect(height).not.toBeNull();
		expect(fitsMirror(height!)).toBe(true);
		expect(fitsMirror(height! - 1)).toBe(false);
	});

	it("answers null where a delay-like cap closes the region before the text fits, and the fitting height where it does not", () => {
		const delayRegion = REGION_FAMILIES.find(({ name }) =>
			name.includes("(delay)"),
		)!.textRegion;
		const heightFor = (text: string): number | null =>
			calcAutoShapeHeight(
				{ width: 120, height: 0 },
				text,
				FALLBACK_FONT,
				delayRegion,
				undefined,
				AUTO_HEIGHT_COMFORT_PADDING_EM,
			);
		// Six words fit, a word a line, before the cap has taken the whole width
		// (at 216px here); seven fit at no height short of that.
		expect(heightFor("approval ".repeat(6))).toBe(109);
		expect(heightFor("approval ".repeat(7))).toBeNull();
	});

	it.each([
		{ name: "a word", text: "abc" },
		{ name: "a space", text: " " },
		{ name: "a newline", text: "\n" },
		{ name: "runs of a space", text: [{ text: " " }, { text: "" }] },
	])(
		"answers null for a text with characters in a region left no width: $name",
		({ text }) => {
			// The text box's own padding takes the whole width.
			for (const width of [widthFor(0), widthFor(0) - 4]) {
				expect(
					calcAutoShapeHeight(
						{ width, height: 0 },
						text,
						FALLBACK_FONT,
						calcFullBoxTextRegion,
						undefined,
						AUTO_HEIGHT_COMFORT_PADDING_EM,
					),
					`${width}px`,
				).toBeNull();
			}
		},
	);

	it("still sizes an empty text to its one line in a region left no width", () => {
		expect(
			calcAutoShapeHeight(
				{ width: widthFor(0), height: 0 },
				[{ text: "" }],
				FALLBACK_FONT,
				calcFullBoxTextRegion,
				undefined,
				AUTO_HEIGHT_COMFORT_PADDING_EM,
			),
		).toBe(LINE_HEIGHT + VERTICAL_PADDING + COMFORT_PADDING);
	});

	it("searches through a region that only opens above a minimum height", () => {
		// A region squeezed to nothing below the height its drawing needs: no
		// height there fits, which is not a verdict on the taller ones.
		const aboveMinimumOnly: ObjectDocTextRegionCalculator = (doc) =>
			doc.height >= 150
				? {
						x: -doc.width / 2,
						y: -doc.height / 2,
						width: doc.width,
						height: doc.height,
					}
				: { x: 0, y: 0, width: 0, height: 0 };

		expect(
			calcAutoShapeHeight(
				{ width: 200, height: 0 },
				"abc",
				FALLBACK_FONT,
				aboveMinimumOnly,
				undefined,
				AUTO_HEIGHT_COMFORT_PADDING_EM,
			),
		).toBe(150);
	});

	it("reads the fields the region depends on off the shape it is given", () => {
		// A shape whose region is inset by a field of its own: a wider inset leaves
		// less room to wrap in, so it must reach the answer.
		const insetRegion: ObjectDocTextRegionCalculator = (doc) => {
			const inset = (doc as { inset?: number }).inset ?? 0;
			return {
				x: -doc.width / 2 + inset,
				y: -doc.height / 2,
				width: doc.width - inset * 2,
				height: doc.height,
			};
		};
		const text = "aaaa bbbb cccc dddd";
		const roomy = calcAutoShapeHeight(
			{ width: widthFor(20), height: 0, inset: 0 },
			text,
			FALLBACK_FONT,
			insetRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		const pinched = calcAutoShapeHeight(
			{ width: widthFor(20), height: 0, inset: FALLBACK_CHAR_WIDTH * 5 },
			text,
			FALLBACK_FONT,
			insetRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(roomy).not.toBeNull();
		expect(pinched).toBeGreaterThan(roomy!);
	});
});

describe("calcAutoShapeHeight on the frame basis", () => {
	/** A db's band top and bottom, off centre because the two differ. */
	const bandedRegion: ObjectDocTextRegionCalculator = ({ width, height }) => ({
		x: -width / 2,
		y: -height / 2 + height * 0.2,
		width,
		height: height * 0.7,
	});

	/** A card's corner cut, taken off the top alone. */
	const cornerCutRegion: ObjectDocTextRegionCalculator = ({
		width,
		height,
	}) => {
		const cut = Math.min(width, height) * 0.2;
		return { x: -width / 2, y: -height / 2 + cut, width, height: height - cut };
	};

	const heightOnBasis = (
		textRegion: ObjectDocTextRegionCalculator,
		basis: TextVerticalBasis | undefined,
	): number | null =>
		calcAutoShapeHeight(
			{ width: widthFor(20), height: 0 },
			"aaaa bbbb cccc dddd",
			FALLBACK_FONT,
			textRegion,
			basis,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);

	it("derives one height either way where the region sits on the box's centre", () => {
		// A constant inset on top and bottom alike: the whole box and a symmetric
		// band both centre the region, so centring the block on the frame puts it
		// exactly where the region basis already had it.
		const symmetricRegion: ObjectDocTextRegionCalculator = ({
			width,
			height,
		}) => ({
			x: -width / 2,
			y: -height / 2 + height * 0.15,
			width,
			height: height * 0.7,
		});
		expect(heightOnBasis(calcFullBoxTextRegion, "frame")).toBe(
			heightOnBasis(calcFullBoxTextRegion, undefined),
		);
		expect(heightOnBasis(symmetricRegion, "frame")).toBe(
			heightOnBasis(symmetricRegion, undefined),
		);
	});

	it.each([
		{ name: "a band deeper at the top (db)", textRegion: bandedRegion },
		{ name: "a corner cut off the top (card)", textRegion: cornerCutRegion },
	])(
		"derives a taller box where the region sits off it: $name",
		({ textRegion }) => {
			const onFrame = heightOnBasis(textRegion, "frame");
			const onRegion = heightOnBasis(textRegion, undefined);
			expect(onRegion).not.toBeNull();
			expect(onFrame).toBeGreaterThan(onRegion!);
		},
	);

	it("leaves the centred block inside the region with its room, and nothing shorter does", () => {
		const text = "aaaa bbbb cccc dddd";
		const width = widthFor(20);
		const height = calcAutoShapeHeight(
			{ width, height: 0 },
			text,
			FALLBACK_FONT,
			bandedRegion,
			"frame",
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);
		expect(height).not.toBeNull();
		// The block is centred on the whole height and must clear the declared
		// region's own content box by the comfort padding on both sides.
		const clearsRegionAt = (shapeHeight: number): boolean => {
			const region = bandedRegion({ width, height: shapeHeight }, "body")!;
			const regionBox = calcTextContentBox(region);
			const textHeight = heightOfTextAt(shapeHeight, text, bandedRegion, width);
			const blockTop = -textHeight / 2;
			return (
				blockTop - COMFORT_PADDING / 2 >= regionBox.y &&
				blockTop + textHeight + COMFORT_PADDING / 2 <=
					regionBox.y + regionBox.height
			);
		};
		expect(clearsRegionAt(height!)).toBe(true);
		expect(clearsRegionAt(height! - 1)).toBe(false);
	});
});

describe("calcAutoShapeHeight sharing one layout between heights", () => {
	// One measurer is built per styled run per layout pass, and the text below is
	// one run, so the count is the number of passes. The widths are the estimate's
	// own, so counting changes no height.
	let layoutPasses = 0;
	measureUnder({
		source: "estimate",
		createMeasurer: (font: TextMeasureFont) => {
			layoutPasses += 1;
			return (measured) => measured.length * font.fontSize * 0.6;
		},
	});

	it("lays the text out once where the region keeps its width", () => {
		layoutPasses = 0;
		let regionCalls = 0;
		const countedFullBox: ObjectDocTextRegionCalculator = (doc) => {
			regionCalls += 1;
			return calcFullBoxTextRegion(doc);
		};

		calcAutoShapeHeight(
			{ width: widthFor(12), height: 0 },
			"aaaa bbbb cccc dddd eeee ffff gggg hhhh",
			FALLBACK_FONT,
			countedFullBox,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);

		expect(regionCalls).toBeGreaterThan(1);
		expect(layoutPasses).toBe(1);
	});

	/** Stadium-like: the caps take the height off the width, so every height wraps at a width of its own. */
	const narrowingRegion: ObjectDocTextRegionCalculator = ({
		width,
		height,
	}) => ({
		x: -width / 2,
		y: -height / 2,
		width: Math.max(0, width - height),
		height,
	});

	const WRAPPING_WORDS =
		"aaaa bbbb cccc dddd eeee ffff gggg hhhh iiii jjjj ".repeat(8);

	it("climbs on fewer layouts than probes where the region narrows as the box grows", () => {
		layoutPasses = 0;

		const height = calcAutoShapeHeight(
			{ width: 600, height: 0 },
			WRAPPING_WORDS,
			FALLBACK_FONT,
			narrowingRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);

		// The doubling tries 1, 2, 4, … up to the first power of two that fits,
		// each at a width of its own.
		const climbProbes = Math.ceil(Math.log2(height!)) + 1;
		expect(climbProbes).toBeGreaterThan(4);
		expect(layoutPasses).toBeLessThan(climbProbes);
	});

	it("does not lay a text of differing runs out once per height walked", () => {
		layoutPasses = 0;
		const runs = [
			{ text: "aaaa bbbb cccc " },
			{ text: "dddd eeee ", fontWeight: "bold" as const },
			{ text: "ffff gggg hhhh " },
			{ text: "iiii", fontSize: 14 },
			{ text: " jjjj " },
			// Below the body size, which leaves every line box as tall as it was.
			{ text: "kkkk ", fontSize: 7 },
			{ text: WRAPPING_WORDS },
		];

		const height = calcAutoShapeHeight(
			{ width: 600, height: 0 },
			runs,
			FALLBACK_FONT,
			narrowingRegion,
			undefined,
			AUTO_HEIGHT_COMFORT_PADDING_EM,
		);

		// One measurer per run per pass. Every height below the answer wraps at
		// its own width, so a pass per height walked would be `height` of them.
		expect(height).toBeGreaterThan(100);
		expect(layoutPasses / runs.length).toBeLessThan(height! / 4);
	});
});
