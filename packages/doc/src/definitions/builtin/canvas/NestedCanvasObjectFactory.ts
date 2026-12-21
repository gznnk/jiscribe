import { NESTED_CANVAS_DOC_DEFAULTS } from "../../../model/objects/primitives/NestedCanvasDoc";
import { createFrameObjectFactory } from "../../factories/createFrameObjectFactory";

/** Factory for creating nested canvases (Frame-family shared logic generated from defaults). */
export const NestedCanvasObjectFactory = createFrameObjectFactory(
	NESTED_CANVAS_DOC_DEFAULTS,
);
