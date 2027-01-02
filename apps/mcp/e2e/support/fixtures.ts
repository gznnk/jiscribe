// The fixture the specs are written against: an MCP client on the real server, a
// temporary workspace holding the .jis files, and a browser page showing the viewer
// that server put up.
//
// What the browser adds is the half the vitest suite cannot reach — the page that
// draws the file, writes a person's edits back, and answers the tools only a drawn
// canvas can answer. Everything in front of it is the shipped server: the tool
// registration, the host, the file watch and the write-back are the ones a real
// client talks to (./mcpStdioClient explains why it is a process of its own).

import { basename } from "node:path";

import {
	CanvasDriver,
	selectors,
	TIMED_NOTICE_DURATIONS_MS,
} from "@jiscribe/canvas/testing";
import {
	test as base,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";

import { connectMcpStdioClient, type McpStdioClient } from "./mcpStdioClient";
import {
	createTempCanvasWorkspace,
	type TempCanvasWorkspace,
} from "../../src/__tests__/tempCanvasWorkspace";

/**
 * The URL `open_canvas` reports, which is the page to navigate to. It closes the
 * sentence, so the match runs to the first space after it
 */
const VIEWER_URL_PATTERN = /viewer: (\S+)/;

/**
 * How long to wait for the host to give its port back once the page is gone. It
 * covers the WebSocket close reaching the host and nothing else: the host's own
 * hour-long grace is not on this path, since `close_canvas` folds it outright
 */
const HOST_STOP_TIMEOUT_MS = 10_000;

/**
 * Waits until the toolbar (or, while view-only, the bar above the canvas) names
 * this file. It is the one place the viewer says which file it is drawing, so
 * reaching it also means the document frame arrived.
 *
 * @param page The viewer page
 * @param fileName The file's base name, which is all the label draws (the whole
 *   path is only in its tooltip)
 */
export async function expectFileOnDisplay(
	page: Page,
	fileName: string,
): Promise<void> {
	await expect(page.locator(".viewer-file-name")).toHaveText(fileName);
}

/**
 * Asserts the viewer is telling of nothing wrong: the canvas has not thrown, and
 * no state of the file, no warning and nothing an edit would lose from the file is
 * up, minimized or not. Worth stating
 * wherever a test drives an edit through the page: a write that was refused, or
 * an edit that went nowhere, leaves the canvas looking right and says so only
 * there.
 *
 * @param page The viewer page
 */
export async function expectNoViewerError(page: Page): Promise<void> {
	await expect(canvasFailureBar(page)).toHaveCount(0);
	await expectNoFileState(page);
	await expect(warningNotice(page)).toHaveCount(0);
	await expect(lossyContentNotice(page)).toHaveCount(0);
}

/**
 * Asserts nothing is said to be wrong with the file on display. A minimized notice
 * is not in the DOM, so the mark standing for it is looked for too.
 *
 * @param page The viewer page
 */
export async function expectNoFileState(page: Page): Promise<void> {
	await expect(fileStateNotice(page)).toHaveCount(0);
	await expect(page.locator(selectors.minimizedNotices)).toHaveCount(0);
}

/**
 * The bar standing in place of the canvas once it has thrown, which is the only
 * time there is one.
 *
 * @param page The viewer page
 */
export function canvasFailureBar(page: Page): Locator {
	return page.locator(".viewer-error");
}

/**
 * The start of what the viewer says of a write that did not land
 * (src/viewer/useDocSync.ts). Spelled out rather than imported, since it belongs to
 * the module the page is built from
 */
export const SAVE_FAILED_PREFIX = "保存に失敗しました";

/**
 * The notice of what is wrong with the file on display (a broken or missing file, a
 * write that failed), which stays up until it is resolved.
 *
 * @param page The viewer page
 */
export function fileStateNotice(page: Page): Locator {
	return page.locator(
		selectors.notice({ source: "host", lifetime: "untilCleared" }),
	);
}

/**
 * The notice of what an edit would drop from the file on display or rewrite in it,
 * which stays up until the person closes it.
 *
 * @param page The viewer page
 */
export function lossyContentNotice(page: Page): Locator {
	return page.locator(
		selectors.notice({ source: "host", lifetime: "untilDismissed" }),
	);
}

/** How long a notice saying edits did not reach the file stays up */
export const LOST_EDITS_NOTICE_DURATION_MS = TIMED_NOTICE_DURATIONS_MS.warning;

/**
 * Matches the viewer's warning notices, for a script running in the page; a test
 * takes {@link warningNotice}
 */
export const WARNING_NOTICE_SELECTOR = selectors.notice({
	source: "host",
	lifetime: "timed",
	role: "alert",
});

/**
 * The viewer's warning notices: edits of the person's that did not reach the
 * file, content a save lost from it, and a host action the host refused. They are
 * alerts, where the Ctrl+S
 * notice is a status, and unlike a file's state they go on their own.
 *
 * @param page The viewer page
 */
export function warningNotice(page: Page): Locator {
	return page.locator(WARNING_NOTICE_SELECTOR);
}

/**
 * Clicks one drawn object in the middle to select it.
 *
 * The driver works in content coordinates and converts them against the canvas
 * origin it measured last, so a box read straight out of the DOM cannot be handed
 * back to it until the driver has measured once. `deselect` is the cheapest call
 * that measures, and what it asserts — that nothing is selected — already holds on
 * a page just opened.
 *
 * @param canvas The driver over the viewer page
 * @param id The object's `data-id`, which is the id the .jis file gives it
 */
export async function selectObject(
	canvas: CanvasDriver,
	id: string,
): Promise<void> {
	await canvas.deselect();
	const box = await canvas.objectById(id).boundingBox();
	if (box === null) {
		throw new Error(`${id} is not drawn, so it cannot be selected`);
	}
	await canvas.selectAt(
		canvas.toContent({ x: box.x + box.width / 2, y: box.y + box.height / 2 }),
	);
}

/**
 * The middle of one drawn object, in the driver's content coordinates. Measures the
 * canvas origin first, for the reason {@link selectObject} gives, so it also leaves
 * nothing selected.
 *
 * @param canvas The driver over the viewer page
 * @param id The object's `data-id`
 */
export async function objectCenter(
	canvas: CanvasDriver,
	id: string,
): Promise<{ x: number; y: number }> {
	await canvas.deselect();
	const box = await canvas.objectById(id).boundingBox();
	if (box === null) {
		throw new Error(`${id} is not drawn, so it has no middle`);
	}
	return canvas.toContent({
		x: box.x + box.width / 2,
		y: box.y + box.height / 2,
	});
}

/**
 * Closes the window and folds the host, so the next test finds the default port
 * free.
 *
 * `close_canvas` closes a window by asking the page to close itself, and Chromium
 * refuses that for a page it was navigated to rather than opened by script — so the
 * first call reports the window as still open and deliberately leaves the host up
 * for it. Closing the page from here is what drops the socket, and the call after
 * it finds nothing left to close.
 */
async function closeViewerAndHost(
	mcp: McpStdioClient,
	page: Page,
): Promise<void> {
	await mcp.callTool("close_canvas", {});
	if (!page.isClosed()) {
		await page.close();
	}
	await expect
		.poll(async () => (await mcp.callTool("close_canvas", {})).text, {
			timeout: HOST_STOP_TIMEOUT_MS,
			message: "the canvas host gives its port back once no window is left",
		})
		.not.toContain("error:");
}

export type ViewerOptions = {
	/**
	 * Environment entries for the server process, on top of this one's. Declared as
	 * an option so a spec needing a different server (`JISCRIBE_MCP_BROWSER` for the
	 * headless viewer) sets it with `test.use` rather than reaching into
	 * `process.env`, which would outlive the spec
	 */
	mcpEnv: Record<string, string>;
};

export type ViewerFixtures = {
	/** A temporary directory of its own per test, with the .jis files in it */
	workspace: TempCanvasWorkspace;
	/** A client on the built server, with the real host behind `open_canvas` */
	mcp: McpStdioClient;
	/**
	 * The canvas kit's driver over the viewer page. Built without its `goto`, which
	 * expects a harness dev server at the base URL; here the page belongs to the
	 * host, and `openInViewer` is what navigates to it
	 */
	canvas: CanvasDriver;
	/**
	 * Opens a file through `open_canvas` and points the browser at the viewer it
	 * reports, returning once the canvas is drawing that file.
	 *
	 * @param filePath Absolute path of the .jis file. One that is not there yet is
	 *   created as an empty canvas, which is what the tool does for the AI
	 */
	openInViewer: (filePath: string) => Promise<void>;
};

export const test = base.extend<ViewerOptions & ViewerFixtures>({
	mcpEnv: [{}, { option: true }],

	// Playwright reads a fixture's dependencies off this destructuring pattern, so
	// it stays even with nothing in it
	// eslint-disable-next-line no-empty-pattern
	workspace: async ({}, use) => {
		const workspace = await createTempCanvasWorkspace();
		await use(workspace);
		await workspace.remove();
	},

	mcp: async ({ page, mcpEnv }, use) => {
		const mcp = await connectMcpStdioClient(mcpEnv);
		await use(mcp);
		await closeViewerAndHost(mcp, page);
		await mcp.close();
	},

	canvas: async ({ page }, use) => {
		await use(new CanvasDriver(page));
	},

	openInViewer: async ({ page, mcp }, use) => {
		await use(async (filePath: string) => {
			const { text, isError } = await mcp.callTool("open_canvas", {
				path: filePath,
			});
			if (isError || text.startsWith("error:")) {
				throw new Error(`open_canvas refused ${filePath}: ${text}`);
			}
			const matched = VIEWER_URL_PATTERN.exec(text);
			if (matched === null) {
				throw new Error(`open_canvas answered without a viewer URL: ${text}`);
			}
			await page.goto(matched[1]);
			await expectFileOnDisplay(page, basename(filePath));
		});
	},
});

export { expect } from "@playwright/test";
