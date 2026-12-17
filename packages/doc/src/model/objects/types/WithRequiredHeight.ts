import type { Prettify } from "@jiscribe/utility-types";

/**
 * `T` with a `height` that is there: what a calculator over a doc whose height
 * the document may leave out (AutoHeightRect) receives once one has been put in
 * its place — the stated one, the derived one, or a trial one
 * (calcAutoShapeHeight hands a text region the heights it tries). Structural, so
 * the canvas can pass the same calculator a state.
 *
 * @template T - The fields the calculator reads, usually a `Pick` of the doc type; only its `height` changes, from optional to a number
 *
 * @example
 * ```typescript
 * const calcCalloutOutline: ObjectDocOutlineCalculator<
 *   WithRequiredHeight<Pick<CalloutDoc, "width" | "height" | "tail">>
 * > = ({ width, height, tail }) => ...;
 * ```
 */
export type WithRequiredHeight<T extends { height?: number }> = Prettify<
	Omit<T, "height"> & { height: number }
>;
