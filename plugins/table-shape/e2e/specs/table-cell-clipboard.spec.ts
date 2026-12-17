import { test, expect, selectors } from "@jiscribe/canvas-sdk/testing/e2e";
import type { CanvasDriver } from "@jiscribe/canvas-sdk/testing/e2e";

import {
	cellCenter,
	cellCount,
	cellFillColor,
	cellRect,
	fillCell,
	selectedCellIds,
} from "../support/tableDom";

/**
 * Copy, Cut and Paste over picked cells, in a real browser: the shortcuts are
 * core's own, and what is the table's is what they mean over a cell pick (the
 * `copy` / `paste` of its cells). Only a browser shows the OS clipboard holding
 * tab-separated text, the cells' formatting travelling in jiscribe's own
 * clipboard format to a screen that did not copy them, and the pasted text,
 * fill and weight drawn where they landed.
 *
 * The OS clipboard's text/html goes both ways too: a copy writes the cells as
 * an HTML table with their formatting, and a paste of text with HTML beside it
 * — a spreadsheet's, written here by hand in the shapes Excel (class rules in
 * a `<style>`) and Google Sheets (inline styles) use, not copied from either —
 * lays that formatting over the cells. Parsing the HTML and checking colors
 * need a browser, so this is where they are tested
 * (readTableHtmlGrid.ts; the rest is unit tested beside matchTableHtmlStyles).
 *
 * A paste on the screen that copied recognises its own copy id on the OS
 * clipboard and is served from the canvas's own clipboard; that path and the
 * fallback for browsers without custom formats are unit tested
 * (canvasReducer.partClipboard.test.ts, clipboardPasteRead.test.ts).
 */

/** A swatch of the shared grid. */
const RED = "#dc2626";

/** The menu section of the background color (BackgroundColorMenu). */
const BG_COLOR_SECTION = "bg-color";

async function clickCell(
	canvas: CanvasDriver,
	objectId: string,
	cellId: string,
): Promise<void> {
	await canvas.clickAt(await cellCenter(canvas, objectId, cellId));
}

/** Picks one swatch of the menu's background grid, opening it first. */
async function pickMenuFill(
	canvas: CanvasDriver,
	cssColor: string,
): Promise<void> {
	await canvas.openObjectMenu(BG_COLOR_SECTION);
	await canvas.page.locator(selectors.objectMenuSet("fill", cssColor)).click();
}

/** What the OS clipboard holds as text. */
async function readClipboardText(canvas: CanvasDriver): Promise<string> {
	return canvas.page.evaluate(() => navigator.clipboard.readText());
}

/** `navigator.clipboard` with the `unsanitized` option Chromium's `read` takes. */
type ClipboardWithReadOptions = {
	read(options?: { unsanitized?: string[] }): Promise<ClipboardItems>;
};

/** The OS clipboard's text/html as it holds it, unsanitized; null when there is none. */
async function readClipboardHtml(canvas: CanvasDriver): Promise<string | null> {
	return canvas.page.evaluate(async () => {
		const clipboard: ClipboardWithReadOptions = navigator.clipboard;
		const [item] = await clipboard.read({ unsanitized: ["text/html"] });
		return item?.types.includes("text/html")
			? (await item.getType("text/html")).text()
			: null;
	});
}

/**
 * Puts `text` and `html` on the OS clipboard as another application would,
 * and reads the text/html back as the clipboard then holds it.
 */
async function writeClipboardHtml(
	canvas: CanvasDriver,
	text: string,
	html: string,
): Promise<string | null> {
	await canvas.page.evaluate(
		async ([plain, markup]) => {
			await navigator.clipboard.write([
				new ClipboardItem({
					"text/plain": new Blob([plain], { type: "text/plain" }),
					"text/html": new Blob([markup], { type: "text/html" }),
				}),
			]);
		},
		[text, html] as const,
	);
	return readClipboardHtml(canvas);
}

