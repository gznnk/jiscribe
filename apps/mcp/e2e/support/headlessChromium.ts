// The Chromium the specs have the host launch window-less (the headless viewer,
// the drawer), and whether one can be started on this machine at all.

import { chromium } from "@playwright/test";

/**
 * The Chromium the host is told to launch window-less, through the launcher a
 * user's machine goes through. The same override the Playwright config takes, so
 * a machine whose browsers are not the build Playwright would fetch for itself
 * names them once
 */
export const headlessChromiumPath =
	process.env.JISCRIBE_E2E_CHROMIUM_PATH ?? chromium.executablePath();

/**
 * Whether the host can start a window-less Chromium here. Chromium refuses to
 * start as root without `--no-sandbox`, and the launcher passes none on purpose
 * (a user's machine is not root), so as root only an executable that adds it
 * itself will do — which is what JISCRIBE_E2E_CHROMIUM_PATH names on such a
 * machine
 */
export const canStartHeadlessChromium =
	typeof process.getuid !== "function" ||
	process.getuid() !== 0 ||
	process.env.JISCRIBE_E2E_CHROMIUM_PATH !== undefined;

/** Why a spec needing a window-less Chromium skips when there is none to be had */
export const NO_HEADLESS_CHROMIUM_REASON =
	"Chromium will not start as root, and the launcher passes no --no-sandbox; name one that adds it in JISCRIBE_E2E_CHROMIUM_PATH";
