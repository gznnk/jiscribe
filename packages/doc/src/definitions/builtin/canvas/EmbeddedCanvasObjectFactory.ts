import { EMBEDDED_CANVAS_DOC_DEFAULTS } from "../../../model/objects/primitives/EmbeddedCanvasDoc";
import { createFrameObjectFactory } from "../../factories/createFrameObjectFactory";

/** Factory for creating embedded canvases (Frame-family shared logic generated from defaults). */
export const EmbeddedCanvasObjectFactory = createFrameObjectFactory(
	EMBEDDED_CANVAS_DOC_DEFAULTS,
);
