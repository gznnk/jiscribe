// Imports no UI: the e2e kit (e2e/testing.ts) loads this file under Playwright.
import type { TimedNoticeSeverity } from "./CanvasNotice";

/**
 * How long a `"timed"` notice stays up, in ms, fading in and back out included.
 * A warning names what was lost, which takes longer to read than a line saying
 * nothing is wrong.
 */
export const TIMED_NOTICE_DURATIONS_MS: Record<TimedNoticeSeverity, number> = {
	info: 2_000,
	warning: 6_000,
};
