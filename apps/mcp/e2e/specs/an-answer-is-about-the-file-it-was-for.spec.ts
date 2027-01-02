import { selectors } from "@jiscribe/canvas/testing";
import type { Page } from "@playwright/test";

import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectFileOnDisplay,
	SAVE_FAILED_PREFIX,
	selectObject,
	test,
	warningNotice,
} from "../support/fixtures";
import { holdNextWriteAnswer } from "../support/heldWriteAnswer";
import { installNoticeLog, readNoticeLog } from "../support/noticeLog";

/** One large nudge, which the canvas moves the selection by */
const NUDGE_STEP = 10;

/** Long enough for the page to have acted on an answer or a frame it was given */
const PAST_REACTION_MS = 500;

/**
 * Keeps the page from hearing that the host has put a file on display.
 *
 * @param page The viewer page, before it is navigated
 * @param fileName The file, at the root of the workspace
 */
const dropFramesOf = async (page: Page, fileName: string): Promise<void> => {
	await page.routeWebSocket(/\/ws\b/, (socketRoute) => {
		const server = socketRoute.connectToServer();
		server.onMessage((message) => {
			const frame = JSON.parse(String(message)) as { relPath?: string };
			if (frame.relPath !== fileName) {
				socketRoute.send(message);
			}
		});
	});
};

// The host gives up on the flush before a switch after a few seconds, so the answer
// to a write can come once the page is on another file. What it says is about the
// file it was sent for.

test("an edit of the file on display is saved when the answer about the one before comes after it", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	await openInViewer(firstPath);
	const heldAnswer = await holdNextWriteAnswer(page);
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });

	// The very text just written, so that the text cannot tell the two files apart
	const secondPath = await workspace.writeText(
		"b.jis.json",
		await heldAnswer.written,
	);
	await mcp.callTool("open_canvas", { path: secondPath });
	await expectFileOnDisplay(page, "b.jis.json");
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	// The canvas hands the edit over a render later
	await page.waitForTimeout(PAST_REACTION_MS);
	heldAnswer.answer();

	await expect
		.poll(async () => (await workspace.readDoc(secondPath)).root[0].x)
		.toBe(SINGLE_RECT.x + 2 * NUDGE_STEP);
	expect((await workspace.readDoc(firstPath)).root[0].x).toBe(
		SINGLE_RECT.x + NUDGE_STEP,
	);
});

test("a write that fails once the page is on the next file is not said to have failed there", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await installNoticeLog(page, selectors.notice({ source: "host" }));
	await openInViewer(firstPath);
	const heldAnswer = await holdNextWriteAnswer(page);
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await heldAnswer.written;

	await mcp.callTool("open_canvas", { path: secondPath });
	await expectFileOnDisplay(page, "b.jis.json");
	// An edit owed to this file, so that the late failure could be mistaken for its own
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await page.waitForTimeout(PAST_REACTION_MS);
	heldAnswer.lose();

	await expect
		.poll(async () => (await workspace.readDoc(secondPath)).root[0].x)
		.toBe(SINGLE_RECT.x + NUDGE_STEP);
	await page.waitForTimeout(PAST_REACTION_MS);
	expect((await readNoticeLog(page)).join("\n")).not.toContain(
		SAVE_FAILED_PREFIX,
	);
});

// The host refuses a write for a file it has moved on from, which the page may not
// have heard of. The edit stays on screen, where nothing but the notice tells that it
// is not in the file.
test("an edit refused while the host was on another file is saved once it is back", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await dropFramesOf(page, "b.jis.json");
	await openInViewer(firstPath);
	await mcp.callTool("open_canvas", { path: secondPath });

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(warningNotice(page)).toContainText("a.jis.json");

	// Not answered as a save that is taken care of
	await page.keyboard.press("Control+s");
	await page.waitForTimeout(PAST_REACTION_MS);
	expect(await page.getByRole("status").count()).toBe(0);
	expect((await workspace.readDoc(firstPath)).root[0].x).toBe(SINGLE_RECT.x);

	await mcp.callTool("open_canvas", { path: firstPath });
	await expect
		.poll(async () => (await workspace.readDoc(firstPath)).root[0].x)
		.toBe(SINGLE_RECT.x + NUDGE_STEP);
	expect((await workspace.readDoc(secondPath)).root[0].x).toBe(SINGLE_RECT.x);
});

test("an edit refused that way is not said lost once more as the next file arrives", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	const thirdPath = await workspace.writeDoc("c.jis.json", singleRectDoc());
	await installNoticeLog(page, selectors.notice({ source: "host" }));
	await dropFramesOf(page, "b.jis.json");
	await openInViewer(firstPath);
	await mcp.callTool("open_canvas", { path: secondPath });
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(warningNotice(page)).toContainText("a.jis.json");

	await mcp.callTool("open_canvas", { path: thirdPath });
	await expectFileOnDisplay(page, "c.jis.json");
	await page.waitForTimeout(PAST_REACTION_MS);

	// The flush before the switch sends it again and is refused, which is said; the
	// arrival of the file adds nothing to that
	expect(await readNoticeLog(page)).toHaveLength(2);
});