/** The color every element showing exactly `text` is drawn in. */
async function drawnColors(
	canvas: CanvasDriver,
	text: string,
): Promise<string[]> {
	return canvas.page
		.getByText(text, { exact: true })
		.evaluateAll((elements) =>
			elements.map((element) => getComputedStyle(element).color),
		);
}

/**
 * The cells `text` is drawn in, judged by where the middle of each element
 * showing exactly that text falls.
 */
async function cellsDrawing(
	canvas: CanvasDriver,
	objectId: string,
	text: string,
	cellIds: readonly string[],
): Promise<string[]> {
	const found: string[] = [];
	for (const drawn of await canvas.page
		.getByText(text, { exact: true })
		.all()) {
		const box = await drawn.boundingBox();
		if (box === null) {
			continue;
		}
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		for (const cellId of cellIds) {
			const cell = await cellRect(canvas, objectId, cellId);
			if (
				x > cell.x &&
				x < cell.x + cell.width &&
				y > cell.y &&
				y < cell.y + cell.height
			) {
				found.push(cellId);
			}
		}
	}
	return found.sort();
}

/** The weight of every element showing exactly `text`. */
async function drawnWeights(
	canvas: CanvasDriver,
	text: string,
): Promise<string[]> {
	return canvas.page
		.getByText(text, { exact: true })
		.evaluateAll((elements) =>
			elements.map((element) => getComputedStyle(element).fontWeight),
		);
}

const CELL_IDS_2X2 = ["r0c0", "r0c1", "r1c0", "r1c1"];

