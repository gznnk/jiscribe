import { isArray, isObject } from "@jiscribe/basic-validators";
import { EmbeddedCanvasFeatures } from "@jiscribe/doc";

import type { ObjectStateValidator } from "../../../registry/ObjectStateValidatorRegistry";
import { createFrameStateValidator } from "../../utils/createFrameStateValidator";

/**
 * Validates EmbeddedCanvasState (Frame-family common checks, generated from
 * features, plus a `doc` with the shape of a document: version 1 and a `root`
 * array). What the embedded document holds is not checked here: that takes the
 * canvas's doc validators, which a state validator has none of (a paste runs it
 * through normalizeClipboardEmbeddedDocs).
 */
export const isValidEmbeddedCanvasState: ObjectStateValidator =
	createFrameStateValidator(
		EmbeddedCanvasFeatures,
		(o) => isObject(o.doc) && o.doc.version === 1 && isArray(o.doc.root),
	);
