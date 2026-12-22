// Where each general shape lays its text out, declared once for both halves of
// its definition: the doc definition (./doc.ts, what a headless overflow check
// measures against) and the UI definition (../definition.ts, what the overlay
// draws and the editor edits in). Headless on purpose — a number here is derived
// from the very ratio the drawing is built from, so the two cannot drift (the
// shield's is a constant a test holds against its outline instead).
//
// The pictograms (actor / bot / server / package / envelope / queue / lightning /
// gear / clock / lock) are absent: their drawing fills the box and the label
// hangs below it, sized from its own text, which is `features.text: "label"` —
// the core places it.
import { createInsetTextRegion } from "@jiscribe/canvas-sdk/doc";
import type { Dimensions, Rect } from "@jiscribe/geometry";
import { calcInsetRect } from "@jiscribe/geometry";

import { CLOUD_TEXT_INSETS } from "./cloud/CloudDoc";
import { calcFileFoldSize } from "./file/calcFileFoldSize";
import { FOLDER_TAB_HEIGHT_RATIO } from "./folder/FolderDoc";
import {
	LAPTOP_SCREEN_HEIGHT_RATIO,
	LAPTOP_SCREEN_X_RATIO,
} from "./laptop/LaptopDoc";
import { WINDOW_TITLE_BAR_RATIO } from "./shared/windowFrameRatios";
import {
	SMARTPHONE_SCREEN_HEIGHT_RATIO,
	SMARTPHONE_SCREEN_X_RATIO,
	SMARTPHONE_SCREEN_Y_RATIO,
} from "./smartphone/SmartphoneDoc";

/** Gap between a silhouette (or a title bar) and the text, as a ratio of the box. */
const TEXT_PADDING_RATIO = 0.06;

/** Insets the box by the bumps, so the text stays in the cloud's flat middle. */
export const calcCloudTextRegion = createInsetTextRegion(CLOUD_TEXT_INSETS);

/**
 * Places the text of a window shape in the content area under the title bar, so
 * a long line cannot run into the bar. Shared by the browser and the terminal,
 * which put their marks in the bar and leave the content area clear.
 */
export const calcWindowTextRegion = createInsetTextRegion({
	top: WINDOW_TITLE_BAR_RATIO + TEXT_PADDING_RATIO,
	right: TEXT_PADDING_RATIO,
	bottom: TEXT_PADDING_RATIO,
	left: TEXT_PADDING_RATIO,
});

/**
 * Places the text in the body below the tab, so a first line cannot run into the
 * notch the tab leaves on the top-right.
 */
export const calcFolderTextRegion = createInsetTextRegion({
	top: FOLDER_TAB_HEIGHT_RATIO + TEXT_PADDING_RATIO,
	right: TEXT_PADDING_RATIO,
	bottom: TEXT_PADDING_RATIO,
	left: TEXT_PADDING_RATIO,
});

/**
 * Places the text below the folded corner, so a first line cannot run under the
 * fold. The fold is not a fixed fraction of the height (calcFileFoldSize), so the
 * top inset is derived rather than declared.
 *
 * @param doc - The file's untransformed box; the fold is the smaller of a width and a height ratio, so both matter
 * @returns The region in local coordinates (shape center as origin)
 */
export const calcFileTextRegion = ({ width, height }: Dimensions): Rect =>
	calcInsetRect(
		{ cx: 0, cy: 0, width, height },
		{
			top: calcFileFoldSize(width, height) / height + TEXT_PADDING_RATIO,
			right: TEXT_PADDING_RATIO,
			bottom: TEXT_PADDING_RATIO,
			left: TEXT_PADDING_RATIO,
		},
	);

/** Gap between the shield's flat top edge and the text, as a ratio of the box. */
const SHIELD_TEXT_TOP_INSET_RATIO = 0.07;

/**
 * How much of the shield's height its tip keeps clear of text, as a ratio of
 * the box: the flanks close in fast below this depth.
 */
const SHIELD_TEXT_BOTTOM_INSET_RATIO = 0.3;

/**
 * Side inset of the shield's text, as a ratio of the box. The flanks have
 * closed in by 0.053 at the region's bottom edge; the rest is the gap kept to
 * them. A constant rather than read off the curve:
 * calcShieldTextRegion.test.ts holds it against the outline.
 */
const SHIELD_TEXT_SIDE_INSET_RATIO = 0.12;

/**
 * Keeps the text clear of the shield's tip: the region runs past the shoulders
 * as far as the flanks stay close to the box's sides, narrowed so its lower
 * corners clear them. It holds the box's centre, so a body placed on the whole
 * height (`textVerticalBasis: "frame"`) still lands inside it.
 */
export const calcShieldTextRegion = createInsetTextRegion({
	top: SHIELD_TEXT_TOP_INSET_RATIO,
	right: SHIELD_TEXT_SIDE_INSET_RATIO,
	bottom: SHIELD_TEXT_BOTTOM_INSET_RATIO,
	left: SHIELD_TEXT_SIDE_INSET_RATIO,
});

/** Gap between the screen edge and the text, as a ratio of the box. */
const SCREEN_TEXT_PADDING_RATIO = 0.04;

/** Puts the text on the screen, clear of the case, the speaker slit and the home bar. */
export const calcSmartphoneTextRegion = createInsetTextRegion({
	top: SMARTPHONE_SCREEN_Y_RATIO + SCREEN_TEXT_PADDING_RATIO,
	right: SMARTPHONE_SCREEN_X_RATIO + SCREEN_TEXT_PADDING_RATIO,
	bottom:
		1 -
		SMARTPHONE_SCREEN_Y_RATIO -
		SMARTPHONE_SCREEN_HEIGHT_RATIO +
		SCREEN_TEXT_PADDING_RATIO,
	left: SMARTPHONE_SCREEN_X_RATIO + SCREEN_TEXT_PADDING_RATIO,
});

/** Gap between the laptop's screen edge and the text, as a ratio of the box. */
const LAPTOP_TEXT_PADDING_RATIO = 0.05;

/** Puts the text on the screen, so it stays clear of the base below it. */
export const calcLaptopTextRegion = createInsetTextRegion({
	top: LAPTOP_TEXT_PADDING_RATIO,
	right: LAPTOP_SCREEN_X_RATIO + LAPTOP_TEXT_PADDING_RATIO,
	bottom: 1 - LAPTOP_SCREEN_HEIGHT_RATIO + LAPTOP_TEXT_PADDING_RATIO,
	left: LAPTOP_SCREEN_X_RATIO + LAPTOP_TEXT_PADDING_RATIO,
});
