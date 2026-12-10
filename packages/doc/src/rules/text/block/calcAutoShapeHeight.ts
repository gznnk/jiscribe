import type { Dimensions } from "@jiscribe/geometry";

import { applyTextVerticalBasis } from "./applyTextVerticalBasis";
import { calcTextContentBox } from "./calcTextContentBox";
import type { RichText } from "../../../model/objects/types/text/RichText";
import { BODY_TEXT_SLOT_ID } from "../../../model/objects/types/text/TextSlot";
import type { TextVerticalBasis } from "../../../model/objects/types/text/TextVerticalBasis";
import type { ObjectDocTextRegionCalculator } from "../../../plugin/ObjectDocTextRegion";
import { layoutVisualLines } from "../layout/layoutVisualLines";
import { TEXT_LINE_HEIGHT } from "../layout/textLineHeight";
import type { TextMeasureFont } from "../measure/TextMeasureFont";
import { isEmptyRichText } from "../rich/richText";

/**
 * A shape as {@link calcAutoShapeHeight} needs to see it: the width its text
 * wraps in, plus whatever else its own text region reads — the callout's `tail`,
 * the container's `headerHeight`. Any `height` on it is ignored, that being the
 * answer.
 */
export type AutoHeightShape = Dimensions & Readonly<Record<string, unknown>>;

/**
 * Tallest box the search will consider, in local pixels. Reaching it means no
 * probed height fit however tall the shape is drawn — a region whose height
 * does not grow with the box (the container's header band) is the case in hand
 * — and the climb stops rather than doubling forever; what remains after it is
 * the walk under the probe the region closed at, or the band rescue, not more
 * climbing.
 */
const MAX_AUTO_SHAPE_HEIGHT = 1_000_000;

/**
 * The shortest whole-pixel height at which a shape's text region holds the
 * wrapped text with room to breathe around it: the height a document that leaves
 * `height` out is drawn at (`supportsAutoHeight`). The room is `paddingEm` of
 * the body's size above and below — the type's own
 * `ObjectDocDefinition.autoHeightPaddingEm`, else
 * `AUTO_HEIGHT_COMFORT_PADDING_EM` — which is what keeps a one-line label
 * from coming out as a 7:1 slab.
 *
 * The region is the type's own declaration (`ObjectDocDefinition.textRegion`)
 * minus the text box's padding, so the width the text wraps at is whatever that
 * region leaves at the height being considered — which is why a stadium's caps
 * and a document's wavy foot are accounted for rather than approximated. The
 * region is an arbitrary function of the height, so it is not inverted but
 * searched: the height climbs until the text fits and is then bisected, on the
 * assumption that a taller shape holds what a shorter one held.
 *
 * That assumption fails for a type whose region loses more width than it gains
 * height as the box grows — a stadium's caps — which holds the text over a band
 * of heights rather than from one height upwards, so the bisected height is
 * taken as a ceiling and every height below it is walked from the bottom. The
 * first that fits is the shortest whatever the region does, which is what makes
 * the answer the smallest one rather than merely one the text fits in.
 *
 * A text with any character in it, whitespace and newlines included, fits no
 * height whose region leaves it no width; only an empty text does. So a region
 * the growing box squeezes shut — a delay's cap eating its whole width — holds
 * the text over a band below that point or not at all, and where the climb
 * finds no fitting probe, the first probe at which the region, having opened,
 * closed again is the ceiling walked under instead. A band lying wholly between
 * two of the climb's probes on a region that never closes that way brackets no
 * ceiling at all, and is rescued by searching beside the probe that came
 * closest ({@link rescueBandBetweenProbes} inside).
 *
 * The heights are far more numerous than the layouts they cost. Wrapping depends
 * on the region's width alone, so every height leaving the same width shares one
 * layout — a type whose region keeps its width, which is most of them, measures
 * its text exactly once however many heights are tried. Where the width does
 * move, a height is turned down against the layouts already run rather than by
 * running another wherever those are enough to say so (`calcTextHeightFloor`
 * inside), in the climb as much as in the walk, so the layouts stay a handful
 * however many pixels are walked and however the text is styled.
 *
 * A shape placing its body on its whole height (`textVerticalBasis: "frame"`) is
 * derived against that placement: the block is centred on the frame, and the
 * height asked for is the one that still leaves it inside the declared region
 * with the same room around it ({@link calcTextRoom}). Since the region need
 * not sit on the frame's centre, the two sides are held apart and the tighter one
 * decides — which is what makes such a shape come out taller than the same text
 * on the region basis rather than merely placed differently in the same box.
 *
 * @param shape - The shape's width and the fields its region reads; its `height` is ignored (see {@link AutoHeightShape})
 * @param text - The whole text, authored newlines included; an empty text still needs one empty line, so the answer is never below the height that holds a single line
 * @param font - Font the text is drawn with, which each run overrides only where it sets a field; a family other than the drawn one moves where the lines break, and its `fontSize` is the em the comfort padding is charged in whatever the runs set
 * @param textRegion - The type's text-region calculator, called once per height the search tries
 * @param basis - The shape's `textVerticalBasis`; `undefined` — the field absent, which is every document written before it existed — derives against the declared region, and equals `"frame"`'s answer for a region that sits on the box's centre
 * @param paddingEm - Room above and below the text, in multiples of `font.fontSize`; 0 asks for none. Pass the type's value through `resolveAutoHeightPaddingEm` rather than raw: `NaN` or `Infinity` here fits no height and answers null.
 * @returns The height in whole pixels, or null when no height up to 1,000,000px fits the text: a region keeping too little height whatever the box does, say, or a text with characters in it on a region whose width closes before the text fits
 */
