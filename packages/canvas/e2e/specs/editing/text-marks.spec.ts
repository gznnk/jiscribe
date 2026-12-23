import type { TextRun } from "@jiscribe/doc";
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { selectors } from "../../support/selectors";

/**
 * Editing a text whose runs carry marks (a link, a highlight, inline code), on the
 * real surface: which run a typed character joins is Chrome's to decide, and it
 * puts what is typed at either end of an `<a href>` outside it.
 *
 * - What is typed at an end of a link is off the link and keeps the run's other
 *   styling; what is typed inside it, or where two runs of one link meet, is on it
 * - A highlight and inline code go on under what is typed at their end
 * - Opening the editor changes nothing on screen, and nothing but an edit of the
 *   text takes a mark away
 * - A press on a link picks the shape or the connector label it is in, and opens
 *   nothing, however short; one inside the open editor places the caret
 */

const LINK = "https://example.com/docs";

const SHAPE_ID = "marked";
const OTHER_SHAPE_ID = "other";
const CONNECTOR_ID = "line";

/** Loads a rect holding `text` beside a plain one, a connector labelled `label` joining them. */
const loadMarkedDoc = async (
	page: Page,
	text: TextRun[],
	label: TextRun[] = [],
): Promise<void> => {
	const docText = JSON.stringify({
		version: 1,
		root: [
			{
				id: SHAPE_ID,
				type: "rect",
				x: 160,
				y: 200,
				width: 200,
				height: 100,
				text,
			},
			{
				id: OTHER_SHAPE_ID,
				type: "rect",
				x: 620,
				y: 200,
				width: 140,
				height: 100,
			},
			{
				id: CONNECTOR_ID,
				type: "connector",
				source: { owner: { id: SHAPE_ID }, anchor: { kind: "center" } },
				target: { owner: { id: OTHER_SHAPE_ID }, anchor: { kind: "center" } },
				...(label.length > 0 && { label: { text: label, position: 0.5 } }),
			},
		],
	});
	await loadHarnessDoc(page, docText);
	await expect(page.locator(`[data-id="${SHAPE_ID}"]`)).toBeVisible();
};

