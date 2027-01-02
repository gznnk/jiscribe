// What the page says once the canvas has thrown while drawing. The notices went down
// with it, so what they said is gathered here for the bar shown in its place.

import type { FileState } from "./fileState";

/**
 * How long a warning is kept at hand after it was shown, for the canvas throwing
 * while it is up: no shorter than the canvas keeps one up (a `"timed"` CanvasNotice
 * of severity `"warning"`), which the e2e suite holds it to
 * (a-canvas-that-throws-leaves-what-it-had-said.spec.ts)
 */
export const WARNING_KEPT_MS = 6_000;

/** A warning shown as a notice over the canvas */
export type ShownWarning = {
	message: string;
	/** When it was shown, on the clock of `performance.now()` */
	shownAtMs: number;
};

/** The canvas having thrown, and the warnings it can no longer show */
export type CanvasFailure = {
	/** What the canvas threw, as its message */
	errorMessage: string;
	/** Oldest first, one text once */
	warnings: readonly string[];
};

const isStillKept = (warning: ShownWarning, nowMs: number): boolean =>
	nowMs - warning.shownAtMs < WARNING_KEPT_MS;

/**
 * Adds a warning just shown to those kept, dropping the ones whose time is up. The
 * same text shown again counts as shown now, as the notice itself starts over.
 *
 * @param shownWarnings Those kept so far, oldest first
 * @param message The text of the one just shown
 * @param nowMs When it was shown, on the clock of `performance.now()`
 */
export const keepShownWarning = (
	shownWarnings: readonly ShownWarning[],
	message: string,
	nowMs: number,
): readonly ShownWarning[] => [
	...shownWarnings.filter(
		(warning) => warning.message !== message && isStillKept(warning, nowMs),
	),
	{ message, shownAtMs: nowMs },
];

/**
 * The failure of a canvas that has just thrown, with the warnings that were still up
 * on it. One may never have been drawn at all: an edit lost to another document
 * taking the page over is said as that document is drawn, which is when the canvas
 * can throw.
 *
 * @param errorMessage What the canvas threw, as its message
 * @param shownWarnings Those kept by {@link keepShownWarning}
 * @param failedAtMs When the canvas threw, on the clock of `performance.now()`
 */
export const createCanvasFailure = (
	errorMessage: string,
	shownWarnings: readonly ShownWarning[],
	failedAtMs: number,
): CanvasFailure => ({
	errorMessage,
	warnings: shownWarnings
		.filter((warning) => isStillKept(warning, failedAtMs))
		.map(({ message }) => message),
});

/**
 * Adds a warning that came after the canvas threw. With no canvas to show it over it
 * stays for good, and the same text is not listed twice.
 *
 * @returns The failure itself when it lists that text already
 */
export const addFailureWarning = (
	failure: CanvasFailure,
	message: string,
): CanvasFailure =>
	failure.warnings.includes(message)
		? failure
		: { ...failure, warnings: [...failure.warnings, message] };

/**
 * The text of the bar shown in place of the canvas, one line each: the failure, what
 * is wrong with the file now, details included, and the warnings.
 *
 * @param fileState The state as it is now, null for nothing wrong with the file
 */
export const formatCanvasFailure = (
	{ errorMessage, warnings }: CanvasFailure,
	fileState: FileState | null,
): string =>
	[
		`キャンバスの描画に失敗しました: ${errorMessage}`,
		...(fileState === null
			? []
			: [fileState.message, ...(fileState.details ?? [])]),
		...warnings,
	].join("\n");
