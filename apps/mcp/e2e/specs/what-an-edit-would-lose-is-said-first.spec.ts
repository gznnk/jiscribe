import { access, readFile, rm } from "node:fs/promises";

import { selectors, type CanvasDriver } from "@jiscribe/canvas/testing";
import type { Page, Request } from "@playwright/test";

import type { CanvasFileContent } from "../../src/__tests__/tempCanvasWorkspace";
import {
	FILE_API_PATHNAME,
	REVISION_MISMATCH_STATUS,
} from "../../src/shared/fileApiRoute";
import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectFileOnDisplay,
	expectNoFileState,
	expectNoViewerError,
	fileStateNotice,
	lossyContentNotice,
	SAVE_FAILED_PREFIX,
	selectObject,
	test,
	warningNotice,
} from "../support/fixtures";
import {
	holdNextWriteAnswer,
	type HeldWriteAnswer,
} from "../support/heldWriteAnswer";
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

/**
 * How long a write still owed is given to go out once it is no longer cut off: longer
 * than the retry backoff tops out at (SAVE_RETRY_MAX_DELAY_MS, 10 s)
 */
const RESENT_WITHIN_MS = 15_000;

/** Long enough for the page to have acted on an answer or a frame it was given */
const PAST_REACTION_MS = 500;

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

/** The frames that tell the page of a newer file, held back */
type HeldFrames = {
	/** Lets the page have them, and those that follow */
	release: () => void;
	/** Drops them, and lets those that follow through, as a connection back does */
	drop: () => void;
	/** Sends the frame the file was opened with once more, as one back early does */
	sendOpenCanvasAgain: () => void;
};

/**
 * Holds back the frames that tell the page of a newer file, as a connection lost with
 * the answer to a write does until it is back.
 *
 * @param page The viewer page, before it is navigated
 */
async function holdDocChangedFrames(page: Page): Promise<HeldFrames> {
	const heldMessages: (string | Buffer)[] = [];
	let isHolding = true;
	let openCanvasMessage: string | Buffer | null = null;
	let sendToPage = (_message: string | Buffer): void => {};
	await page.routeWebSocket(/\/ws\b/, (socketRoute) => {
		const server = socketRoute.connectToServer();
		sendToPage = (message) => {
			socketRoute.send(message);
		};
		server.onMessage((message) => {
			const frame = JSON.parse(String(message)) as { type: string };
			if (isHolding && frame.type === "docChanged") {
				heldMessages.push(message);
				return;
			}
			if (frame.type === "openCanvas") {
				openCanvasMessage = message;
			}
			socketRoute.send(message);
		});
	});
	return {
		release: () => {
			isHolding = false;
			for (const message of heldMessages.splice(0)) {
				sendToPage(message);
			}
		},
		drop: () => {
			isHolding = false;
			heldMessages.length = 0;
		},
		sendOpenCanvasAgain: () => {
			if (openCanvasMessage === null) {
				throw new Error("no file has been opened in this page yet");
			}
			sendToPage(openCanvasMessage);
		},
	};
}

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
	const heldFrames = await holdDocChangedFrames(page);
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
	heldFrames.release();

	await expect(warningNotice(page)).toHaveText(
		lostMessage("drawing.jis.json", 1),
	);
	await expect(lossyContentNotice(page)).toHaveCount(0);
	expect((await readNoticeLog(page)).join("\n")).not.toContain(GONE_MESSAGE);
});

