import type {
	TextSlotStyle,
	ObjectDocTextRegionCalculator,
} from "@jiscribe/doc";
import {
	BODY_TEXT_SLOT_ID,
	PRECISION,
	calcAutoShapeHeight,
	calcFullBoxTextRegion,
	calcOneLineAutoHeight,
	isOwnTopEdgeMovedOffBoxTop,
	resolveTextSlotStyle,
} from "@jiscribe/doc";
import type { Frame } from "@jiscribe/geometry";
import {
	calcFrameCenterFromTopCenter,
	calcFrameKeyPoint,
	isFrame,
	roundToDecimal,
} from "@jiscribe/geometry";

import { readTurnAndFlip } from "./readTransformedFrame";
import type { ObjectState } from "../base/ObjectState";
import { isTextStyleState } from "../base/TextStyleState";
import { resolveTextObjectFont } from "../primitives/text/resolveTextObjectFont";
import { readRichTextSlot } from "../types/TextSlots";

/**
 * Re-derives the height of a shape whose document states none
 * (`ObjectState.autoHeight`): the shortest height its text region holds the
 * wrapped body at ({@link calcAutoShapeHeight}). The shape's own top edge —
 * what the `x` / `y` the document stores anchor (see `getObjectBounds` in
 * `@jiscribe/doc`) — stays where it is, so a growing text pushes its own bottom
 * edge away and leaves everything on the other side of that edge alone, turned
 * or flipped as the shape is.
 *
 * Measured against the very region the shape draws its text in and the style
 * that region draws it with, which is what keeps the derived height the height
 * the browser then wraps the text into.
 *
 * The shape's `textVerticalBasis` goes into the measurement as well, so
 * switching a body onto the whole height shrinks the box to what the text alone
 * needs, giving up the room set aside for its type's own decoration.
 *
 * @param state - The shape to re-measure; one with no flag, no frame or no text is returned untouched
 * @param textRegion - The type's doc region calculator (`ObjectDocDefinition.textRegion`), which a type offered auto height declares as its text slot's region too, so it is where the overlay draws; undefined measures against the whole box
 * @param paddingEm - Room above and below the text in multiples of the body's font size, already resolved (`resolveAutoHeightPaddingEm`); the one-line box a shape gets before its first measurement carries it too
 * @param textStyleDefaults - The type's own defaults for its body slot, resolved into the slot before measuring so the measured font is the drawn one; omitted measures with the slot alone
 * @returns `state` itself when the height it already has is the derived one, so callers can skip the rest of the pass by reference equality; a shape whose text no height holds keeps its measured height, or gets a one-line box where it has none yet (the mapper's 0 seed), so a reloaded document never draws it invisible
 */
export const resizeAutoHeightStateToContent = (
	state: ObjectState,
	textRegion: ObjectDocTextRegionCalculator | undefined,
	paddingEm: number,
	textStyleDefaults?: TextSlotStyle,
): ObjectState => {
	if (
		state.autoHeight !== true ||
		!isFrame(state) ||
		!isTextStyleState(state)
	) {
		return state;
	}
	const font = resolveTextObjectFont(
		resolveTextSlotStyle(textStyleDefaults, state.text?.[BODY_TEXT_SLOT_ID]),
	);
	const height = calcAutoShapeHeight(
		state,
		readRichTextSlot(state.text, BODY_TEXT_SLOT_ID),
		font,
		textRegion ?? calcFullBoxTextRegion,
		state.textVerticalBasis,
		paddingEm,
	);
	// A height nothing derives (no height fits this text in the region — see
	// calcAutoShapeHeight) leaves the box where the last measurement put it,
	// that being a better answer than shrinking the shape to nothing. The
	// mapper's fresh seed has had no measurement yet — its height is 0 — and a
	// document reloading into an invisible shape would read as data loss, so
	// that one case falls back to a one-line box instead of the seed.
	if (height === null) {
		if (state.height > 0) {
			return state;
		}
		return resizeKeepingTop(state, calcOneLineAutoHeight(font, paddingEm));
	}
	if (height === state.height) {
		return state;
	}
	return resizeKeepingTop(state, height);
};

/**
 * The state at `height` with its own top edge kept — the frame's `topCenter`
 * key point — so a re-derived height moves its own bottom edge alone. The edge
 * is rounded the way the doc mapper writes it (FrameMapper), and rebuilt from
 * the rounded pair the way its `toState` seeds it, so repeated measurements land
 * on the same centre instead of drifting a float epsilon each time the text
 * changes, and a save and reload lands on this very frame. A type without
 * `turnAndFlip` is read unturned (readTurnAndFlip).
 */
const resizeKeepingTop = (
	state: ObjectState & Frame,
	height: number,
): ObjectState => {
	const transform = readTurnAndFlip(state);
	// Unturned and not flipped vertically the key point is the box's top, which
	// is kept without trigonometry so such a shape's numbers stay exact.
	if (!isOwnTopEdgeMovedOffBoxTop(transform)) {
		const top = roundToDecimal(
			state.cy - state.height / 2,
			PRECISION.COORDINATE,
		);
		const resized = { ...state, cy: top + height / 2, height };
		return resized;
	}
	const topCenter = calcFrameKeyPoint(
		{
			cx: state.cx,
			cy: state.cy,
			width: state.width,
			height: state.height,
			...transform,
		},
		"topCenter",
	);
	const halfWidth = state.width / 2;
	const center = calcFrameCenterFromTopCenter(
		{
			x:
				roundToDecimal(topCenter.x - halfWidth, PRECISION.COORDINATE) +
				halfWidth,
			y: roundToDecimal(topCenter.y, PRECISION.COORDINATE),
		},
		{ width: state.width, height },
		transform,
	);
	const resized = { ...state, cx: center.x, cy: center.y, height };
	return resized;
};
