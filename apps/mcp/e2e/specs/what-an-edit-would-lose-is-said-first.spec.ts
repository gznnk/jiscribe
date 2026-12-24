import { selectors } from "@jiscribe/canvas/testing";
import type { Page } from "@playwright/test";

import type { CanvasFileContent } from "../../src/__tests__/tempCanvasWorkspace";
import {
	FILE_API_PATHNAME,
	REVISION_MISMATCH_STATUS,
} from "../../src/shared/fileApiRoute";
import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectFileOnDisplay,
	expectNoViewerError,
	lossyContentNotice,
	selectObject,
	test,
	warningNotice,
} from "../support/fixtures";
import { holdNextWriteAnswer } from "../support/heldWriteAnswer";
import { installNoticeLog, readNoticeLog } from "../support/noticeLog";

/** One large nudge, which the canvas moves the selection by */
const NUDGE_STEP = 10;

/**
 * How long the answer to a write is held back, for the frame of that same write to
 * reach the page first
 */
const PAST_ECHO_MS = 1_000;

/** Past the first retry of a write that failed (SAVE_RETRY_BASE_DELAY_MS, 1 s) */
const PAST_RETRY_MS = 2_000;

/** Long enough for the page to have acted on an answer or a frame it was given */
const PAST_REACTION_MS = 500;

/** The start of what is said of a write that did not land (src/viewer/useDocSync.ts) */
const SAVE_FAILED_PREFIX = "保存に失敗しました";

// What src/viewer/lossyContent.ts says, spelled out: it is the wording under test
const lossyMessage = (count: number): string =>
	`このファイルには、編集すると消えるか書き換わる内容が ${count} 件あります。`;
const lostMessage = (fileName: string, count: number): string =>
	`${fileName}: 読めなかった ${count} 件が、保存でファイルから消えるか書き換わりました。`;
const GONE_MESSAGE =
	"消えるか書き換わる内容は、ファイルの更新で無くなりました。";

/**
 * A document of one rectangle with keys the page does not know, each a piece of
 * content it drops.
 *
 * @param unknownKeys Their names
 * @param rect What to change of SINGLE_RECT, to tell one version of a file from
 *   another by where it is drawn
 */
const lossyDoc = (
	unknownKeys: readonly string[],
	rect: { x?: number } = {},
): CanvasFileContent => ({
	version: 1,
	root: [
		{
			type: "rect",
			...SINGLE_RECT,
			...rect,
			text: "hello",
			...Object.fromEntries(unknownKeys.map((key) => [key, 1])),
		},
	],
});

/** Everything the viewer itself puts up, whichever way it goes */
const HOST_NOTICE_SELECTOR = selectors.notice({ source: "host" });

/** Waits until the rectangle is drawn this far from where SINGLE_RECT puts it */
async function expectRectDrawnMovedBy(
	page: Page,
	startX: number,
	dx: number,
): Promise<void> {
	await expect
		.poll(async () => (await rectBox(page)).x)
		.toBeCloseTo(startX + dx, 0);
}

async function rectBox(page: Page): Promise<{ x: number }> {
	const box = await page
		.locator(`[data-id="${SINGLE_RECT.id}"]`)
		.first()
		.boundingBox();
	if (box === null) {
		throw new Error(`${SINGLE_RECT.id} is not drawn`);
	}
	return box;
}

const isWriteUrl = (url: URL): boolean => url.pathname === FILE_API_PATHNAME;

test("says what an edit would lose, and that it is lost once the edit is saved", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	await installNoticeLog(page, HOST_NOTICE_SELECTOR);
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzFirst", "zzSecond"]),
	);
	await openInViewer(filePath);

	const notice = lossyContentNotice(page);
	await expect(notice.locator(selectors.noticeMessage)).toHaveText(
		lossyMessage(2),
	);
	await notice.locator(selectors.noticeDetailsToggle).click();
	await expect(notice.locator(selectors.noticeDetails)).toContainText(
		"root[0].zzFirst",
	);
	await expect(notice.locator(selectors.noticeDetails)).toContainText(
		"root[0].zzSecond",
	);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(warningNotice(page)).toHaveText(
		lostMessage("drawing.jis.json", 2),
	);
	await expect(notice).toHaveCount(0);
	expect((await workspace.readDoc(filePath)).root).toEqual([
		{
			...singleRectDoc().root[0],
			x: SINGLE_RECT.x + NUDGE_STEP,
		},
	]);

	// Both the answer to the write and its echo say the file holds it, and neither is
	// a newer file that came without the content
	await page.waitForTimeout(PAST_REACTION_MS);
	expect((await readNoticeLog(page)).slice(1)).toEqual([
		lostMessage("drawing.jis.json", 2),
	]);
});