// Taken back before the page knows whether the write landed, the edit is still in the
// file if it did.
for (const { outcome, withholdAnswer } of [
	{
		outcome: "is lost",
		withholdAnswer: (heldAnswer: HeldWriteAnswer) => {
			heldAnswer.lose();
		},
	},
	{
		outcome: "cannot be read",
		withholdAnswer: (heldAnswer: HeldWriteAnswer) => {
			heldAnswer.answerWithoutBody();
		},
	},
]) {
	test(`saves an edit taken back before the file is seen to hold the write, whose answer ${outcome}`, async ({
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
		const heldFrames = await holdDocChangedFrames(page);
		await openInViewer(filePath);
		await expect(lossyContentNotice(page)).toHaveCount(1);
		const heldAnswer = await holdNextWriteAnswer(page);
		await selectObject(canvas, SINGLE_RECT.id);
		await canvas.nudge("right", { large: true });
		await heldAnswer.written;
		withholdAnswer(heldAnswer);
		await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);

		await page.keyboard.press("Control+z");
		// Not answered as a save that is taken care of
		await page.keyboard.press("Control+s");
		await page.waitForTimeout(PAST_REACTION_MS);
		expect(await page.getByRole("status").count()).toBe(0);
		expect((await workspace.readDoc(filePath)).root[0].x).toBe(
			SINGLE_RECT.x + NUDGE_STEP,
		);
		const undoneX = (await rectBox(page)).x;
		heldFrames.release();

		await expect
			.poll(async () => (await workspace.readDoc(filePath)).root[0].x)
			.toBe(SINGLE_RECT.x);
		await expectRectDrawnMovedBy(page, undoneX, 0);
		await expect(lossyContentNotice(page)).toHaveCount(0);
		const saidOfContent = (await readNoticeLog(page))
			.slice(1)
			.filter((text) => !text.includes(SAVE_FAILED_PREFIX));
		expect(saidOfContent).toEqual([lostMessage("drawing.jis.json", 1)]);
	});
}

// Merged as somebody else's file, the write would win over the edit made on top of it.
test("saves a further edit of the same shape once the file is seen to hold the write before it", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	await installNoticeLog(page, HOST_NOTICE_SELECTOR);
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	const heldFrames = await holdDocChangedFrames(page);
	await openInViewer(filePath);
	const heldAnswer = await holdNextWriteAnswer(page);
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await heldAnswer.written;
	heldAnswer.lose();
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);
	await canvas.nudge("right", { large: true });
	// Past the save debounce, so that the further edit has been sent and refused
	await page.waitForTimeout(PAST_ECHO_MS);
	heldFrames.release();

	await expect
		.poll(async () => (await workspace.readDoc(filePath)).root[0].x)
		.toBe(SINGLE_RECT.x + 2 * NUDGE_STEP);
	await expectNoFileState(page);
	const otherNotices = (await readNoticeLog(page)).filter(
		(text) => !text.includes(SAVE_FAILED_PREFIX),
	);
	expect(otherNotices).toEqual([]);
});

// What a connection back brings is the newest text alone, here with a tool's edit made
// on top of the write.
for (const { edit, editAgain, x } of [
	{
		edit: "an edit taken back",
		editAgain: async (page: Page) => {
			await page.keyboard.press("Control+z");
		},
		x: SINGLE_RECT.x,
	},
	{
		edit: "a further edit",
		editAgain: async (_page: Page, canvas: CanvasDriver) => {
			await canvas.nudge("right", { large: true });
		},
		x: SINGLE_RECT.x + 2 * NUDGE_STEP,
	},
]) {
	test(`keeps ${edit} when a tool has edited the file on top of the write before it`, async ({
		page,
		canvas,
		mcp,
		workspace,
		openInViewer,
	}) => {
		await installNoticeLog(page, HOST_NOTICE_SELECTOR);
		const filePath = await workspace.writeDoc(
			"drawing.jis.json",
			lossyDoc(["zzUnknown"]),
		);
		const heldFrames = await holdDocChangedFrames(page);
		await openInViewer(filePath);
		await expect(lossyContentNotice(page)).toHaveCount(1);
		let isCutOff = true;
		await page.route(isWriteUrl, async (route) => {
			if (route.request().method() === "PUT" && isCutOff) {
				await route.abort();
				return;
			}
			await route.continue();
		});
		const heldAnswer = await holdNextWriteAnswer(page);
		await selectObject(canvas, SINGLE_RECT.id);
		await canvas.nudge("right", { large: true });
		await heldAnswer.written;
		heldAnswer.lose();
		await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);
		await editAgain(page, canvas);
		// Past the save debounce, so that this has been sent and cut off too
		await page.waitForTimeout(PAST_ECHO_MS);

		heldFrames.drop();
		const added = await mcp.callTool("add_objects", {
			path: filePath,
			objects: [
				{
					type: "rect",
					x: 480,
					y: 40,
					width: 120,
					height: 80,
					text: "from the AI",
				},
			],
		});
		expect(added.isError).toBe(false);
		await expect(page.getByText("from the AI").first()).toBeVisible();
		isCutOff = false;

		await expect
			.poll(async () => (await workspace.readDoc(filePath)).root, {
				timeout: RESENT_WITHIN_MS,
			})
			.toMatchObject([{ x }, { text: "from the AI" }]);
		const saidOfContent = (await readNoticeLog(page))
			.slice(1)
			.filter((text) => !text.includes(SAVE_FAILED_PREFIX));
		expect(saidOfContent).toEqual([lostMessage("drawing.jis.json", 1)]);
	});
}

