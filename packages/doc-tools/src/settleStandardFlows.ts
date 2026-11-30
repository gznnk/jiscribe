import { type CanvasDoc, settleFlows } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

import { offerNodeTextMeasurement } from "./measureWrappedText";

/**
 * Settle every flow of a parsed document of the standard shape set, so that it
 * reads as a canvas would draw it: each flow's children where it stacks them, a
 * text child's width and the flow's height derived (`settleFlows` of
 * `@jiscribe/doc`). The parser derives none of these, so a reader runs this once
 * after a parse succeeds. Offers this package's text measurement first, which
 * settling needs to measure the texts a flow holds.
 *
 * @param doc - A document the standard parser accepted, mutated in place; one holding no flow is left untouched, and settling a settled one writes nothing
 */
export const settleStandardFlows = (doc: CanvasDoc): void => {
	offerNodeTextMeasurement();
	settleFlows(doc, standardObjectDocDefinitions);
};
