import { selectors } from "@jiscribe/canvas/testing";
import type { Page } from "@playwright/test";

import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectNoViewerError,
	objectCenter,
	selectObject,
	test,
	warningNotice,
} from "../support/fixtures";
import {
	canStartHeadlessChromium,
	headlessChromiumPath,
	NO_HEADLESS_CHROMIUM_REASON,
} from "../support/headlessChromium";

/** What Ctrl+S is answered with while the canvas can be edited */
const AUTO_SAVE_NOTICE = "変更は自動で保存されます";

/**
 * Long enough for a frame the host has sent to reach the page and for the page to
 * have acted on it. Waited out on time where what is checked is that nothing
 * showed up, with a positive check after it
 */
const PAST_FRAME_MS = 300;

/** The bar the page puts above a view-only canvas, holding the file name */
const viewOnlyBar = (page: Page) => page.locator(".viewer-view-only-bar");

// open_canvas with viewOnly makes the person's window one to look at only: the
// canvas pans and zooms and draws no toolbar, and the page puts the file name in
// a bar of its own. Nothing in the page takes it back; the next open_canvas
// without viewOnly does.

test("takes the editing away on a view-only open, and gives it back on an open without it", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);
	await expect(page.locator(selectors.toolbar).first()).toBeVisible();
	await expect(viewOnlyBar(page)).toHaveCount(0);

	const opened = await mcp.callTool("open_canvas", {
		path: filePath,
		viewOnly: true,
	});
	expect(opened.text).toContain("(view-only:");

	await expect(viewOnlyBar(page)).toBeVisible();
	await expect(page.locator(selectors.toolbar)).toHaveCount(0);
	await expect(viewOnlyBar(page).locator(".viewer-file-name")).toHaveText(
		"drawing.jis.json",
	);
	await expect(viewOnlyBar(page)).toContainText("閲覧専用");
	await canvas.clickAt(await objectCenter(canvas, SINGLE_RECT.id));
	expect(await canvas.hasAnyControl()).toBe(false);
	// There is nothing to save by hand, so the notice saying so is not put up
	await page.keyboard.press("Control+s");
	await page.waitForTimeout(PAST_FRAME_MS);
	// Read once rather than retried: the notice goes on its own after 2 s
	expect(await page.getByRole("status").count()).toBe(0);

	const reopened = await mcp.callTool("open_canvas", { path: filePath });
	expect(reopened.text).not.toContain("view-only");

	await expect(viewOnlyBar(page)).toHaveCount(0);
	await expect(page.locator(selectors.toolbar).first()).toBeVisible();
	await expect(page.locator(".viewer-file-name")).toHaveText(
		"drawing.jis.json",
	);
	await selectObject(canvas, SINGLE_RECT.id);
	await page.keyboard.press("Control+s");
	await expect(page.getByRole("status")).toHaveText(AUTO_SAVE_NOTICE);
	await expectNoViewerError(page);
});

test("lets a drag under way finish before it turns view-only, and keeps the move", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);

	const from = await objectCenter(canvas, SINGLE_RECT.id);
	const halfway = { x: from.x + 60, y: from.y + 40 };
	const to = { x: from.x + 150, y: from.y + 100 };
	await canvas.dragInspecting(from, halfway, async () => {
		const opened = await mcp.callTool("open_canvas", {
			path: filePath,
			viewOnly: true,
		});
		expect(opened.text).toContain("(view-only:");
		// The frame has reached the page, and it is waiting for the drag
		await page.waitForTimeout(PAST_FRAME_MS);
		expect(await viewOnlyBar(page).count()).toBe(0);
		const toScreen = canvas.toScreen(to);
		await page.mouse.move(toScreen.x, toScreen.y, { steps: 5 });
	});

	await expect(viewOnlyBar(page)).toBeVisible();
	await expect
		.poll(
			async () =>
				Number((await workspace.readDoc(filePath)).root[0].x) >
				SINGLE_RECT.x + 120,
			{ message: "the file holds the whole drag" },
		)
		.toBe(true);
	await expectNoViewerError(page);
});

test("turns view-only over a drag held past the wait, and says the drag was dropped", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);

	const from = await objectCenter(canvas, SINGLE_RECT.id);
	await canvas.dragInspecting(
		from,
		{ x: from.x + 60, y: from.y + 40 },
		async () => {
			await mcp.callTool("open_canvas", { path: filePath, viewOnly: true });
			// Past the page's wait for the drag (DRAG_RELEASE_WAIT_MS), still held
			await expect(viewOnlyBar(page)).toBeVisible();
		},
	);

	await expect(warningNotice(page)).toHaveText(
		"閲覧専用に切り替わったため、ドラッグ中の操作は取り消されました",
	);
	await page.waitForTimeout(PAST_FRAME_MS);
	expect((await workspace.readDoc(filePath)).root[0].x).toBe(SINGLE_RECT.x);
});

test.describe("in a window nobody can see", () => {
	test.use({ mcpEnv: { JISCRIBE_MCP_BROWSER: headlessChromiumPath } });

	test("is not view-only, so the AI can still select through it", async ({
		mcp,
		workspace,
	}) => {
		test.skip(!canStartHeadlessChromium, NO_HEADLESS_CHROMIUM_REASON);
		const filePath = await workspace.writeDoc(
			"drawing.jis.json",
			singleRectDoc(),
		);

		const opened = await mcp.callTool("open_canvas", {
			path: filePath,
			headless: true,
			viewOnly: true,
		});
		expect(opened.text).toContain("headless viewer");
		expect(opened.text).not.toContain("view-only");

		const selected = await mcp.callTool("select_objects", {
			ids: [SINGLE_RECT.id],
		});
		expect(selected.text).toBe(`selected "${SINGLE_RECT.id}"`);
		const closed = await mcp.callTool("close_canvas", {});
		expect(closed.text).toContain("stopped the local server");
	});
});
