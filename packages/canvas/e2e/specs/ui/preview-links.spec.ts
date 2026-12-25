import type { Point } from "@jiscribe/geometry";
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import {
	dispatchTouch,
	enableTouch,
	flushFrames,
} from "../../support/cdpTouch";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { selectors } from "../../support/selectors";

/**
 * The links of the drawing while the canvas is in preview, entered by the
 * toolbar's toggle or held by the host (`?viewOnly`): a click opens one in a new
 * tab, and a press on one is a press on the canvas in every other way.
 *
 * - A drag from a link pans and opens nothing, whatever ends it: a release back on
 *   the link or outside the canvas, a second finger
 * - A press on a link leaves nothing behind, so the next one opens it
 * - Outside preview a press on a link opens nothing (specs/editing/text-marks),
 *   with a drawing tool in hand either
 *
 * Every press is held for PRESS_MS. A pointer captured on the frame after the
 * pointerdown takes the click away from the link, which a press released within
 * that frame would not show.
 */

const LINK = "https://example.com/docs";
const LABEL_LINK = "https://example.com/label";

const PRESS_MS = 120;

/** How long a new tab is given to turn up where none may. */
const NO_TAB_WAIT_MS = 400;

const DOC_TEXT = JSON.stringify({
	version: 1,
	root: [
		{
			id: "linked",
			type: "rect",
			x: 160,
			y: 200,
			width: 200,
			height: 100,
			text: [{ text: "linked docs", link: LINK }],
		},
		{ id: "other", type: "rect", x: 620, y: 200, width: 140, height: 100 },
		{
			id: "line",
			type: "connector",
			source: { owner: { id: "linked" }, anchor: { kind: "center" } },
			target: { owner: { id: "other" }, anchor: { kind: "center" } },
			label: { text: [{ text: "label", link: LABEL_LINK }], position: 0.5 },
		},
	],
});

const linkTo = (page: Page, href: string) =>
	page.locator(`a[href="${href}"]`).first();

/** Center of the drawn link to `href`, in screen coordinates. */
const centerOfLink = async (page: Page, href = LINK): Promise<Point> => {
	const box = await linkTo(page, href).boundingBox();
	if (!box) {
		throw new Error(`no link to ${href} is drawn`);
	}
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const pressAt = async (
	page: Page,
	{ x, y }: Point,
	button: "left" | "middle" | "right" = "left",
): Promise<void> => {
	await page.mouse.click(x, y, { button, delay: PRESS_MS });
};

/** Runs `press` and expects it to open `href` in a new tab, which is closed again. */
const expectOpens = async (
	page: Page,
	href: string,
	press: () => Promise<void>,
): Promise<void> => {
	const [newPage] = await Promise.all([
		page.context().waitForEvent("page"),
		press(),
	]);
	await expect.poll(() => newPage.url()).toBe(href);
	await newPage.close();
	await page.bringToFront();
};

/** Runs `press` and expects it to open no tab and to leave the page where it is. */
const expectOpensNothing = async (
	page: Page,
	press: () => Promise<void>,
): Promise<void> => {
	const openedUrls: string[] = [];
	const recordPage = (openedPage: Page) => openedUrls.push(openedPage.url());
	const urlBefore = page.url();
	page.context().on("page", recordPage);
	await press();
	await page.waitForTimeout(NO_TAB_WAIT_MS);
	page.context().off("page", recordPage);
	expect(openedUrls).toEqual([]);
	expect(page.url()).toBe(urlBefore);
};

/** Holds the button at `from`, moves through `path`, and releases at its end. */
const dragThrough = async (
	page: Page,
	from: Point,
	path: Point[],
	button: "left" | "middle" = "left",
): Promise<void> => {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down({ button });
	await flushFrames(page);
	for (const point of path) {
		await page.mouse.move(point.x, point.y, { steps: 4 });
		await flushFrames(page);
	}
	// Still at the end, so no fling follows the release.
	await page.waitForTimeout(PRESS_MS);
	await page.mouse.up({ button });
};

test.beforeEach(async ({ context }) => {
	// Answered from here, so no test reaches the network.
	await context.route("https://example.com/**", (route) =>
		route.fulfill({ contentType: "text/html", body: "opened" }),
	);
});

/** Loads the linked shape and the labelled connector, then enters preview by the toggle. */
const enterPreviewWithLinks = async (canvas: CanvasDriver): Promise<void> => {
	await loadHarnessDoc(canvas.page, DOC_TEXT);
	await expect(linkTo(canvas.page, LINK)).toBeVisible();
	await canvas.enterPreview();
};

test.describe("a click on a link in preview", () => {
	test.beforeEach(async ({ canvas }) => {
		await enterPreviewWithLinks(canvas);
	});

	test("opens the link of a shape's text and of a connector's label in a new tab, the view unmoved", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const viewBefore = await canvas.readViewBox();
		for (const href of [LINK, LABEL_LINK]) {
			const at = await centerOfLink(page, href);
			await expectOpens(page, href, () => pressAt(page, at));
		}
		await expectOpens(page, LINK, async () =>
			pressAt(page, await centerOfLink(page), "middle"),
		);
		expect(await canvas.readViewBox()).toEqual(viewBefore);
	});

	test("shows the hand over a link and preview's grab beside it", async ({
		canvas,
	}) => {
		const cursorAt = ({ x, y }: Point) =>
			canvas.page.evaluate(
				(point) =>
					getComputedStyle(document.elementFromPoint(point.x, point.y)!).cursor,
				{ x, y },
			);
		const link = await centerOfLink(canvas.page);
		expect(await cursorAt(link)).toBe("pointer");
		// Within the same shape, under its text.
		expect(await cursorAt({ x: link.x, y: link.y + 35 })).toBe("grab");
	});

	test("leaves the focus on the canvas: Escape ends preview, and Enter after it opens nothing", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await expectOpens(page, LINK, async () =>
			pressAt(page, await centerOfLink(page)),
		);

		await canvas.pressEscape();
		await expect(page.locator(selectors.previewExit)).toHaveCount(0);

		await expectOpensNothing(page, () => page.keyboard.press("Enter"));
	});

	test("opens nothing once preview is left, nor with a drawing tool in hand", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.exitPreview();
		await expectOpensNothing(page, async () =>
			pressAt(page, await centerOfLink(page)),
		);

		await page.click(selectors.toolButton("Rectangle"));
		await expect.poll(() => canvas.isDrawingMode()).toBe(true);
		await expectOpensNothing(page, async () =>
			pressAt(page, await centerOfLink(page)),
		);
	});
});