export const calcAutoShapeHeight = (
	shape: AutoHeightShape,
	text: RichText,
	font: TextMeasureFont,
	textRegion: ObjectDocTextRegionCalculator,
	basis: TextVerticalBasis | undefined,
	paddingEm: number,
): number | null => {
	/**
	 * What one layout says, one entry per content width the search has met. Lives
	 * for this call alone: it is the repetition within one search that it takes
	 * out, the text and the font being fixed for it.
	 */
	const layoutByWidth = new Map<
		number,
		{
			/** Height the text takes when wrapped at this width, in px. */
			textHeight: number;
			/** Height the text cannot come in under at any narrower width, in px ({@link calcTextHeightFloor}). */
			narrowerHeightFloor: number;
		}
	>();

	/** Whether the text has a character to place, which no region left without width can hold (see {@link calcFitShortfall}). */
	const textHasCharacters = !isEmptyRichText(text);

	/**
	 * The shortest line box this text can be drawn with, whatever its runs set:
	 * the body font's own, which no line comes in under (`readLineTypography`).
	 */
	const minLineHeight = font.fontSize * TEXT_LINE_HEIGHT;

	const calcTextHeight = (contentWidth: number): number => {
		const known = layoutByWidth.get(contentWidth);
		if (known !== undefined) {
			return known.textHeight;
		}
		let textHeight = 0;
		// Added up line by line, as the height is, rather than multiplied out: for
		// a text of one type size and family the two are then the same number to the last
		// bit, and a floor a rounding error above the height would turn down a
		// height the text exactly fits.
		let narrowerHeightFloor = 0;
		for (const line of layoutVisualLines(text, font, contentWidth)) {
			textHeight += line.height;
			narrowerHeightFloor += minLineHeight;
		}
		layoutByWidth.set(contentWidth, { textHeight, narrowerHeightFloor });
		return textHeight;
	};

	/**
	 * A height the text cannot come in under at `contentWidth`, read off the
	 * layouts already run rather than by running another. Wrapping never turns
	 * two lines into one as the width shrinks, so a width already laid out that
	 * is no narrower than this one bounds the line count from below, and the
	 * narrowest of those bounds it hardest; each of those lines is at least the
	 * shortest line box the text has. For a text of one type size and family that is its
	 * height at the wider width exactly. The height itself is no bound once the
	 * sizes differ — a narrower box can bring two large runs, each of
	 * which raised a line of its own, together onto one line — which is why the
	 * lines are counted. 0 where no layout bounds it, which still rules out a box too
	 * short for the padding on its own.
	 *
	 * @param contentWidth - Width to bound the text's height at, in px
	 */
	const calcTextHeightFloor = (contentWidth: number): number => {
		let floor = 0;
		let floorWidth = Infinity;
		for (const [width, layout] of layoutByWidth) {
			if (width >= contentWidth && width < floorWidth) {
				floorWidth = width;
				floor = layout.narrowerHeightFloor;
			}
		}
		return floor;
	};

	/** Room asked for above and below the text, in px. */
	const comfortPadding = font.fontSize * paddingEm;

	/**
	 * The room a shape of this height leaves the text block and its comfort
	 * padding, and the width the text wraps at to fill it.
	 *
	 * On the region basis that is the content box the region leaves, so the
	 * padding is charged against the very region the shape has at that height —
	 * the narrower one a stadium's caps leave, say — rather than added to the
	 * answer afterwards, where it would be room measured against a region the
	 * shape no longer has.
	 *
	 * On the frame basis the block is centred on the shape's whole height while
	 * the room it must stay inside is still the declared region's, so the region's
	 * two edges are measured from that centre separately and the nearer one sets
	 * the room: a block filling it reaches neither edge, whichever side the region
	 * sits off centre on. A region centred on the box makes the two equal and the
	 * room the region basis's own, which is why a symmetric type derives one
	 * height either way.
	 *
	 * Centred means `verticalAlign: "middle"`, which this derivation assumes: a
	 * frame-basis body aligned `"top"` or `"bottom"` starts at the frame's edge, a
	 * fixed distance past the region's, so no height keeps it inside the region
	 * and none is derived for it here — `diagnose` is what reports that placement
	 * (its decoration-overlap check reads the alignment).
	 */
	const calcTextRoom = (height: number): Dimensions => {
		const region = textRegion({ ...shape, height }, BODY_TEXT_SLOT_ID);
		const regionBox = calcTextContentBox(region);
		if (basis !== "frame") {
			return { width: regionBox.width, height: regionBox.height };
		}
		const frameBox = calcTextContentBox(
			applyTextVerticalBasis(region, { ...shape, height }, basis),
		);
		const blockCenter = frameBox.y + frameBox.height / 2;
		const above = blockCenter - regionBox.y;
		const below = regionBox.y + regionBox.height - blockCenter;
		// Negative where the region does not reach the centre at all, which is a
		// height nothing fits at rather than a case to clamp away.
		return { width: frameBox.width, height: Math.min(above, below) * 2 };
	};

	/**
	 * How far the text and its comfort padding overshoot the room at this height:
	 * at or below zero the height fits. `Infinity` where the room has no width and
	 * the text has a character to put in it, whatever the height: the layout
	 * would set such a text a character per line there and read it as fitting a
	 * box tall enough, which is not a box it can be drawn in. An empty text still
	 * fits its one empty line at no width.
	 *
	 * The sign is exact either way; `exact` decides the positive magnitudes.
	 * Without it a positive answer may be the lower bound
	 * {@link calcTextHeightFloor} settles the sign with, skipping a layout —
	 * right wherever only the sign is read (the climb, the bisection, the walk),
	 * and wrong wherever shortfalls are *compared*: the rescue's closest-probe
	 * choice, which a lower bound of 0 + padding at a tiny height would win over
	 * the genuinely nearest miss.
	 */
	const calcFitShortfall = (height: number, exact = false): number => {
		const room = calcTextRoom(height);
		if (room.width <= 0 && textHasCharacters) {
			return Infinity;
		}
		if (!exact) {
			const floorShortfall =
				calcTextHeightFloor(room.width) + comfortPadding * 2 - room.height;
			if (floorShortfall > 0) {
				return floorShortfall;
			}
		}
		return calcTextHeight(room.width) + comfortPadding * 2 - room.height;
	};

	/**
	 * The rescue for a band of fitting heights the doubling stepped over whole:
	 * every probe failed, yet a height between two of them may fit (a region that
	 * loses height past some size of box holds its text over a band, not from one
	 * height upwards; one that closes on its width is walked under instead, see
	 * {@link findClosingProbe}). On the one-band reading of that shape — the
	 * shortfall falls, bottoms out and rises again — the band lies beside the
	 * probe that came closest, so that neighbourhood is narrowed onto the dip
	 * and, where the dip reaches zero, bisected back for the band's low edge. A
	 * shortfall shaped in more bands than one can still hide from this, and the
	 * answer is then null exactly as it was before the rescue existed.
	 *
	 * @param climbHeights - Every height the climb tried, none of which fit, in climbing order
	 */
	const rescueBandBetweenProbes = (
		climbHeights: readonly number[],
	): number | null => {
		let closestProbe: [height: number, shortfall: number] | null = null;
		for (const height of climbHeights) {
			// Exact, unlike the climb's own reading of the same height: the
			// magnitudes are compared here.
			const shortfall = calcFitShortfall(height, true);
			if (
				Number.isFinite(shortfall) &&
				(closestProbe === null || shortfall < closestProbe[1])
			) {
				closestProbe = [height, shortfall];
			}
		}
		// No probe answered a finite shortfall (a non-finite `paddingEm`, or a
		// region leaving the text no width at every probe); there is no dip to
		// look beside.
		if (closestProbe === null) {
			return null;
		}
		// The neighbouring probes both failed, so they anchor the search — every
		// move below keeps both ends at heights known not to fit.
		let unfitLow = Math.max(1, Math.floor(closestProbe[0] / 2));
		let unfitHigh = Math.min(closestProbe[0] * 2, MAX_AUTO_SHAPE_HEIGHT);
		let fittingHeight: number | null = null;
		while (unfitHigh - unfitLow > 2) {
			const third = Math.floor((unfitHigh - unfitLow) / 3);
			const lowProbe = unfitLow + third;
			const highProbe = unfitHigh - third;
			// Exact, as above: the narrowing compares magnitudes.
			const lowShortfall = calcFitShortfall(lowProbe, true);
			if (lowShortfall <= 0) {
				fittingHeight = lowProbe;
				break;
			}
			const highShortfall = calcFitShortfall(highProbe, true);
			if (highShortfall <= 0) {
				fittingHeight = highProbe;
				break;
			}
			if (lowShortfall < highShortfall) {
				unfitHigh = highProbe;
			} else {
				unfitLow = lowProbe;
			}
		}
		if (fittingHeight === null) {
			for (let height = unfitLow + 1; height < unfitHigh; height += 1) {
				if (calcFitShortfall(height) <= 0) {
					fittingHeight = height;
					break;
				}
			}
		}
		if (fittingHeight === null) {
			return null;
		}
		// The band's low edge: on the falling flank the fit predicate is monotone,
		// so it is bisected the way the primary search bisects its ceiling.
		let tooShort = unfitLow;
		let fitting = fittingHeight;
		while (fitting - tooShort > 1) {
			const middle = Math.floor((tooShort + fitting) / 2);
			if (calcFitShortfall(middle) <= 0) {
				fitting = middle;
			} else {
				tooShort = middle;
			}
		}
		return fitting;
	};

	/**
	 * The first of the climb's probes at which the region leaves a text with
	 * characters no width after a lower probe left it some, or null where the
	 * region never closes that way. Nothing fits from there up on the reading
	 * that a box grown past the point its region closed keeps it closed, so it is
	 * a ceiling to walk under as a bracketed one is. Closed probes below the first
	 * open one are not it: a region may open only above a minimum height, and
	 * taking the first of those would leave nothing to walk.
	 *
	 * @param climbHeights - Every height the climb tried, none of which fit, in climbing order
	 */
	const findClosingProbe = (climbHeights: readonly number[]): number | null => {
		if (!textHasCharacters) {
			return null;
		}
		let regionOpened = false;
		for (const height of climbHeights) {
			const regionOpen = calcTextRoom(height).width > 0;
			if (regionOpened && !regionOpen) {
				return height;
			}
			regionOpened ||= regionOpen;
		}
		return null;
	};

	/** The shortest height below `ceiling` that fits, walked from a single pixel up; null where none does. */
	const walkUnder = (ceiling: number): number | null => {
		for (let height = 1; height < ceiling; height += 1) {
			if (calcFitShortfall(height) <= 0) {
				return height;
			}
		}
		return null;
	};

	// Climb by doubling from a single pixel, so a tall text is reached in a few
	// tries, and bisect what that brackets. Only the sign is read on the way up;
	// a missed bracket is walked under the probe the region closed at, or, where
	// it never closed, has the rescue measure the same heights exactly.
	const climbHeights: number[] = [];
	let tooShort = 0;
	let fitting = 1;
	let bracketed = false;
	for (;;) {
		if (calcFitShortfall(fitting) <= 0) {
			bracketed = true;
			break;
		}
		climbHeights.push(fitting);
		if (fitting >= MAX_AUTO_SHAPE_HEIGHT) {
			break;
		}
		tooShort = fitting;
		fitting = Math.min(fitting * 2, MAX_AUTO_SHAPE_HEIGHT);
	}
	if (!bracketed) {
		const closingProbe = findClosingProbe(climbHeights);
		return closingProbe === null
			? rescueBandBetweenProbes(climbHeights)
			: walkUnder(closingProbe);
	}
	while (fitting - tooShort > 1) {
		const middle = Math.floor((tooShort + fitting) / 2);
		if (calcFitShortfall(middle) <= 0) {
			fitting = middle;
		} else {
			tooShort = middle;
		}
	}

	// What that settles on is taken as a ceiling rather than as the answer, and
	// every height below it is walked from the bottom. Where the region keeps its
	// width the ceiling is already the answer and the walk simply arrives at it;
	// where the region narrows as the box grows, the walk is what finds the band
	// of fitting heights the doubling stepped over.
	return walkUnder(fitting) ?? fitting;
};
