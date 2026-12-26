import type { EmbeddedCanvasDoc } from "@jiscribe/doc";
import {
	EMBEDDED_CANVAS_EXTRA_KEYS,
	EmbeddedCanvasFeatures,
} from "@jiscribe/doc";

import type { EmbeddedCanvasState } from "./EmbeddedCanvasState";
import { createFrameMapper } from "../../base/FrameMapper";

const frameMapper = createFrameMapper<EmbeddedCanvasDoc, EmbeddedCanvasState>(
	EmbeddedCanvasFeatures,
	EMBEDDED_CANVAS_EXTRA_KEYS,
);

/** EmbeddedCanvasDoc → EmbeddedCanvasState (Frame-family shared logic generated from features), the embedded document passed through as the same object. */
export const embeddedCanvasToState = frameMapper.toState;

/** EmbeddedCanvasState → EmbeddedCanvasDoc, the embedded document passed through as the same object. */
export const embeddedCanvasToDoc = frameMapper.toDoc;