test.describe("a drag from a link in preview", () => {
	test.beforeEach(async ({ canvas }) => {
		await enterPreviewWithLinks(canvas);
	});

	for (const button of ["left", "middle"] as const) {
		test(`pans with the ${button} button and opens nothing, and the next click opens the link`, async ({
			canvas,
		}) => {
			const { page } = canvas;
			const link = await centerOfLink(page);
			const viewBefore = await canvas.readViewBox();

			await expectOpensNothing(page, () =>
				dragThrough(page, link, [{ x: link.x + 80, y: link.y + 40 }], button),
			);

			const viewAfter = await canvas.waitForViewToSettle();
			expect(viewAfter.minX).toBeCloseTo(viewBefore.minX - 80, 0);
			expect(viewAfter.minY).toBeCloseTo(viewBefore.minY - 40, 0);
			await expectOpens(page, LINK, async () =>
				pressAt(page, await centerOfLink(page)),
			);
		});
	}

	test("opens nothing when it comes back to where it began", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const link = await centerOfLink(page);
		await expectOpensNothing(page, () =>
			dragThrough(page, link, [{ x: link.x + 60, y: link.y }, link]),
		);
	});

	test("shows no native menu when it ends in one, as a right-button pan does on Windows", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const link = await centerOfLink(page);
		await dragThrough(page, link, [{ x: link.x + 60, y: link.y }]);

		// Here the browser sends contextmenu on the press, so the one that Windows
		// sends on the release is dispatched by hand.
		const isMenuPrevented = await linkTo(page, LINK).evaluate(
			(element) =>
				!element.dispatchEvent(
					new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
				),
		);
		expect(isMenuPrevented).toBe(true);
	});
});

test.describe("a right-click in preview", () => {
	test("leaves the browser's own menu to a link, takes it elsewhere, and leaves no press behind", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await enterPreviewWithLinks(canvas);
		await page.evaluate(() => {
			const harnessWindow = window as unknown as {
				__contextMenuPrevented: boolean[];
			};
			harnessWindow.__contextMenuPrevented = [];
			window.addEventListener("contextmenu", (event) => {
				harnessWindow.__contextMenuPrevented.push(event.defaultPrevented);
			});
		});
		const link = await centerOfLink(page);

		// Held, as where the menu takes the release away: what follows it must not be
		// a drag of the press the menu opened on.
		await page.mouse.move(link.x, link.y);
		await page.mouse.down({ button: "right" });
		await flushFrames(page);
		const viewBefore = await canvas.readViewBox();
		await page.mouse.move(link.x + 80, link.y + 80, { steps: 4 });
		await flushFrames(page);
		await page.mouse.up({ button: "right" });
		expect(await canvas.waitForViewToSettle()).toEqual(viewBefore);

		await pressAt(page, { x: link.x, y: link.y + 200 }, "right");
		expect(
			await page.evaluate(
				() =>
					(window as unknown as { __contextMenuPrevented: boolean[] })
						.__contextMenuPrevented,
			),
		).toEqual([false, true]);

		await expectOpens(page, LINK, () => pressAt(page, link));
	});
});

