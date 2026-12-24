import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { FILE_API_PATHNAME } from "../../src/shared/fileApiRoute";
import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectNoFileState,
	expectNoViewerError,
	fileStateNotice,
	selectObject,
	test,
	warningNotice,
} from "../support/fixtures";
import { holdNextWriteAnswer } from "../support/heldWriteAnswer";

/** One large nudge, which the canvas moves the selection by */
const NUDGE_STEP = 10;

/**
 * The start of what the viewer says of a write that did not reach the host
 * (src/viewer/useDocSync.ts). Repeated here rather than imported, since it belongs
 * to the module the page is built from
 */
const SAVE_FAILED_PREFIX = "保存に失敗しました";

/**
 * What the viewer's notice says when a newer file changed the object an edit it
 * has not saved yet was made to, the object's name following it
 * (MERGE_CONFLICT_MESSAGE_PREFIX in src/viewer/mergeConflictMessage.ts)
 */
const MERGE_CONFLICT_PREFIX =
	"他の編集で更新されたため、次の変更は保存されませんでした: ";

/**
 * How long the edit is given to reach the file once the host can be reached again.
 * Longer than the viewer's retry backoff tops out at (SAVE_RETRY_MAX_DELAY_MS,
 * 10 s), so that the test waits on the retry and not on anything it does itself
 */
const RESENT_WITHIN_MS = 15_000;

/** Past the retries a write still owed would have made by then (from 1 s, doubling) */
const PAST_RETRY_MS = 5_000;

/** Long enough for the frame of a write that landed to have reached the page */
const PAST_ECHO_MS = 1_000;

// A regression for a write that failed on the way being given up for good. The
// edit stayed on screen and out of the file, nothing sent it again once the host
// could be reached, and the next frame for the same file drew over it and took the
// error down — so the edit went without a word.

test("sends an edit again once its write stops being cut off", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);

	let isWriteCutOff = true;
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() === "PUT" && isWriteCutOff) {
				await route.abort();
				return;
			}
			await route.continue();
		},
	);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);
	expect((await workspace.readDoc(filePath)).root[0].x).toBe(SINGLE_RECT.x);

	isWriteCutOff = false;

	await expect
		.poll(async () => (await workspace.readDoc(filePath)).root[0].x, {
			timeout: RESENT_WITHIN_MS,
			message: "the edit reaches the file with nothing more done in the page",
		})
		.toBe(SINGLE_RECT.x + NUDGE_STEP);
	await expectNoViewerError(page);
});

test("saves an edit made just before going offline once back online", async ({
	page,
	context,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	// Inside the save debounce, so that the write goes out with the network gone
	await context.setOffline(true);
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);

	await context.setOffline(false);

	await expect
		.poll(async () => (await workspace.readDoc(filePath)).root[0].x, {
			timeout: RESENT_WITHIN_MS,
			message: "the edit reaches the file once the network is back",
		})
		.toBe(SINGLE_RECT.x + NUDGE_STEP);
	await expectNoViewerError(page);
});

test("says so when a tool's write to the same object wins over an edit that could not be saved", async ({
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

	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() === "PUT") {
				await route.abort();
				return;
			}
			await route.continue();
		},
	);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);

	const edited = await mcp.callTool("set_texts", {
		path: filePath,
		entries: [{ id: SINGLE_RECT.id, text: "from the AI" }],
	});
	expect(edited.isError).toBe(false);

	// Named by the text the tool gave it, which is what the page now draws. The
	// failed write is no longer owed, so what was said of it goes too
	await expect(warningNotice(page)).toHaveText(
		`${MERGE_CONFLICT_PREFIX}「from the AI」`,
	);
	await expectNoFileState(page);
});

// An edit taken back leaves nothing to save, so a write that failed for it is not owed
// any more: a retry would go on for good with nothing to send, and the failure would
// stay on screen over a file that holds just what is drawn.
for (const { failure, status } of [
	{ failure: "is to be sent again", status: 503 },
	{ failure: "is not to be sent again", status: 403 },
]) {
	test(`takes a failed save down once the edit is undone, when the write ${failure}`, async ({
		page,
		canvas,
		mcp,
		workspace,
		openInViewer,
	}) => {
		// Written by a tool, so that the page has the very text it would write itself
		const filePath = join(workspace.dirPath, "drawing.jis.json");
		await openInViewer(filePath);
		const added = await mcp.callTool("add_objects", {
			path: filePath,
			objects: [{ type: "rect", x: 40, y: 40, width: 120, height: 80 }],
		});
		expect(added.isError).toBe(false);
		const rectId = String((await workspace.readDoc(filePath)).root[0].id);
		await expect(canvas.objectById(rectId)).toBeVisible();
		let writeCount = 0;
		await page.route(
			(url) => url.pathname === FILE_API_PATHNAME,
			async (route) => {
				if (route.request().method() === "PUT") {
					writeCount += 1;
					await route.fulfill({ status, json: { error: "not now" } });
					return;
				}
				await route.continue();
			},
		);

		await selectObject(canvas, rectId);
		await canvas.nudge("right", { large: true });
		await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);

		await page.keyboard.press("Control+z");
		await expectNoViewerError(page);
		const writeCountAtUndo = writeCount;
		await page.waitForTimeout(PAST_RETRY_MS);
		expect(writeCount).toBe(writeCountAtUndo);
		await expectNoViewerError(page);
	});
}

// The text cannot tell that an edit was taken back when the page would have written
// the file otherwise in the first place. Taken for an edit still, the undo was written
// out, and what the page could not take of the file was lost to it.
test("leaves a file it would write otherwise as it was once the edit is undone", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const originalText = JSON.stringify({
		...singleRectDoc(),
		root: [{ ...singleRectDoc().root[0], zzUnknown: 1 }],
	});
	const filePath = await workspace.writeText("drawing.jis.json", originalText);
	await openInViewer(filePath);
	let isRefusing = true;
	await page.route(
		(url) => url.pathname === FILE_API_PATHNAME,
		async (route) => {
			if (route.request().method() === "PUT" && isRefusing) {
				await route.fulfill({ status: 403, json: { error: "not now" } });
				return;
			}
			await route.continue();
		},
	);
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);

	isRefusing = false;
	await page.keyboard.press("Control+z");
	await expectNoFileState(page);
	await page.keyboard.press("Control+s");
	await expect(page.getByRole("status")).toHaveText("変更は自動で保存されます");
	expect(await readFile(filePath, "utf8")).toBe(originalText);
});

// The page has seen the file hold the write by its frame, so the text before it is not
// what the file holds, whatever became of the answer.
test("saves an edit taken back after a write whose answer alone was lost", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);
	const heldAnswer = await holdNextWriteAnswer(page);
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await heldAnswer.written;
	await page.waitForTimeout(PAST_ECHO_MS);
	expect((await workspace.readDoc(filePath)).root[0].x).toBe(
		SINGLE_RECT.x + NUDGE_STEP,
	);

	await page.keyboard.press("Control+z");
	// Past the save debounce, so that the write of it waits on the one held back
	await page.waitForTimeout(PAST_ECHO_MS);
	heldAnswer.lose();

	await expect
		.poll(async () => (await workspace.readDoc(filePath)).root[0].x)
		.toBe(SINGLE_RECT.x);
	await expectNoViewerError(page);
});
