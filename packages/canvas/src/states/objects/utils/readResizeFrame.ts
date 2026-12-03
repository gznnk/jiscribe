import { readTransformedFrame } from "@jiscribe/doc/rules/geometry/readTransformedFrame";
import type { TransformedFrame } from "@jiscribe/geometry";

import type { AspectLockState, ResizeFloorState } from "../base/TransformState";

/** The frame a resize starts from: the frame it is turned by, its aspect lock and its floors. */
export type ResizeFrame = TransformedFrame & AspectLockState & ResizeFloorState;

/**
 * A state read as the frame a resize starts from (readTransformedFrame), its
 * `lockAspectRatio`, `minWidth` and `minHeight` carried along whatever the
 * type declares about its turn — so a frame never turned keeps its aspect lock
 * and its live floor.
 *
 * @param value - A state, or the multi-selection's synthesized frame
 * @returns null when the value is not a frame; else the value itself or a copy
 *   carrying every field of it (readTransformedFrame)
 */
export const readResizeFrame = (value: object): ResizeFrame | null =>
	readTransformedFrame(value as AspectLockState & ResizeFloorState);