test.describe("a touch on a link in preview", () => {
	test.beforeEach(async ({ canvas }) => {
		await canvas.goto("?viewOnly");
		await loadHarnessDoc(canvas.page, DOC_TEXT);
		await expect(linkTo(canvas.page, LINK)).toBeVisible();
	});

	test("opens the link on a tap, and pans on a drag too short for the browser to call one", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const client = await enableTouch(page);
		const link = await centerOfLink(page);
		const tap = async (from: Point, to: Point) => {
			await dispatchTouch(client, "touchStart", [{ ...from, id: 1 }]);
			await page.waitForTimeout(PRESS_MS);
			if (to !== from) {
				await dispatchTouch(client, "touchMove", [{ ...to, id: 1 }]);
				await flushFrames(page);
			}
			await dispatchTouch(client, "touchEnd", []);
		};
		await expectOpens(page, LINK, () => tap(link, link));

		// Past the recognizer's 10px, within the 15px or so in which Chrome still
		// sends the link a click.
		const viewBefore = await canvas.readViewBox();
		await expectOpensNothing(page, () =>
			tap(link, { x: link.x + 13, y: link.y }),
		);
		expect((await canvas.waitForViewToSettle()).minX).toBeLessThan(
			viewBefore.minX,
		);
	});

	test("zooms when a second finger joins, and leaves no press behind", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const client = await enableTouch(page);
		const link = await centerOfLink(page);
		const viewBefore = await canvas.readViewBox();
		const second = { x: link.x + 200, y: link.y + 200 };

		await expectOpensNothing(page, async () => {
			await dispatchTouch(client, "touchStart", [{ ...link, id: 1 }]);
			await flushFrames(page);
			await dispatchTouch(client, "touchStart", [
				{ ...link, id: 1 },
				{ ...second, id: 2 },
			]);
			await flushFrames(page);
			await dispatchTouch(client, "touchMove", [
				{ ...link, id: 1 },
				{ x: second.x + 200, y: second.y + 200, id: 2 },
			]);
			await flushFrames(page);
			await dispatchTouch(client, "touchEnd", []);
			await flushFrames(page);
		});
		expect((await canvas.waitForViewToSettle()).width).toBeCloseTo(
			viewBefore.width / 2,
			0,
		);

		const movedLink = await centerOfLink(page);
		await expectOpens(page, LINK, async () => {
			await dispatchTouch(client, "touchStart", [{ ...movedLink, id: 1 }]);
			await page.waitForTimeout(PRESS_MS);
			await dispatchTouch(client, "touchEnd", []);
		});
	});
});

/**
 * A `canvas` object draws its document shrunk, under the frame that takes every press
 * outside preview. Opened, the document is a canvas with a preview of its own.
 */
test.describe("a link in the document a `canvas` object holds", () => {
	const FRAME_ID = "frame";
	const INNER_DOC_TEXT = JSON.stringify({
		version: 1,
		root: [
			{
				id: FRAME_ID,
				type: "canvas",
				x: 200,
				y: 200,
				width: 320,
				height: 200,
				doc: {
					version: 1,
					root: [
						{
							id: "inner-linked",
							type: "rect",
							x: 0,
							y: 0,
							width: 480,
							height: 300,
							text: [{ text: "linked docs", link: LINK, code: true }],
						},
					],
				},
			},
		],
	});
	const openedScreen = (page: Page) =>
		page.locator('[data-canvas-screen="opened"]');

	test.beforeEach(async ({ canvas }) => {
		await loadHarnessDoc(canvas.page, INNER_DOC_TEXT);
		await expect(linkTo(canvas.page, LINK)).toBeVisible();
	});

	test("opens in the file's preview, a drag from it panning the file", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await canvas.enterPreview();
		const link = await centerOfLink(page);
		const viewBefore = await canvas.readViewBox();
		await expectOpens(page, LINK, () => pressAt(page, link));
		expect(await canvas.readViewBox()).toEqual(viewBefore);

		await expectOpensNothing(page, () =>
			dragThrough(page, link, [{ x: link.x + 80, y: link.y + 40 }]),
		);
		const viewAfter = await canvas.waitForViewToSettle();
		expect(viewAfter.minX).toBeCloseTo(viewBefore.minX - 80, 0);
		expect(viewAfter.minY).toBeCloseTo(viewBefore.minY - 40, 0);
		await expect(openedScreen(page)).toHaveCount(0);
	});

	test("opens nothing outside preview: the press selects the frame, a double click opens the canvas", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const link = await centerOfLink(page);
		await expectOpensNothing(page, () => pressAt(page, link));
		expect(await canvas.selectedObjectIds()).toEqual([FRAME_ID]);

		await expectOpensNothing(page, () => page.mouse.dblclick(link.x, link.y));
		await expect(openedScreen(page)).toHaveCount(1);
	});

	test("opens in the preview of the canvas it is opened in, and not outside it", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const frameCenter = await centerOfLink(page);
		await page.mouse.dblclick(frameCenter.x, frameCenter.y);
		await expect(openedScreen(page)).toHaveCount(1);
		const pressInnerLink = async () => {
			const box = await openedScreen(page)
				.locator(`a[href="${LINK}"]`)
				.boundingBox();
			if (!box) {
				throw new Error("no link is drawn on the opened canvas");
			}
			await pressAt(page, {
				x: box.x + box.width / 2,
				y: box.y + box.height / 2,
			});
		};
		await expectOpensNothing(page, pressInnerLink);
		expect(await canvas.selectedObjectIds()).toEqual(["inner-linked"]);

		await canvas.enterPreview();
		await expectOpens(page, LINK, pressInnerLink);
		await expect(openedScreen(page)).toHaveCount(1);
	});
});

