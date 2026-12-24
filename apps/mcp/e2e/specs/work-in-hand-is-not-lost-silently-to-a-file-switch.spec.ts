import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { DRAG_RELEASE_WAIT_MS } from "../../src/viewer/dragReleaseWait";
import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectFileOnDisplay,
	expectNoFileState,
	expectNoViewerError,
	objectCenter,
	test,
	WARNING_NOTICE_SELECTOR,
	warningNotice,
} from "../support/fixtures";

/** How far the rectangle is dragged, in screen pixels */
const DRAG_DX = 70;

/**
 * How long the button stays down after open_canvas is called: well inside the
 * stretch the page waits for a drag to be let go before it answers the flush
 */
const RELEASE_AFTER_MS = 300;

/**
 * What open_canvas may take while a marquee is held: under the viewer's wait for a
 * drag to be let go, with room for the switch itself
 */
const MARQUEE_SWITCH_LIMIT_MS = DRAG_RELEASE_WAIT_MS - 300;

/** The notice's text for what a switch took from under the person's hands */
const lostInHandPattern = (fileName: string, whatWasLost: string): RegExp =>
	new RegExp(`^${fileName}: .*${whatWasLost}.*保存されませんでした$`);

/** What the page leaves on its window for the cross-directory spec to read */
type NoticeLogWindow = Window & { lostEditsNoticeTexts: string[] };

/**
 * Records the text of every notice of lost edits put up, so that one gone again a
 * moment later still counts, and one said twice counts twice
 *
 * @param noticeSelector WARNING_NOTICE_SELECTOR, handed over since this runs in the
 *   page
 */
const installLostEditsNoticeLog = (noticeSelector: string): void => {
	const logWindow = window as unknown as NoticeLogWindow;
	logWindow.lostEditsNoticeTexts = [];
	new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			for (const addedNode of mutation.addedNodes) {
				if (!(addedNode instanceof Element)) {
					continue;
				}
				const notices = addedNode.matches(noticeSelector)
					? [addedNode]
					: [...addedNode.querySelectorAll(noticeSelector)];
				for (const notice of notices) {
					logWindow.lostEditsNoticeTexts.push(notice.textContent ?? "");
				}
			}
		}
	}).observe(document, { subtree: true, childList: true });
};

/** The texts the log above has recorded */
const readLostEditsNoticeLog = async (page: Page): Promise<string[]> =>
	await page.evaluate(
		() => (window as unknown as NoticeLogWindow).lostEditsNoticeTexts,
	);

/** Presses the rectangle and drags it, leaving the button down */
async function dragWithoutReleasing(page: Page): Promise<void> {
	const rect = page.locator(`[data-id="${SINGLE_RECT.id}"]`).first();
	const box = await rect.boundingBox();
	if (box === null) {
		throw new Error(`${SINGLE_RECT.id} is not drawn, so it cannot be dragged`);
	}
	const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	await page.mouse.move(center.x, center.y);
	await page.mouse.down();
	await page.mouse.move(center.x + DRAG_DX, center.y, { steps: 6 });
	// A move drag shifts the wrapper <g> around the shape and leaves the shape's
	// own transform at its start value until the drop (MovePreview), so the drag
	// is seen in where the shape is drawn, not in its attribute
	await expect
		.poll(async () => (await rect.boundingBox())?.x ?? box.x)
		.toBeGreaterThan(box.x);
}

// A regression for work a person had in hand when open_canvas moved the page to
// another file: the canvas drops a drag in progress and closes the text editor when
// it takes a new document, so neither ever reached the file, and nothing said so.

test("a drag let go shortly after open_canvas lands in the file it was made on", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = join(workspace.dirPath, "c.jis.json");
	await openInViewer(firstPath);

	await dragWithoutReleasing(page);
	const opening = mcp.callTool("open_canvas", { path: secondPath });
	// There is no event to wait on: the point is the button staying down while the
	// host asks for the flush
	await page.waitForTimeout(RELEASE_AFTER_MS);
	await page.mouse.up();
	expect((await opening).isError).toBe(false);
	await expectFileOnDisplay(page, "c.jis.json");

	expect((await workspace.readDoc(firstPath)).root[0].x).toBeGreaterThan(
		SINGLE_RECT.x,
	);
	expect((await workspace.readDoc(secondPath)).root).toEqual([]);
	await expectNoViewerError(page);
});

test("a drag still held when the file switches is said to be lost", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = join(workspace.dirPath, "c.jis.json");
	await openInViewer(firstPath);

	await dragWithoutReleasing(page);
	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);
	await expectFileOnDisplay(page, "c.jis.json");
	await page.mouse.up();

	await expect(warningNotice(page)).toHaveText(
		lostInHandPattern("a.jis.json", "ドラッグ中の操作"),
	);
	expect((await workspace.readDoc(firstPath)).root[0].x).toBe(SINGLE_RECT.x);
	expect((await workspace.readDoc(secondPath)).root).toEqual([]);
});

