/**
 * Which way ranks are stacked: `TB` puts a source above its targets, `LR` to
 * their left; `BT` / `RL` are the same stacks read the other way.
 */
export type LayoutDirection = "TB" | "BT" | "LR" | "RL";

export const LayoutDirections = [
	"TB",
	"BT",
	"LR",
	"RL",
] as const satisfies readonly LayoutDirection[];

/** True when ranks are stacked along y, so x is the axis nodes of one rank spread on. */
export const isVerticalFlow = (direction: LayoutDirection): boolean =>
	direction === "TB" || direction === "BT";

/** True when the first rank is at the far end of the axis ranks are stacked along: the bottom or the right. */
export const isReversedFlow = (direction: LayoutDirection): boolean =>
	direction === "BT" || direction === "RL";