/**
 * The canvas embedded in a scrolling page (`?pageScroll`), which takes touches the
 * cooperative way, and which has an outside to release a press on.
 */
test.describe("a link of an embedded canvas in preview", () => {
	const EMBEDDED_LINK = "https://example.com/embedded";
	const EMBEDDED_LABEL_LINK = "https://example.com/embedded-label";
	const embeddedCanvas = (page: Page) =>
		page.locator('[data-testid="embedded-canvas"]');
	const readEmbeddedView = (page: Page): Promise<string | null> =>
		embeddedCanvas(page)
			.locator(`${selectors.canvasArea} svg`)
			.first()
			.getAttribute("viewBox");

	test.beforeEach(async ({ page }) => {
		await page.goto("/?pageScroll&viewOnly", { waitUntil: "networkidle" });
		await embeddedCanvas(page).scrollIntoViewIfNeeded();
		await expect(linkTo(page, EMBEDDED_LINK)).toBeVisible();
	});

	test("opens on a tap, and a drag from it scrolls the page and opens nothing", async ({
		page,
	}) => {
		const client = await enableTouch(page);
		// The label's too: a touch on a connector is one the canvas claims.
		for (const href of [EMBEDDED_LINK, EMBEDDED_LABEL_LINK]) {
			const at = await centerOfLink(page, href);
			await expectOpens(page, href, async () => {
				await dispatchTouch(client, "touchStart", [{ ...at, id: 1 }]);
				await page.waitForTimeout(PRESS_MS);
				await dispatchTouch(client, "touchEnd", []);
			});
		}

		const link = await centerOfLink(page, EMBEDDED_LABEL_LINK);
		const scrollBefore = await page.evaluate(() => window.scrollY);
		await expectOpensNothing(page, async () => {
			await dispatchTouch(client, "touchStart", [{ ...link, id: 1 }]);
			await flushFrames(page);
			await dispatchTouch(client, "touchMove", [
				{ x: link.x, y: link.y - 150, id: 1 },
			]);
			await expect
				.poll(() => page.evaluate(() => window.scrollY))
				.toBeGreaterThan(scrollBefore);
			await dispatchTouch(client, "touchEnd", []);
		});
	});

	test("ends the press released outside the canvas, however fast the pointer left", async ({
		page,
	}) => {
		const link = await centerOfLink(page, EMBEDDED_LINK);
		const canvasBox = await embeddedCanvas(page).boundingBox();
		if (!canvasBox) {
			throw new Error("the embedded canvas has no box");
		}
		const outside = { x: link.x, y: canvasBox.y - 30 };

		await expectOpensNothing(page, async () => {
			await page.mouse.move(link.x, link.y);
			await page.mouse.down();
			await flushFrames(page);
			// In one move, none of it on the canvas.
			await page.mouse.move(outside.x, outside.y);
			await page.mouse.up();
		});

		// A press still held would drag along with a pointer that holds no button.
		const viewBefore = await readEmbeddedView(page);
		await page.mouse.move(link.x + 200, link.y, { steps: 4 });
		await flushFrames(page);
		expect(await readEmbeddedView(page)).toBe(viewBefore);

		await expectOpens(page, EMBEDDED_LINK, () => pressAt(page, link));
	});
});
