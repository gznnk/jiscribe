import type { Page } from "@playwright/test";

import type {
	Camera,
	CanvasCommitInfo,
	CanvasConfig,
	CanvasDoc,
	CanvasSidebarsState,
} from "../../src";

/** What a spec has the harness's canvas mounted with, in place of the page's own (openHarness). */
export type HarnessStart = {
	/** The document it opens on, as `.jis.json` text; an empty drawing when left out. */
	docText?: string;
	/** Laid over the config the page gives its canvas. */
	initialConfig?: Pick<CanvasConfig, "objectTypes" | "sidebars" | "viewport">;
	autoFocus?: boolean;
	/**
	 * Has the host hand every commit back at once, as a copy under the commit's nonce: what
	 * one does that keeps the document in another process.
	 */
	isEchoing?: boolean;
	/** Has the host take undo and redo over (`onUndo` / `onRedo`); it changes nothing by them. */
	hasOwnHistory?: boolean;
	/** Has the host put a slot of its own first on the toolbar: a button counting its presses, and an input. */
	hasToolbarSlot?: boolean;
	/** Has the host pass `toolbar.show: false`. */
	isToolbarHidden?: boolean;
};

/** Everything the canvas has handed its host, in order. */
export type HarnessReports = {
	commits: CanvasDoc[];
	/** What came with each of the commits. */
	commitInfos: CanvasCommitInfo[];
	/** The steps asked of a host with a history of its own ({@link HarnessStart}). */
	historyRequests: ("undo" | "redo")[];
	selections: string[][];
	viewports: Camera[];
	sidebars: CanvasSidebarsState[];
};

/** How a {@link HarnessStart} reaches the harness, and how the reports come back. */
export type HarnessStartWindow = {
	__harnessStart?: HarnessStart;
	__harnessReports?: HarnessReports;
};

/**
 * Opens the harness with its canvas mounted as `start` says, and has it keep what the
 * canvas hands its host for {@link readHarnessReports}. A page opened otherwise passes the
 * canvas none of those callbacks.
 *
 * @param start - What the canvas is mounted with; it goes through JSON
 * @param search - Query string selecting a variant of the page (mountPluginHarness). With
 *   "?multi" only `docText` of the start is used, on both canvases, and nothing is reported
 */
export const openHarness = async (
	page: Page,
	start: HarnessStart,
	search = "",
): Promise<void> => {
	await page.addInitScript((harnessStart) => {
		(window as HarnessStartWindow).__harnessStart = harnessStart;
	}, start);
	await page.goto(`/${search}`, { waitUntil: "networkidle" });
};

/** What the canvas has handed its host so far, on a page opened by {@link openHarness}. */
export const readHarnessReports = (page: Page): Promise<HarnessReports> =>
	page.evaluate(() => {
		const reports = (window as HarnessStartWindow).__harnessReports;
		if (!reports) {
			throw new Error("the page was not opened by openHarness");
		}
		return reports;
	});