/** Center of a shape, in screen coordinates. */
const centerOfShape = async (
	page: Page,
	id: string,
): Promise<{ x: number; y: number }> => {
	const box = await page.locator(`[data-id="${id}"]`).first().boundingBox();
	if (!box) {
		throw new Error(`${id} is not drawn`);
	}
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Opens the editor on the marked shape, its caret at the end of the text. */
const openEditor = async (canvas: CanvasDriver): Promise<void> => {
	const { x, y } = await centerOfShape(canvas.page, SHAPE_ID);
	await canvas.page.mouse.dblclick(x, y);
	await canvas.waitForTextEditor();
};

/** Moves the caret of the open editor to an offset of the text. */
const moveCaretTo = async (
	canvas: CanvasDriver,
	offset: number,
): Promise<void> => {
	await canvas.page.keyboard.press("Control+Home");
	for (let step = 0; step < offset; step += 1) {
		await canvas.page.keyboard.press("ArrowRight");
	}
	expect(await canvas.textEditorSelection()).toEqual({
		start: offset,
		end: offset,
	});
};

/** The marked shape's text as the canvas would save it. */
const savedRuns = async (canvas: CanvasDriver): Promise<unknown> => {
	const { root } = await canvas.savedDoc();
	return (root.find(({ id }) => id === SHAPE_ID) as { text?: unknown }).text;
};

test.describe("typing beside a mark", () => {
	const BOLD_LINK: TextRun[] = [
		{ text: "docs", link: LINK, fontWeight: "bold" },
	];

	test("at the end of a link leaves the link and keeps its other styling", async ({
		canvas,
		page,
	}) => {
		await loadMarkedDoc(page, BOLD_LINK);
		await openEditor(canvas);
		await page.keyboard.type("XY");
		await canvas.commitText();

		expect(await savedRuns(canvas)).toEqual([
			{ text: "docs", link: LINK, fontWeight: "bold" },
			{ text: "XY", fontWeight: "bold" },
		]);

		// The edit is one step, taken back whole.
		await canvas.undo();
		await expect.poll(() => savedRuns(canvas)).toEqual(BOLD_LINK);
	});

	test("before a link that opens the text stays off it", async ({
		canvas,
		page,
	}) => {
		await loadMarkedDoc(page, BOLD_LINK);
		await openEditor(canvas);
		await moveCaretTo(canvas, 0);
		await page.keyboard.type("XY");
		await canvas.commitText();

		expect(await savedRuns(canvas)).toEqual([
			{ text: "XY", fontWeight: "bold" },
			{ text: "docs", link: LINK, fontWeight: "bold" },
		]);
	});

	test("inside a link stays on it", async ({ canvas, page }) => {
		await loadMarkedDoc(page, BOLD_LINK);
		await openEditor(canvas);
		await moveCaretTo(canvas, 2);
		await page.keyboard.type("XY");
		await canvas.commitText();

		expect(await savedRuns(canvas)).toEqual([
			{ text: "doXYcs", link: LINK, fontWeight: "bold" },
		]);
	});

	test("where two runs of one link meet keeps it one link", async ({
		canvas,
		page,
	}) => {
		await loadMarkedDoc(page, [
			{ text: "do", link: LINK, fontWeight: "bold" },
			{ text: "cs", link: LINK },
		]);
		await openEditor(canvas);
		await moveCaretTo(canvas, 2);
		await page.keyboard.type("XY");

		// Drawn as part of the link too, with the caret where the typing left it.
		expect(await canvas.textEditorSelection()).toEqual({ start: 4, end: 4 });
		expect(
			await canvas.textEditorSurface().locator("a").allTextContents(),
		).toEqual(["doXY", "cs"]);
		await canvas.commitText();
		expect(await savedRuns(canvas)).toEqual([
			{ text: "doXY", link: LINK, fontWeight: "bold" },
			{ text: "cs", link: LINK },
		]);
	});

	test("where two runs of one link meet, through an IME, keeps it one link", async ({
		canvas,
		page,
	}) => {
		await loadMarkedDoc(page, [
			{ text: "do", link: LINK, fontWeight: "bold" },
			{ text: "cs", link: LINK },
		]);
		await openEditor(canvas);
		await moveCaretTo(canvas, 2);
		const cdp = await page.context().newCDPSession(page);
		for (const text of ["に", "にほ", "にほん"]) {
			await cdp.send("Input.imeSetComposition", {
				text,
				selectionStart: text.length,
				selectionEnd: text.length,
			});
			// Not redrawn under the composition, which would cut it short.
			expect(await canvas.textEditorText()).toBe(`do${text}cs`);
		}
		await cdp.send("Input.insertText", { text: "日本" });

		expect(await canvas.textEditorText()).toBe("do日本cs");
		expect(await canvas.textEditorSelection()).toEqual({ start: 4, end: 4 });
		expect(
			await canvas.textEditorSurface().locator("a").allTextContents(),
		).toEqual(["do日本", "cs"]);
		await canvas.commitText();
		expect(await savedRuns(canvas)).toEqual([
			{ text: "do日本", link: LINK, fontWeight: "bold" },
			{ text: "cs", link: LINK },
		]);
	});

	test("in place of a highlight beside inline code is drawn as the code it becomes", async ({
		canvas,
		page,
	}) => {
		await loadMarkedDoc(page, [
			{ text: "npm", code: true },
			{ text: "ab", highlight: "#ffe08a" },
		]);
		await openEditor(canvas);
		await page.keyboard.press("Backspace");
		await page.keyboard.press("Backspace");
		// Chrome keeps the ground of the highlight deleted whole for what is typed next.
		await page.keyboard.type("XY");

		const grounds = await canvas
			.textEditorSurface()
			.locator("span")
			.evaluateAll((spans) => [
				...new Set(spans.map((span) => getComputedStyle(span).backgroundColor)),
			]);
		expect(await canvas.textEditorText()).toBe("npmXY");
		await canvas.commitText();
		expect(await savedRuns(canvas)).toEqual([{ text: "npmXY", code: true }]);
		const [drawn] = await canvas.drawnTextRuns(SHAPE_ID);
		expect(grounds).toEqual([drawn.backgroundColor]);
	});

	test("at the end of a highlight or inline code goes on with it", async ({
		canvas,
		page,
	}) => {
		for (const mark of [{ highlight: "#ffe08a" }, { code: true }] as const) {
			await loadMarkedDoc(page, [{ text: "see " }, { text: "npm", ...mark }]);
			await openEditor(canvas);
			await page.keyboard.type("XY");
			await canvas.commitText();

			expect(await savedRuns(canvas)).toEqual([
				{ text: "see " },
				{ text: "npmXY", ...mark },
			]);
		}
	});
});

test("opening the editor leaves a translucent highlight on a link its color", async ({
	canvas,
	page,
}) => {
	await loadMarkedDoc(page, [
		{ text: "a          b", link: LINK, highlight: "rgba(255, 200, 0, 0.4)" },
	]);
	const { x, y } = await centerOfShape(page, SHAPE_ID);
	/** A spot of the highlight between the two letters, above the underline. */
	const captureGround = () =>
		page.screenshot({ clip: { x: x - 4, y: y - 6, width: 8, height: 8 } });

	await page.mouse.move(0, 0);
	const drawnGround = await captureGround();
	await openEditor(canvas);
	await page.mouse.move(0, 0);

	expect((await captureGround()).equals(drawnGround)).toBe(true);
});

test("marks outlive an edit elsewhere in the text and work on another shape", async ({
	canvas,
	page,
}) => {
	const marked: TextRun[] = [
		{ text: "docs", link: LINK },
		{ text: " " },
		{ text: "npm", code: true },
		{ text: " " },
		{ text: "new", highlight: "#ffe08a" },
	];
	await loadMarkedDoc(page, [...marked, { text: " end" }]);
	await openEditor(canvas);
	await page.keyboard.type("!");
	const other = await centerOfShape(page, OTHER_SHAPE_ID);
	// Pressing the other shape commits the text, and the drag then moves that shape.
	await page.mouse.click(other.x, other.y, { delay: 120 });
	await expect(page.locator(selectors.textEditor)).toHaveCount(0);
	await page.mouse.move(other.x, other.y);
	await page.mouse.down();
	await page.mouse.move(other.x + 40, other.y + 30, { steps: 4 });
	await page.mouse.up();

	expect(await savedRuns(canvas)).toEqual([...marked, { text: " end!" }]);
});

test.describe("pressing a link", () => {
	/** Counts the pages opened, and the clicks on a link the document hears of. */
	const watchLinks = async (
		page: Page,
	): Promise<() => Promise<{ openedPages: number; linkClicks: number }>> => {
		let openedPages = 0;
		page.context().on("page", () => {
			openedPages += 1;
		});
		await page.evaluate(() => {
			const counter = window as unknown as { __linkClicks: number };
			counter.__linkClicks = 0;
			document.addEventListener("click", (event) => {
				if ((event.target as Element).closest("a[href]") !== null) {
					counter.__linkClicks += 1;
				}
			});
		});
		return async () => {
			// Long enough for a tab the press opened to be reported.
			await page.waitForTimeout(300);
			return {
				openedPages,
				linkClicks: await page.evaluate(
					() => (window as unknown as { __linkClicks: number }).__linkClicks,
				),
			};
		};
	};

	const centerOfLink = async (
		page: Page,
	): Promise<{ x: number; y: number }> => {
		const box = await page.locator("a[href]").boundingBox();
		if (!box) {
			throw new Error("no link is drawn");
		}
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	};

	// A press of no length reaches the page before the pointer capture that keeps a
	// longer one from clicking, so each length can fail where the other does not.
	for (const delay of [0, 120]) {
		test(`in a shape picks the shape and opens nothing (${delay} ms)`, async ({
			canvas,
			page,
		}) => {
			await loadMarkedDoc(page, [{ text: "docs", link: LINK }]);
			const readLinks = await watchLinks(page);
			const { x, y } = await centerOfLink(page);
			await page.mouse.click(x, y, { delay });

			await expect.poll(() => canvas.selectedObjectIds()).toEqual([SHAPE_ID]);
			expect(await readLinks()).toEqual({ openedPages: 0, linkClicks: 0 });
		});

		test(`in a connector label picks the connector and opens nothing (${delay} ms)`, async ({
			canvas,
			page,
		}) => {
			await loadMarkedDoc(page, [], [{ text: "docs", link: LINK }]);
			const readLinks = await watchLinks(page);
			const { x, y } = await centerOfLink(page);
			await page.mouse.click(x, y, { delay });

			await expect
				.poll(() => canvas.selectedObjectIds())
				.toEqual([CONNECTOR_ID]);
			expect(await readLinks()).toEqual({ openedPages: 0, linkClicks: 0 });
		});

		test(`in the open editor places the caret, the page hearing of no click on it (${delay} ms)`, async ({
			canvas,
			page,
		}) => {
			await loadMarkedDoc(page, [{ text: "docs", link: LINK }]);
			await openEditor(canvas);
			expect(await canvas.textEditorSelection()).toEqual({ start: 4, end: 4 });
			const readLinks = await watchLinks(page);
			const { x, y } = await centerOfLink(page);
			await page.mouse.click(x, y, { delay });

			await expect
				.poll(() => canvas.textEditorSelection())
				.toEqual({ start: 2, end: 2 });
			expect(await readLinks()).toEqual({ openedPages: 0, linkClicks: 0 });
		});
	}
});