test("a marquee still held when the file switches is not said to be lost", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = join(workspace.dirPath, "c.jis.json");
	await openInViewer(firstPath);

	const box = await page
		.locator(`[data-id="${SINGLE_RECT.id}"]`)
		.first()
		.boundingBox();
	if (box === null) {
		throw new Error(`${SINGLE_RECT.id} is not drawn, so it cannot be found`);
	}
	// From the background below-right of the rectangle (above-left is the chrome),
	// back over it
	const start = { x: box.x + box.width + 40, y: box.y + box.height + 40 };
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
		steps: 6,
	});
	await expect(page.getByTestId("marquee-rect")).toBeVisible();

	const openStartedAt = performance.now();
	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);
	// The flush does not hold the switch for the drag to be let go, as it does for
	// one that edits
	expect(performance.now() - openStartedAt).toBeLessThan(
		MARQUEE_SWITCH_LIMIT_MS,
	);
	await expectFileOnDisplay(page, "c.jis.json");
	await page.mouse.up();

	await expect(warningNotice(page)).toHaveCount(0);
	expect((await workspace.readDoc(firstPath)).root[0].x).toBe(SINGLE_RECT.x);
});

test("text still being typed when the file switches is said to be lost", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const secondPath = join(workspace.dirPath, "c.jis.json");
	await openInViewer(firstPath);

	await canvas.typeTextAt(await objectCenter(canvas, SINGLE_RECT.id), " typed");
	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);
	await expectFileOnDisplay(page, "c.jis.json");

	await expect(warningNotice(page)).toHaveText(
		lostInHandPattern("a.jis.json", "入力中のテキスト"),
	);
	expect((await workspace.readDoc(firstPath)).root[0].text).toBe("hello");
	expect((await workspace.readDoc(secondPath)).root).toEqual([]);
});

// Across directories the host restarts, and the page stays on the previous file
// until it has reconnected. An edit finished in that stretch is written with the
// previous host's token, which the new host refuses: that refusal is the same edit
// lost to the switch, and was shown as a raw "invalid session token" on top of it.
test("an edit refused by the host of another directory is said to be lost once, in plain words", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	await page.addInitScript(installLostEditsNoticeLog, WARNING_NOTICE_SELECTOR);
	await mkdir(join(workspace.dirPath, "one"));
	await mkdir(join(workspace.dirPath, "two"));
	const firstPath = await workspace.writeDoc(
		join("one", "a.jis.json"),
		singleRectDoc(),
	);
	const secondPath = join(workspace.dirPath, "two", "b.jis.json");
	// The page's second socket — the one to the new host — is held off the host
	// until the edit has been refused, which keeps the page on the previous file for
	// it. A route only takes the sockets of a page loaded after it is in place
	let socketCount = 0;
	let releaseSocket = (): void => {};
	let resolveSocketHeld = (): void => {};
	const isSocketHeld = new Promise<void>((resolveHeld) => {
		resolveSocketHeld = resolveHeld;
	});
	await page.routeWebSocket(/\/ws\b/, (socketRoute) => {
		socketCount += 1;
		if (socketCount === 1) {
			socketRoute.connectToServer();
			return;
		}
		releaseSocket = () => {
			socketRoute.connectToServer();
		};
		resolveSocketHeld();
	});
	await openInViewer(firstPath);

	await canvas.typeTextAt(await objectCenter(canvas, SINGLE_RECT.id), " typed");
	const opening = mcp.callTool("open_canvas", { path: secondPath });
	await isSocketHeld;
	await canvas.commitText();
	await expect(warningNotice(page)).toHaveText(
		lostInHandPattern("a.jis.json", "直前の変更"),
	);

	releaseSocket();
	expect((await opening).isError).toBe(false);
	await expectFileOnDisplay(page, "b.jis.json");
	// The page has taken the next document, which is when the loss would be said a
	// second time; the refusal itself is not shown at all
	await expectNoFileState(page);
	const noticeTexts = await readLostEditsNoticeLog(page);
	expect(noticeTexts).toHaveLength(1);
	expect(noticeTexts[0]).toMatch(lostInHandPattern("a.jis.json", "直前の変更"));
	expect((await workspace.readDoc(firstPath)).root[0].text).toBe("hello");
});

test("text still being typed when the page moves to another directory is said to be lost once", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	await page.addInitScript(installLostEditsNoticeLog, WARNING_NOTICE_SELECTOR);
	await mkdir(join(workspace.dirPath, "one"));
	await mkdir(join(workspace.dirPath, "two"));
	const firstPath = await workspace.writeDoc(
		join("one", "a.jis.json"),
		singleRectDoc(),
	);
	const secondPath = join(workspace.dirPath, "two", "b.jis.json");
	await openInViewer(firstPath);

	await canvas.typeTextAt(await objectCenter(canvas, SINGLE_RECT.id), " typed");
	expect(
		(await mcp.callTool("open_canvas", { path: secondPath })).isError,
	).toBe(false);
	await expectFileOnDisplay(page, "b.jis.json");

	await expect(warningNotice(page)).toHaveText(
		lostInHandPattern("a.jis.json", "入力中のテキスト"),
	);
	expect(await readLostEditsNoticeLog(page)).toHaveLength(1);
	expect((await workspace.readDoc(firstPath)).root[0].text).toBe("hello");
});