test("goes by the answer to the write when its echo does not come", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	await page.routeWebSocket(/\/ws\b/, (socketRoute) => {
		const server = socketRoute.connectToServer();
		server.onMessage((message) => {
			const frame = JSON.parse(String(message)) as { type: string };
			if (frame.type !== "docChanged") {
				socketRoute.send(message);
			}
		});
	});
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });

	await expect(warningNotice(page)).toHaveText(
		lostMessage("drawing.jis.json", 1),
	);
	await expect(lossyContentNotice(page)).toHaveCount(0);
});

test("goes by the echo of the write when its answer is lost, and does not call it a failure", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	await installNoticeLog(page, HOST_NOTICE_SELECTOR);
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	let writeCount = 0;
	let resolveAnswerLost = (): void => {};
	const isAnswerLost = new Promise<void>((resolveLost) => {
		resolveAnswerLost = resolveLost;
	});
	await page.route(isWriteUrl, async (route) => {
		if (route.request().method() !== "PUT") {
			await route.continue();
			return;
		}
		writeCount += 1;
		await route.fetch();
		await page.waitForTimeout(PAST_ECHO_MS);
		await route.abort();
		resolveAnswerLost();
	});

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await isAnswerLost;
	await page.waitForTimeout(PAST_RETRY_MS);

	expect(writeCount).toBe(1);
	const noticeTexts = await readNoticeLog(page);
	expect(noticeTexts.slice(1)).toEqual([lostMessage("drawing.jis.json", 1)]);
	expect(noticeTexts.join("\n")).not.toContain(SAVE_FAILED_PREFIX);
	await expect(lossyContentNotice(page)).toHaveCount(0);
	expect((await workspace.readDoc(filePath)).root[0].x).toBe(
		SINGLE_RECT.x + NUDGE_STEP,
	);
});

test("puts it down to the save when the file is seen to hold the write only after it failed", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	await installNoticeLog(page, HOST_NOTICE_SELECTOR);
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	let releaseFrames = (): void => {};
	await page.routeWebSocket(/\/ws\b/, (socketRoute) => {
		const server = socketRoute.connectToServer();
		const heldMessages: (string | Buffer)[] = [];
		let isHolding = true;
		releaseFrames = () => {
			isHolding = false;
			for (const message of heldMessages.splice(0)) {
				socketRoute.send(message);
			}
		};
		server.onMessage((message) => {
			const frame = JSON.parse(String(message)) as { type: string };
			if (isHolding && frame.type === "docChanged") {
				heldMessages.push(message);
			} else {
				socketRoute.send(message);
			}
		});
	});
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	const answeredStatuses: number[] = [];
	page.on("response", (response) => {
		if (response.request().method() === "PUT") {
			answeredStatuses.push(response.status());
		}
	});
	const heldAnswer = await holdNextWriteAnswer(page);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await heldAnswer.written;
	heldAnswer.lose();
	// Sent again, it is refused: the file has moved on, by the write itself
	await expect.poll(() => answeredStatuses).toEqual([REVISION_MISMATCH_STATUS]);
	releaseFrames();

	await expect(warningNotice(page)).toHaveText(
		lostMessage("drawing.jis.json", 1),
	);
	await expect(lossyContentNotice(page)).toHaveCount(0);
	expect((await readNoticeLog(page)).join("\n")).not.toContain(GONE_MESSAGE);
});

test("keeps what a newer file has when it comes ahead of the answer to a write", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzFirst", "zzSecond"]),
	);
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toContainText(lossyMessage(2));
	const startX = (await rectBox(page)).x;
	let releaseAnswer = (): void => {};
	const isAnswerReleased = new Promise<void>((resolveReleased) => {
		releaseAnswer = resolveReleased;
	});
	let resolveWritten = (): void => {};
	const isWritten = new Promise<void>((resolve) => {
		resolveWritten = resolve;
	});
	await page.route(isWriteUrl, async (route) => {
		if (route.request().method() !== "PUT") {
			await route.continue();
			return;
		}
		const response = await route.fetch();
		resolveWritten();
		await isAnswerReleased;
		await route.fulfill({ response });
	});

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await isWritten;
	await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzThird"], { x: SINGLE_RECT.x + 60 }),
	);
	await expectRectDrawnMovedBy(page, startX, 60);
	await expect(lossyContentNotice(page)).toContainText(lossyMessage(1));

	releaseAnswer();
	await page.waitForTimeout(PAST_REACTION_MS);
	await expect(lossyContentNotice(page)).toContainText(lossyMessage(1));
});