test.describe("table cell clipboard", () => {
	test("copies a picked range to the OS clipboard as tab-separated text", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await fillCell(canvas, id, "r0c0", "alpha");
		await fillCell(canvas, id, "r0c1", "beta");
		await fillCell(canvas, id, "r1c0", "gamma");
		await fillCell(canvas, id, "r1c1", "delta");

		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r0c0");
		await canvas.shiftClickAt(await cellCenter(canvas, id, "r1c1"));
		expect(await selectedCellIds(canvas, id)).toEqual(CELL_IDS_2X2);
		await canvas.copy();

		await expect
			.poll(() => readClipboardText(canvas))
			.toBe("alpha\tbeta\ngamma\tdelta");
	});

	test("pastes copied cells with their fill and weight, and picks the pasted range", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await fillCell(canvas, id, "r0c0", "alpha");
		await fillCell(canvas, id, "r0c1", "beta");

		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r0c0");
		await canvas.page.keyboard.press("ControlOrMeta+b");
		await pickMenuFill(canvas, RED);
		await canvas.shiftClickAt(await cellCenter(canvas, id, "r0c1"));
		expect(await selectedCellIds(canvas, id)).toEqual(["r0c0", "r0c1"]);
		await canvas.copy();
		await expect.poll(() => readClipboardText(canvas)).toBe("alpha\tbeta");

		await clickCell(canvas, id, "r1c0");
		await canvas.paste();

		await expect
			.poll(() => cellsDrawing(canvas, id, "alpha", CELL_IDS_2X2))
			.toEqual(["r0c0", "r1c0"]);
		expect(await cellsDrawing(canvas, id, "beta", CELL_IDS_2X2)).toEqual([
			"r0c1",
			"r1c1",
		]);
		expect(await cellFillColor(canvas, id, "r1c0")).toBe(
			await canvas.normalizeColor(RED),
		);
		expect(await drawnWeights(canvas, "alpha")).toEqual(["700", "700"]);
		expect(await selectedCellIds(canvas, id)).toEqual(["r1c0", "r1c1"]);
	});

	test("pastes copied cells with their fill and weight on a screen that did not copy them", async ({
		canvas,
	}) => {
		const sourceId = await canvas.placeShape("Table");
		await fillCell(canvas, sourceId, "r0c0", "alpha");
		await canvas.selectAt(await cellCenter(canvas, sourceId, "r1c1"));
		await clickCell(canvas, sourceId, "r0c0");
		await canvas.page.keyboard.press("ControlOrMeta+b");
		await pickMenuFill(canvas, RED);
		await canvas.copy();
		await expect.poll(() => readClipboardText(canvas)).toBe("alpha");

		// The reload leaves the canvas empty and its own clipboard with it.
		await canvas.page.reload();
		await expect
			.poll(async () => (await canvas.captureObjects()).length)
			.toBe(0);
		const targetId = await canvas.placeShape("Table");
		await canvas.selectAt(await cellCenter(canvas, targetId, "r1c1"));
		await clickCell(canvas, targetId, "r1c0");
		await canvas.paste();

		await expect
			.poll(() => cellsDrawing(canvas, targetId, "alpha", CELL_IDS_2X2))
			.toEqual(["r1c0"]);
		expect(await cellFillColor(canvas, targetId, "r1c0")).toBe(
			await canvas.normalizeColor(RED),
		);
		expect(await drawnWeights(canvas, "alpha")).toEqual(["700"]);
	});

	test("pastes through the context menu's Paste over a cell pick", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await fillCell(canvas, id, "r0c0", "alpha");
		await fillCell(canvas, id, "r0c1", "beta");

		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r0c0");
		await canvas.shiftClickAt(await cellCenter(canvas, id, "r0c1"));
		await canvas.copy();
		await expect.poll(() => readClipboardText(canvas)).toBe("alpha\tbeta");

		await clickCell(canvas, id, "r1c0");
		await canvas.openContextMenu(await cellCenter(canvas, id, "r1c0"));
		await canvas.clickContextMenuItem("paste");

		await expect
			.poll(() => cellsDrawing(canvas, id, "alpha", CELL_IDS_2X2))
			.toEqual(["r0c0", "r1c0"]);
		expect(await cellsDrawing(canvas, id, "beta", CELL_IDS_2X2)).toEqual([
			"r0c1",
			"r1c1",
		]);
		expect(await selectedCellIds(canvas, id)).toEqual(["r1c0", "r1c1"]);
		await expect.poll(() => canvas.contextMenuVisible()).toBe(false);
	});

	test("cut empties the picked cells, keeps them picked and leaves their text on the clipboard", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await fillCell(canvas, id, "r0c0", "gone");
		await fillCell(canvas, id, "r1c1", "kept");

		await canvas.selectAt(await cellCenter(canvas, id, "r1c0"));
		await clickCell(canvas, id, "r0c0");
		await canvas.cut();

		await expect(canvas.page.getByText("gone", { exact: true })).toHaveCount(0);
		await expect.poll(() => readClipboardText(canvas)).toBe("gone");
		expect(await selectedCellIds(canvas, id)).toEqual(["r0c0"]);
		expect(await cellCount(canvas, id)).toBe(4);
		await expect(
			canvas.page.getByText("kept", { exact: true }).first(),
		).toBeVisible();
	});

	// An in-canvas copy is made first and then overwritten from outside: the
	// copy's cells must not come back for text they did not write.
	test("pastes tab-separated text from elsewhere as text alone, growing the table to hold it", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await fillCell(canvas, id, "r0c0", "inside");
		await canvas.selectAt(await cellCenter(canvas, id, "r0c1"));
		await clickCell(canvas, id, "r1c1");
		await pickMenuFill(canvas, RED);
		await clickCell(canvas, id, "r0c0");
		await canvas.copy();
		await expect.poll(() => readClipboardText(canvas)).toBe("inside");
		await canvas.page.evaluate(() =>
			navigator.clipboard.writeText('"x1 top\nx1 bottom"\tx2\r\ny1\ty2\r\n'),
		);

		await clickCell(canvas, id, "r1c1");
		await canvas.paste();

		await expect.poll(() => cellCount(canvas, id)).toBe(9);
		const cellIds = ["r1c1", "r1c2", "r2c1", "r2c2"];
		// The quoted value's line break stays inside its cell; getByText matches
		// it with the break read as a space.
		expect(await cellsDrawing(canvas, id, "x1 top x1 bottom", cellIds)).toEqual(
			["r1c1"],
		);
		expect(await cellsDrawing(canvas, id, "y2", cellIds)).toEqual(["r2c2"]);
		expect(await cellFillColor(canvas, id, "r1c1")).toBe(
			await canvas.normalizeColor(RED),
		);
		await expect(canvas.page.getByText("inside", { exact: true })).toHaveCount(
			1,
		);
		expect(await selectedCellIds(canvas, id)).toEqual(cellIds);
	});

	test("copies the picked cells to the OS clipboard as an HTML table with their formatting", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await fillCell(canvas, id, "r0c0", "alpha");
		await fillCell(canvas, id, "r0c1", "beta");
		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r0c0");
		await canvas.page.keyboard.press("ControlOrMeta+b");
		await pickMenuFill(canvas, RED);
		await canvas.shiftClickAt(await cellCenter(canvas, id, "r0c1"));
		await canvas.copy();
		await expect.poll(() => readClipboardText(canvas)).toBe("alpha\tbeta");

		const html = await readClipboardHtml(canvas);
		const cells = await canvas.page.evaluate((markup) => {
			const parsed = new DOMParser().parseFromString(markup ?? "", "text/html");
			return [...parsed.querySelectorAll("td")].map((cell) => ({
				text: cell.textContent,
				fill: cell.style.backgroundColor,
				weight: cell.style.fontWeight,
			}));
		}, html);

		expect(cells).toEqual([
			{
				text: "alpha",
				fill: await canvas.normalizeColor(RED),
				weight: "bold",
			},
			{ text: "beta", fill: "", weight: "" },
		]);
	});

	test("pastes Excel-style HTML with its class rules' fill, weight and color", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r0c0");
		// Excel-style, written by hand: the formatting is in class rules, a
		// default black text color and a white fill on the other class.
		const written = await writeClipboardHtml(
			canvas,
			"xl1\txl2\r\n",
			"<html><head><style><!--" +
				".xl65 {background:#FFC000; mso-pattern:black none; font-weight:700; color:windowtext;}" +
				" td.xl66 {color:#C00000; background:white;}" +
				"--></style></head><body><table>" +
				"<!--StartFragment--><tr><td class=xl65>xl1</td><td class=xl66>xl2</td></tr>" +
				"<!--EndFragment--></table></body></html>",
		);
		expect(written).toContain(".xl65");

		await canvas.paste();

		await expect
			.poll(() => cellsDrawing(canvas, id, "xl1", CELL_IDS_2X2))
			.toEqual(["r0c0"]);
		expect(await cellFillColor(canvas, id, "r0c0")).toBe(
			await canvas.normalizeColor("#FFC000"),
		);
		expect(await drawnWeights(canvas, "xl1")).toEqual(["700"]);
		expect(await drawnColors(canvas, "xl2")).toEqual([
			await canvas.normalizeColor("#C00000"),
		]);
		expect(await cellFillColor(canvas, id, "r0c1")).toBe("rgba(0, 0, 0, 0)");
		expect(await drawnWeights(canvas, "xl2")).not.toEqual(["700"]);
	});

	test("pastes spreadsheet-style HTML with its inline fill and weight, dropping a color the browser does not draw", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r1c0");
		// Spreadsheet-style, written by hand: inline styles on each cell, a
		// default white fill on the second, and wrappers around the content.
		await writeClipboardHtml(
			canvas,
			"gs1\tgs2",
			"<table><tbody><tr>" +
				'<td style="background-color:#00ff00;font-weight:bold;">gs1</td>' +
				'<td style="background-color:#ffffff;"><font color="notacolor"><i>gs2</i></font></td>' +
				"</tr></tbody></table>",
		);

		await canvas.paste();

		await expect
			.poll(() => cellsDrawing(canvas, id, "gs1", CELL_IDS_2X2))
			.toEqual(["r1c0"]);
		expect(await cellFillColor(canvas, id, "r1c0")).toBe(
			await canvas.normalizeColor("#00ff00"),
		);
		expect(await drawnWeights(canvas, "gs1")).toEqual(["700"]);
		expect(await cellFillColor(canvas, id, "r1c1")).toBe("rgba(0, 0, 0, 0)");
		expect(
			await canvas.page
				.getByText("gs2", { exact: true })
				.evaluate((element) => getComputedStyle(element).fontStyle),
		).toBe("italic");
		expect(await drawnColors(canvas, "gs2")).toEqual(
			await drawnColors(canvas, "gs1"),
		);
	});

	test("reads a wrapper around a cell's whole content, not one around part of it, and a lone wrapper with no table", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r0c0");
		await writeClipboardHtml(
			canvas,
			"whole\tpart rest",
			"<table><tr><td><b>whole</b></td><td><b>part</b> rest</td></tr></table>",
		);
		await canvas.paste();
		await expect
			.poll(() => cellsDrawing(canvas, id, "whole", CELL_IDS_2X2))
			.toEqual(["r0c0"]);
		expect(await drawnWeights(canvas, "whole")).toEqual(["700"]);
		expect(await drawnWeights(canvas, "part rest")).not.toEqual(["700"]);

		// Spreadsheet-style single cell, written by hand: no table, one element
		// holding the text beside a style sheet.
		await clickCell(canvas, id, "r1c0");
		await writeClipboardHtml(
			canvas,
			"lone",
			"<google-sheets-html-origin><style>td {border: 1px solid #ccc;}</style>" +
				'<span style="font-weight:bold">lone</span></google-sheets-html-origin>',
		);
		await canvas.paste();
		await expect
			.poll(() => cellsDrawing(canvas, id, "lone", CELL_IDS_2X2))
			.toEqual(["r1c0"]);
		expect(await drawnWeights(canvas, "lone")).toEqual(["700"]);
	});

	test("reads only the class selectors it knows, tag-qualified over bare, on a font wrapper too, and the first table's own rows", async ({
		canvas,
	}) => {
		const id = await canvas.placeShape("Table");
		await canvas.selectAt(await cellCenter(canvas, id, "r1c1"));
		await clickCell(canvas, id, "r0c0");
		// Excel-style, written by hand: a descendant selector to ignore, a
		// `td.` rule over a bare one, a class on a <font> wrapper, and a table
		// nested in the third cell whose two rows must not count as the pasted ones.
		const written = await writeClipboardHtml(
			canvas,
			"n1\tn2\tn3",
			"<style>div .xl80 {font-weight:700;} .xl80 {background:#0000ff;}" +
				" td.xl80 {background:#00ff00;} .xl81 {color:#C00000;}</style>" +
				"<table><tr><td class=xl80>n1</td><td><font class=xl81>n2</font></td>" +
				'<td style="font-style:italic">n3<table><tr><td>x</td></tr><tr><td>y</td></tr></table></td>' +
				"</tr></table>",
		);
		expect(written).toContain("td.xl80");

		await canvas.paste();

		await expect
			.poll(() => cellsDrawing(canvas, id, "n1", CELL_IDS_2X2))
			.toEqual(["r0c0"]);
		expect(await cellFillColor(canvas, id, "r0c0")).toBe(
			await canvas.normalizeColor("#00ff00"),
		);
		expect(await drawnWeights(canvas, "n1")).not.toEqual(["700"]);
		expect(await drawnColors(canvas, "n2")).toEqual([
			await canvas.normalizeColor("#C00000"),
		]);
		expect(
			await canvas.page
				.getByText("n3", { exact: true })
				.evaluate((element) => getComputedStyle(element).fontStyle),
		).toBe("italic");
	});
});
