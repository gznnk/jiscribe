import {
	type CanvasDriver,
	expect,
	flushFrames,
	test,
} from "@jiscribe/canvas-sdk/testing/e2e";
import type { Page } from "@playwright/test";

import { loadHarnessDoc } from "../support/harnessPage";

/**
 * The links of a rendered body under a press. In preview a click opens those that
 * lead out of the page (`http:`, `https:`, `mailto:`) in a new tab; the others a
 * body may hold (a relative path, `#heading`, `tel:`) take no press, as no link does
 * while editing, so the press lands on the canvas.
 *
 * Every press is held for PRESS_MS: one released within a frame of the pointerdown
 * opened a link even where the canvas means to take the press.
 */

const CARD_ID = "card";

const PRESS_MS = 120;

/** How long a new tab is given to turn up where none may. */
const NO_TAB_WAIT_MS = 400;

const DOCS_URL = "https://example.com/docs";
const STRONG_URL = "https://example.com/strong";

/** Links of a body that would open an address of the page itself, or another app's. */
const INERT_HREFS = ["docs/setup.md", "#heading", "tel:+15550100"];

const docText = JSON.stringify({
	version: 1,
	root: [
		{
			id: CARD_ID,
			type: "markdown",
			x: 400,
			y: 200,
			width: 300,
			height: 320,
			text: [
				`[docs](${DOCS_URL})`,
				`[**strong**](${STRONG_URL})`,
				"[write](mailto:someone@example.com)",
				...INERT_HREFS.map((href) => `[link](${href})`),
			].join("\n\n"),
		},
	],
});

/** Center of the drawn link to `href`, in screen coordinates. */
const centerOfLink = async (
	page: Page,
	href: string,
): Promise<{ x: number; y: number }> => {
	const box = await page.locator(`a[href="${href}"]`).boundingBox();
	if (!box) {
		throw new Error(`no link to ${href} is drawn`);
	}
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** What a press on the link to `href` would land on: the href of the link hit, null for none. */
const hrefHitAt = async (page: Page, href: string): Promise<string | null> =>
	page.evaluate(
		({ x, y }) =>
			document
				.elementFromPoint(x, y)
				?.closest("a[href]")
				?.getAttribute("href") ?? null,
		await centerOfLink(page, href),
	);

/** Runs `press` and expects it to open no tab and to leave the page where it is. */
const expectOpensNothing = async (
	page: Page,
	press: () => Promise<void>,
): Promise<void> => {
	const openedPages: Page[] = [];
	const recordPage = (openedPage: Page) => openedPages.push(openedPage);
	const urlBefore = page.url();
	page.context().on("page", recordPage);
	await press();
	await page.waitForTimeout(NO_TAB_WAIT_MS);
	page.context().off("page", recordPage);
	expect(openedPages).toHaveLength(0);
	expect(page.url()).toBe(urlBefore);
};

/** Drags by (60, 40) from the link to `href`, and expects the view to follow. */
const expectDragPans = async (
	canvas: CanvasDriver,
	href: string,
): Promise<void> => {
	const { page } = canvas;
	const from = await centerOfLink(page, href);
	const viewBefore = await canvas.readViewBox();
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await flushFrames(page);
	await page.mouse.move(from.x + 60, from.y + 40, { steps: 6 });
	// Still at the end, so no fling follows the release.
	await page.waitForTimeout(PRESS_MS);
	await page.mouse.up();
	const viewAfter = await canvas.waitForViewToSettle();
	expect(viewAfter.minX).toBeCloseTo(viewBefore.minX - 60, 0);
	expect(viewAfter.minY).toBeCloseTo(viewBefore.minY - 40, 0);
};

test.describe("the links of a markdown body", () => {
	test.beforeEach(async ({ canvas, context, page }) => {
		// Answered from here, so no test reaches the network.
		await context.route("https://example.com/**", (route) =>
			route.fulfill({ contentType: "text/html", body: "opened" }),
		);
		await loadHarnessDoc(page, docText);
		await expect(canvas.objectById(CARD_ID)).toHaveCount(1);
		await expect(page.locator("foreignObject a")).toHaveCount(6);
	});

	test("open in a new tab on a click in preview, one with markup inside too", async ({
		canvas,
		page,
	}) => {
		await canvas.enterPreview();
		for (const url of [DOCS_URL, STRONG_URL]) {
			const at = await centerOfLink(page, url);
			const [openedPage] = await Promise.all([
				page.context().waitForEvent("page"),
				page.mouse.click(at.x, at.y, { delay: PRESS_MS }),
			]);
			await expect.poll(() => openedPage.url()).toBe(url);
			await openedPage.close();
			await page.bringToFront();
		}
		// Not clicked: it opens no page, but the mail app of the machine.
		expect(await hrefHitAt(page, "mailto:someone@example.com")).toBe(
			"mailto:someone@example.com",
		);
	});

	test("keep the focus Tab moves to one in preview, and open on Enter", async ({
		canvas,
		page,
	}) => {
		await canvas.enterPreview();
		const link = page.locator(`a[href="${DOCS_URL}"]`);
		await page.keyboard.press("Tab");
		await expect(link).toBeFocused();
		const [openedPage] = await Promise.all([
			page.context().waitForEvent("page"),
			page.keyboard.press("Enter"),
		]);
		await expect.poll(() => openedPage.url()).toBe(DOCS_URL);
	});

	test("take no press in preview when they lead anywhere else, so a drag from one pans", async ({
		canvas,
		page,
	}) => {
		await canvas.enterPreview();
		for (const href of INERT_HREFS) {
			expect([href, await hrefHitAt(page, href)]).toEqual([href, null]);
			await expectOpensNothing(page, async () => {
				const at = await centerOfLink(page, href);
				await page.mouse.click(at.x, at.y, { delay: PRESS_MS });
			});
			await expectDragPans(canvas, href);
		}
	});

	// Unlike a run's link, a rendered one is `draggable`: the browser would carry it
	// off and cancel the pointer.
	test("pan on a drag in preview and open nothing", async ({
		canvas,
		page,
	}) => {
		await canvas.enterPreview();
		await expectOpensNothing(page, () => expectDragPans(canvas, DOCS_URL));
	});

	test("take no press while editing: a click picks the card", async ({
		canvas,
		page,
	}) => {
		await expectOpensNothing(page, async () => {
			const at = await centerOfLink(page, DOCS_URL);
			await page.mouse.click(at.x, at.y, { delay: PRESS_MS });
		});
		expect(await canvas.selectedObjectIds()).toEqual([CARD_ID]);
	});
});
