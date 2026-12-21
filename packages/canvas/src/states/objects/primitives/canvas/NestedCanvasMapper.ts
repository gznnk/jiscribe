import type { NestedCanvasDoc } from "@jiscribe/doc";
import { NESTED_CANVAS_EXTRA_KEYS, NestedCanvasFeatures } from "@jiscribe/doc";

import type { NestedCanvasState } from "./NestedCanvasState";
import { createFrameMapper } from "../../base/FrameMapper";

const frameMapper = createFrameMapper<NestedCanvasDoc, NestedCanvasState>(
	NestedCanvasFeatures,
	NESTED_CANVAS_EXTRA_KEYS,
);

/** NestedCanvasDoc → NestedCanvasState (Frame-family shared logic generated from features), the nested document passed through as the same object. */
export const nestedCanvasToState = frameMapper.toState;

/** NestedCanvasState → NestedCanvasDoc, the nested document passed through as the same object. */
export const nestedCanvasToDoc = frameMapper.toDoc;
