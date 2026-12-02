/**
 * The kinds of settle step, in the order `settleTransition` runs them: every
 * step of one kind runs before any step of the next. The order between kinds is
 * the only order there is; steps of the same kind run in registration order but
 * must not rely on it (see `SettleStep`). Only core adds a kind.
 *
 * - `"structure"`: shapes the object tree (which groups exist and what they hold)
 * - `"content"`: measures each object's box from its own content
 * - `"frame"`: derives a parent's frame from its children's boxes
 * - `"placement"`: places the children whose position their parent decides,
 *   from the boxes and frames the kinds before it left
 * - `"dependents"`: aligns what hangs off other objects once their places are final
 *   (connector vertices)
 * - `"view"`: brings the state outside the document in line with it (the selection)
 */
export const SETTLE_KINDS = [
	"structure",
	"content",
	"frame",
	"placement",
	"dependents",
	"view",
] as const;

/** One of {@link SETTLE_KINDS}. */
export type SettleKind = (typeof SETTLE_KINDS)[number];

/**
 * Whether a value names one of {@link SETTLE_KINDS}.
 *
 * @param value - Checked against the list as is; no case folding
 */
export const isSettleKind = (value: unknown): value is SettleKind =>
	(SETTLE_KINDS as readonly unknown[]).includes(value);