test("says it is gone when the file is put right from outside", async ({
	page,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);

	await workspace.writeDoc("drawing.jis.json", singleRectDoc());

	await expect(page.getByRole("status")).toHaveText(GONE_MESSAGE);
	await expectNoViewerError(page);
});

test("stays closed while a newer file has the same content, and comes back with other content", async ({
	page,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	await openInViewer(filePath);
	const notice = lossyContentNotice(page);
	await notice.locator(selectors.noticeClose).click();
	await expect(notice).toHaveCount(0);
	const startX = (await rectBox(page)).x;

	await workspace.writeDoc(
		"drawing.jis.json",
		lossyDoc(["zzUnknown"], { x: SINGLE_RECT.x + 60 }),
	);
	await expectRectDrawnMovedBy(page, startX, 60);
	await page.waitForTimeout(PAST_REACTION_MS);
	await expect(notice).toHaveCount(0);

	// As many pieces as before, but not the same ones
	await workspace.writeDoc("drawing.jis.json", lossyDoc(["zzOther"]));
	await expect(notice).toContainText(lossyMessage(1));
});

test("is said of each file on its own, and closed for that one alone", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	await installNoticeLog(page, HOST_NOTICE_SELECTOR);
	const firstPath = await workspace.writeDoc(
		"a.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	const secondPath = await workspace.writeDoc(
		"b.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	const cleanPath = await workspace.writeDoc("c.jis.json", singleRectDoc());
	await openInViewer(firstPath);
	const notice = lossyContentNotice(page);
	await notice.locator(selectors.noticeClose).click();
	await expect(notice).toHaveCount(0);

	await mcp.callTool("open_canvas", { path: secondPath });
	await expectFileOnDisplay(page, "b.jis.json");
	await expect(notice).toHaveCount(1);

	// Left behind with its file, which still has it: nothing about it is gone
	await mcp.callTool("open_canvas", { path: cleanPath });
	await expectFileOnDisplay(page, "c.jis.json");
	await expect(notice).toHaveCount(0);
	await page.waitForTimeout(PAST_REACTION_MS);
	expect((await readNoticeLog(page)).join("\n")).not.toContain(GONE_MESSAGE);
});

test("names the file when the save that lost it was made on the way out of it", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const firstPath = await workspace.writeDoc(
		"a.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	const secondPath = await workspace.writeDoc("b.jis.json", singleRectDoc());
	await openInViewer(firstPath);
	await expect(lossyContentNotice(page)).toHaveCount(1);

	// Inside the save debounce, so that the switch is what writes it out
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await mcp.callTool("open_canvas", { path: secondPath });
	await expectFileOnDisplay(page, "b.jis.json");

	await expect(warningNotice(page)).toHaveText(lostMessage("a.jis.json", 1));
	expect((await workspace.readDoc(firstPath)).root[0].x).toBe(
		SINGLE_RECT.x + NUDGE_STEP,
	);
});

test("is not said while the page is view-only, and is once it is not", async ({
	page,
	mcp,
	workspace,
	openInViewer,
}) => {
	await installNoticeLog(page, HOST_NOTICE_SELECTOR);
	const cleanPath = await workspace.writeDoc("a.jis.json", singleRectDoc());
	const lossyPath = await workspace.writeDoc(
		"b.jis.json",
		lossyDoc(["zzUnknown"]),
	);
	await openInViewer(cleanPath);

	await mcp.callTool("open_canvas", { path: lossyPath, viewOnly: true });
	await expect(page.locator(".viewer-view-only-bar")).toHaveCount(1);
	await expectFileOnDisplay(page, "b.jis.json");
	await page.waitForTimeout(PAST_REACTION_MS);
	// Not even for the moment before view-only is on the canvas
	expect(await readNoticeLog(page)).toEqual([]);

	await mcp.callTool("open_canvas", { path: lossyPath });
	await expect(lossyContentNotice(page)).toContainText(lossyMessage(1));

	// Gone while view-only again, when there is no notice for it to explain
	await mcp.callTool("open_canvas", { path: lossyPath, viewOnly: true });
	await expect(lossyContentNotice(page)).toHaveCount(0);
	const startX = (await rectBox(page)).x;
	await workspace.writeDoc("b.jis.json", {
		version: 1,
		root: [{ ...singleRectDoc().root[0], x: SINGLE_RECT.x + 60 }],
	});
	await expectRectDrawnMovedBy(page, startX, 60);
	await page.waitForTimeout(PAST_REACTION_MS);
	expect(await readNoticeLog(page)).toHaveLength(1);
});