// The host may still be at the write (an image to draw, a tool holding the file) as the
// connection is back, and then sends the text from before it.
test("keeps an edit taken back when its write lands only after the connection is back", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	const heldFrames = await holdDocChangedFrames(page);
	await openInViewer(filePath);
	const sentWrites: Request[] = [];
	let isBack = false;
	let hasFirstLanded = false;
	await page.route(isWriteUrl, async (route) => {
		if (route.request().method() !== "PUT") {
			await route.continue();
			return;
		}
		sentWrites.push(route.request());
		if (!isBack) {
			await route.abort();
			return;
		}
		if (!hasFirstLanded) {
			const response = await page.request.fetch(sentWrites[0]);
			hasFirstLanded = response.ok();
		}
		await route.continue();
	});
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);
	await page.keyboard.press("Control+z");
	// Past the save debounce, so that the undo has been sent and cut off too
	await page.waitForTimeout(PAST_ECHO_MS);

	isBack = true;
	heldFrames.sendOpenCanvasAgain();
	heldFrames.release();

	await expect
		.poll(() => hasFirstLanded, { timeout: RESENT_WITHIN_MS })
		.toBe(true);
	await expect
		.poll(async () => (await workspace.readDoc(filePath)).root[0].x)
		.toBe(SINGLE_RECT.x);
	await expectNoViewerError(page);
});

test("does not put back a file deleted before the edit is taken back", async ({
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
	let isCutOff = true;
	const answeredStatuses: number[] = [];
	page.on("response", (response) => {
		if (response.request().method() === "PUT") {
			answeredStatuses.push(response.status());
		}
	});
	await page.route(isWriteUrl, async (route) => {
		if (route.request().method() === "PUT" && isCutOff) {
			await route.abort();
			return;
		}
		await route.continue();
	});
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);
	await page.keyboard.press("Control+z");
	await page.waitForTimeout(PAST_ECHO_MS);
	await rm(filePath);
	await expect(fileStateNotice(page)).toContainText("drawing.jis.json");

	isCutOff = false;
	await expect
		.poll(() => answeredStatuses, { timeout: RESENT_WITHIN_MS })
		.toEqual([200]);
	await page.waitForTimeout(PAST_REACTION_MS);

	await expect(access(filePath)).rejects.toThrow();
	// Still said to be gone, the undo having written nothing
	await expect(fileStateNotice(page)).toContainText("drawing.jis.json");
});

test("leaves the file as it was once an edit whose write never reached it is taken back", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	await installNoticeLog(page, HOST_NOTICE_SELECTOR);
	// On one line, as the page would not write it
	const originalText = JSON.stringify(lossyDoc(["zzUnknown"]));
	const filePath = await workspace.writeText("drawing.jis.json", originalText);
	await openInViewer(filePath);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	let isCutOff = true;
	await page.route(isWriteUrl, async (route) => {
		if (route.request().method() === "PUT" && isCutOff) {
			await route.abort();
			return;
		}
		await route.continue();
	});
	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });
	await expect(fileStateNotice(page)).toContainText(SAVE_FAILED_PREFIX);

	await page.keyboard.press("Control+z");
	isCutOff = false;
	await page.waitForTimeout(PAST_RETRY_MS);
	await expectNoFileState(page);

	await page.keyboard.press("Control+s");
	await expect(page.getByRole("status")).toHaveText("変更は自動で保存されます");
	expect(await readFile(filePath, "utf8")).toBe(originalText);
	await expect(lossyContentNotice(page)).toHaveCount(1);
	expect((await readNoticeLog(page)).join("\n")).not.toContain(
		lostMessage("drawing.jis.json", 1),
	);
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
