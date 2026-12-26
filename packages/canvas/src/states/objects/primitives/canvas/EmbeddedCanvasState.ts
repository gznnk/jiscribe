import type { EmbeddedCanvasExtraDoc } from "@jiscribe/doc";
import { EmbeddedCanvasFeatures } from "@jiscribe/doc";

import type { CreateObjectState } from "../../types/CreateObjectState";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const EmbeddedCanvasStateBrand: unique symbol;

/**
 * An embedded canvas's frame, its document carried as the doc writes it: the same
 * object, never copied, so a state that keeps it costs nothing per move. The
 * embedded objects are not entries of the canvas's own `objects`.
 */
export type EmbeddedCanvasState = CreateObjectState<
	typeof EmbeddedCanvasFeatures,
	typeof EmbeddedCanvasStateBrand,
	EmbeddedCanvasExtraDoc
>;

/**
 * Type guard for EmbeddedCanvasState, used to pick the objects whose embedded
 * document a walk over the state has to reach as well (a copy's fresh ids, the
 * fonts and images it draws).
 *
 * @param value - Any object state, or anything at all; a pasted one is untrusted,
 *   so the guard reads the type and the `doc` alone, never `features`
 * @returns True when the object is of type `canvas` and carries an object `doc`
 */
export const isEmbeddedCanvasState = (
	value: unknown,
): value is EmbeddedCanvasState =>
	typeof value === "object" &&
	value !== null &&
	"type" in value &&
	value.type === EmbeddedCanvasFeatures.type &&
	"doc" in value &&
	typeof value.doc === "object" &&
	value.doc !== null;
