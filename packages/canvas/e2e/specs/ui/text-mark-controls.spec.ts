import type { CanvasDoc, NestedCanvasDoc, TextRun } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { inShownScreen, selectors } from "../../support/selectors";

/**
 * Putting the marks of a text (a link, a highlight, inline code) on and taking them
 * off by hand, from the ObjectMenu, the properties sidebar and the keyboard.
 *
 * - A mark lands on the characters selected in the open editor, or on the whole text
 *   of the selected object; a caret in a link means that link
 * - The link's URL is typed into a field that takes the focus and hands it back to
 *   the editor, and writes nothing before it is committed, nor anything that makes no
 *   URL
 * - Text with no character is offered none of the three
 * - On an opened `canvas` object all of it works as in the file, and stays there
 *
 * Presses are held for PRESS_MS: one of no length ends before the recognizer has
 * taken the pointer, which hides what a real press does to the focus.
 */

const LINK = "https://example.com/docs";
const YELLOW = "#eab30880";
const BLUE = "#3b82f680";

const PRESS_MS = 120;

const SHAPE_ID = "marked";
const OTHER_SHAPE_ID = "other";
const POLYLINE_ID = "route";
const CONNECTOR_ID = "line";

/** Loads a rect holding `text`, a second one, a polyline, and a labelled connector joining the two rects. */
const loadDoc = async (
	page: Page,
	text: string | TextRun[],
	label: string | TextRun[] = "Yes",
): Promise<void> => {
	await loadHarnessDoc(
		page,
		JSON.stringify({
			version: 1,
			root: [
				{
					id: SHAPE_ID,
					type: "rect",
					x: 160,
					y: 240,
					width: 200,
					height: 100,
					text,
				},
				{
					id: OTHER_SHAPE_ID,
					type: "rect",
					x: 620,
					y: 240,
					width: 140,
					height: 100,
					text: "other",
				},
				{
					id: POLYLINE_ID,
					type: "polyline",
					points: [
						{ x: 160, y: 160 },
						{ x: 360, y: 160 },
					],
				},
				{
					id: CONNECTOR_ID,
					type: "connector",
					source: { owner: { id: SHAPE_ID }, anchor: { kind: "center" } },
					target: {
						owner: { id: OTHER_SHAPE_ID },
						anchor: { kind: "center" },
					},
					...(label.length > 0 && { label: { text: label, position: 0.5 } }),
				},
			],
		}),
	);
	await expect(page.locator(`[data-id="${SHAPE_ID}"]`).first()).toBeVisible();
};

const centerOf = async (page: Page, id: string): Promise<Point> => {
	const box = await page
		.locator(inShownScreen(`[data-id="${id}"]`))
		.first()
		.boundingBox();
	if (!box) {
		throw new Error(`${id} is not drawn`);
	}
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Selects a rect by a press beside its text, so the press lands on the shape. */
const selectShape = async (canvas: CanvasDriver, id: string): Promise<void> => {
	const { x, y } = await centerOf(canvas.page, id);
	await canvas.page.mouse.click(x, y + 35, { delay: PRESS_MS });
	await expect.poll(() => canvas.selectedObjectIds()).toEqual([id]);
};

/** Opens the editor on a shape and selects a stretch of its text; a caret where `start` is `end`. */
const editStretch = async (
	canvas: CanvasDriver,
	start: number,
	end: number,
	id: string = SHAPE_ID,
): Promise<void> => {
	const { keyboard, mouse } = canvas.page;
	const { x, y } = await centerOf(canvas.page, id);
	await mouse.dblclick(x, y);
	await canvas.waitForTextEditor();
	await keyboard.press("Control+Home");
	for (let step = 0; step < start; step += 1) {
		await keyboard.press("ArrowRight");
	}
	for (let step = start; step < end; step += 1) {
		await keyboard.press("Shift+ArrowRight");
	}
	expect(await canvas.textEditorSelection()).toEqual({ start, end });
};

/** Asserts the editor is open with the focus, and the stretch given selected in it. */
const expectEditorHolds = async (
	canvas: CanvasDriver,
	start: number,
	end: number,
): Promise<void> => {
	await expect.poll(() => canvas.isTextEditorFocused()).toBe(true);
	await expect.poll(() => canvas.textEditorSelection()).toEqual({ start, end });
};

const press = (page: Page, selector: string): Promise<void> =>
	page.click(selector, { delay: PRESS_MS });

/**
 * Opens the link field with `open` and waits for it to have the focus: a key typed
 * ahead of the frame a press is taken in would go to the canvas.
 */
const openLinkField = async (
	page: Page,
	open: () => Promise<void> = () => page.keyboard.press("Control+k"),
): Promise<void> => {
	await open();
	await expect(page.locator(selectors.linkField)).toBeFocused();
};

/** Presses the ObjectMenu's link button, as it is while the field is closed. */
const pressLinkButton = (page: Page) => (): Promise<void> =>
	press(page, selectors.objectMenuCommand("editLink"));

const openLink = (page: Page) => page.getByRole("link", { name: "Open link" });
const removeLink = (page: Page) =>
	page.getByRole("button", { name: "Remove link" });

/**
 * Opens the link with `press` and closes the tab it came up in. Its address is
 * answered from here, so the test does not reach the network.
 */
const expectLinkOpenedBy = async (
	page: Page,
	press: () => Promise<void>,
): Promise<void> => {
	await page
		.context()
		.route(LINK, (route) =>
			route.fulfill({ contentType: "text/html", body: "opened" }),
		);
	const [openedPage] = await Promise.all([
		page.context().waitForEvent("page"),
		press(),
	]);
	await expect.poll(() => openedPage.url()).toBe(LINK);
	await openedPage.close();
	await page.bringToFront();
};

/** An object's text, or a connector's label, as the canvas would save it. */
const savedText = async (
	canvas: CanvasDriver,
	id: string = SHAPE_ID,
): Promise<unknown> => {
	const { root } = await canvas.savedDoc();
	const saved = root.find((object) => object.id === id) as {
		text?: unknown;
		label?: { text?: unknown };
	};
	return id === CONNECTOR_ID ? saved.label?.text : saved.text;
};

/** Presses a chord and reports whether the page claimed it from the browser. */
const isChordClaimed = async (page: Page, chord: string): Promise<boolean> => {
	// Caught on the way down, as whatever takes the key may stop it there, and read
	// once the dispatch is over.
	const keydown = await page.evaluateHandle(() => {
		const caught: { event: KeyboardEvent | null } = { event: null };
		window.addEventListener(
			"keydown",
			(event) => {
				caught.event = event;
			},
			{ capture: true },
		);
		return caught;
	});
	await page.keyboard.press(chord);
	return await keydown.evaluate(({ event }) => {
		if (event === null) {
			throw new Error("the page heard of no key");
		}
		return event.defaultPrevented;
	});
};

test.describe("linking from the ObjectMenu", () => {
	test("Ctrl+K links the selected word alone, the editor taking the focus and the word back", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "see docs now");
		await editStretch(canvas, 4, 8);

		await openLinkField(page);
		const field = page.locator(selectors.linkField);
		await page.keyboard.type("example.com/docs");
		// Nothing is linked before Enter.
		expect(
			(await canvas.drawnTextRuns(SHAPE_ID)).map(({ link }) => link),
		).toEqual([null]);
		await page.keyboard.press("Enter");

		await expect(field).toHaveCount(0);
		await expectEditorHolds(canvas, 4, 8);
		await page.keyboard.press("ArrowRight");
		await page.keyboard.type("!");
		await canvas.commitText();
		expect(await savedText(canvas)).toEqual([
			{ text: "see " },
			{ text: "docs", link: LINK },
			{ text: "! now" },
		]);
	});

	test("a caret in a link means the whole link, whose button takes it off", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, [
			{ text: "see " },
			{ text: "the ", link: LINK, fontWeight: "bold" },
			{ text: "docs", link: LINK },
			{ text: " or " },
			{ text: "this", link: "https://example.com/other" },
		]);
		await editStretch(canvas, 9, 9);

		await openLinkField(page, pressLinkButton(page));
		await expect(page.locator(selectors.linkField)).toHaveValue(LINK);
		await removeLink(page).click({ delay: PRESS_MS });

		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await expectEditorHolds(canvas, 9, 9);
		await canvas.commitText();
		expect(await savedText(canvas)).toEqual([
			{ text: "see " },
			{ text: "the ", fontWeight: "bold" },
			{ text: "docs or " },
			{ text: "this", link: "https://example.com/other" },
		]);
	});

	test("links the whole text of a selected shape, and takes it off, a step of the history each", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		await selectShape(canvas, SHAPE_ID);

		await openLinkField(page, pressLinkButton(page));
		await page.keyboard.type("example.com/docs");
		await page.keyboard.press("Enter");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		const linked = [{ text: "docs", link: LINK }];
		await expect.poll(() => savedText(canvas)).toEqual(linked);

		await openLinkField(page);
		await removeLink(page).click({ delay: PRESS_MS });
		await expect.poll(() => savedText(canvas)).toBe("docs");

		await canvas.undo();
		await expect.poll(() => savedText(canvas)).toEqual(linked);
		await canvas.undo();
		await expect.poll(() => savedText(canvas)).toBe("docs");
	});

	test("links a selected connector's label", async ({ canvas, page }) => {
		await loadDoc(page, "docs");
		const { x, y } = await centerOf(page, CONNECTOR_ID);
		await page.mouse.click(x, y, { delay: PRESS_MS });
		await expect.poll(() => canvas.selectedObjectIds()).toEqual([CONNECTOR_ID]);

		await openLinkField(page);
		await page.keyboard.type("docs@example.com");
		await page.keyboard.press("Enter");
		await expect
			.poll(() => savedText(canvas, CONNECTOR_ID))
			.toEqual([{ text: "Yes", link: "mailto:docs@example.com" }]);
	});

	test("text that makes no URL is refused with the reason, and dropped on leaving", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		await selectShape(canvas, SHAPE_ID);
		await openLinkField(page);
		await page.keyboard.type("docs");
		await page.keyboard.press("Enter");

		const field = page.locator(selectors.linkField);
		const reason = page.getByText("Enter a web address (https://…)");
		await expect(field).toBeFocused();
		await expect(field).toHaveAttribute("aria-invalid", "true");
		await expect(reason).toBeVisible();
		await page.keyboard.type("x");
		await expect(reason).toHaveCount(0);

		await selectShape(canvas, OTHER_SHAPE_ID);
		expect(await savedText(canvas)).toBe("docs");
		expect(await savedText(canvas, OTHER_SHAPE_ID)).toBe("other");
	});

	test("Escape in the field closes the field alone, over a selection and in the editor", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		await selectShape(canvas, SHAPE_ID);
		await openLinkField(page);
		await page.keyboard.type("example.com");
		await page.keyboard.press("Escape");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		expect(await canvas.selectedObjectIds()).toEqual([SHAPE_ID]);

		await editStretch(canvas, 0, 4);
		await openLinkField(page);
		await page.keyboard.type("example.com");
		await page.keyboard.press("Escape");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await expectEditorHolds(canvas, 0, 4);
		await canvas.commitText();
		expect(await savedText(canvas)).toBe("docs");
	});

	test("Escape on the field's buttons closes the field alone too", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, [{ text: "docs", link: LINK }]);
		await selectShape(canvas, SHAPE_ID);
		await openLinkField(page);
		await page.keyboard.press("Tab");
		await expect(openLink(page)).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		expect(await canvas.selectedObjectIds()).toEqual([SHAPE_ID]);

		await editStretch(canvas, 0, 4);
		await openLinkField(page);
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		await expect(removeLink(page)).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await expectEditorHolds(canvas, 0, 4);
	});

	test("Open shows the link in a new tab, from the editor too", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, [{ text: "docs", link: LINK }]);
		await editStretch(canvas, 1, 1);
		await openLinkField(page, pressLinkButton(page));
		await expectLinkOpenedBy(page, () =>
			openLink(page).click({ delay: PRESS_MS }),
		);
		await expect(page.locator(selectors.textEditor)).toBeVisible();
	});

	test("Enter presses Open and Remove, not opening the selected shape's editor", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, [{ text: "docs", link: LINK }]);
		await selectShape(canvas, SHAPE_ID);
		await openLinkField(page);
		await page.keyboard.press("Tab");
		await expectLinkOpenedBy(page, () => page.keyboard.press("Enter"));
		await expect(openLink(page)).toBeFocused();

		await page.keyboard.press("Tab");
		await page.keyboard.press("Enter");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await expect.poll(() => savedText(canvas)).toBe("docs");
		await expect(page.locator(selectors.textEditor)).toHaveCount(0);
	});
});

test.describe("the link field and the focus", () => {
	test("the editor stays typed into while the section is open, its text emptied and typed anew", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		await editStretch(canvas, 0, 4);
		await openLinkField(page);

		// Back into the text with the section open.
		const { x, y } = await centerOf(page, SHAPE_ID);
		await page.mouse.click(x, y, { delay: PRESS_MS });
		await expect.poll(() => canvas.isTextEditorFocused()).toBe(true);
		await expect(page.locator(selectors.linkField)).toBeVisible();

		await page.keyboard.press("Control+a");
		await page.keyboard.press("Delete");
		// No character is left to link.
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await page.keyboard.type("guides", { delay: 30 });
		expect(await canvas.textEditorText()).toBe("guides");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await canvas.commitText();
		expect(await savedText(canvas)).toBe("guides");
	});

	test("Ctrl+K leaves an IME composition alone, and opens the field once it is over", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		await editStretch(canvas, 4, 4);
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Input.imeSetComposition", {
			text: "にほ",
			selectionStart: 2,
			selectionEnd: 2,
		});
		await page.keyboard.press("Control+k");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		expect(await canvas.isTextEditorFocused()).toBe(true);

		await cdp.send("Input.insertText", { text: "日本" });
		expect(await canvas.textEditorText()).toBe("docs日本");
		await openLinkField(page);
	});

	test("Ctrl+K is left to the browser where there is no field to show", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		expect(await isChordClaimed(page, "Control+k")).toBe(false);

		await selectShape(canvas, SHAPE_ID);
		expect(await isChordClaimed(page, "Control+k")).toBe(true);
		await page.keyboard.press("Escape");

		// A rect and a polyline are offered no text section in common.
		const { x, y } = await centerOf(page, POLYLINE_ID);
		await page.keyboard.down("Control");
		await page.mouse.click(x, y, { delay: PRESS_MS });
		await page.keyboard.up("Control");
		await expect
			.poll(() => canvas.selectedObjectIds())
			.toEqual(expect.arrayContaining([SHAPE_ID, POLYLINE_ID]));
		expect(await isChordClaimed(page, "Control+k")).toBe(false);
		await expect(page.locator(selectors.linkField)).toHaveCount(0);

		await canvas.enterPreview();
		expect(await isChordClaimed(page, "Control+k")).toBe(false);
	});
});

test.describe("linking from the properties sidebar", () => {
	test("Ctrl+K focuses the field of an open sidebar, and Enter links the text, the field staying", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "see docs now");
		await canvas.openPropertyPanel();
		await editStretch(canvas, 4, 8);

		await openLinkField(page);
		const field = page.locator(selectors.linkField);
		await page.keyboard.type("example.com/docs");
		await page.keyboard.press("Enter");
		await expectEditorHolds(canvas, 4, 8);
		await expect(field).toHaveValue(LINK);

		await removeLink(page).click({ delay: PRESS_MS });
		await expect(field).toHaveValue("");
		await expectEditorHolds(canvas, 4, 8);
		await canvas.commitText();
		expect(await savedText(canvas)).toBe("see docs now");
	});

	test("Ctrl+K focuses the field each time, one it was left in included", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "see docs now");
		await canvas.openPropertyPanel();
		await editStretch(canvas, 4, 8);
		for (let round = 0; round < 2; round++) {
			await openLinkField(page);
			await page.keyboard.press("Escape");
			await expectEditorHolds(canvas, 4, 8);
		}
	});

	test("Ctrl+K opens the closed sidebar and its collapsed section over a selected shape", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		await canvas.openPropertyPanel();
		await selectShape(canvas, SHAPE_ID);
		await press(page, selectors.propertyPanelSection("text"));
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await canvas.closePropertyPanel();

		await openLinkField(page);
		await expect(page.locator(selectors.linkField)).toBeInViewport();
	});

	test("a URL typed is written on leaving, and what makes none is not carried to the next shape", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "docs");
		await canvas.openPropertyPanel();
		await selectShape(canvas, SHAPE_ID);
		const field = page.locator(selectors.linkField);
		await field.click({ delay: PRESS_MS });
		await page.keyboard.type("docs");
		await page.keyboard.press("Enter");
		await expect(field).toHaveAttribute("aria-invalid", "true");

		await selectShape(canvas, OTHER_SHAPE_ID);
		await expect(field).toHaveValue("");
		await expect(field).toHaveAttribute("aria-invalid", "false");

		await field.click({ delay: PRESS_MS });
		await page.keyboard.type("example.com/docs");
		await selectShape(canvas, SHAPE_ID);
		await expect(field).toHaveValue("");
		expect(await savedText(canvas)).toBe("docs");
		expect(await savedText(canvas, OTHER_SHAPE_ID)).toEqual([
			{ text: "other", link: LINK },
		]);
		await canvas.undo();
		await expect.poll(() => savedText(canvas, OTHER_SHAPE_ID)).toBe("other");
	});

	test("the highlight and inline code are a press away there too", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "see docs now");
		await canvas.openPropertyPanel();
		await editStretch(canvas, 4, 8);
		await press(page, selectors.propertyPanelSet("highlight", BLUE));
		await press(page, selectors.propertyPanelCommand("toggleCode"));
		await expectEditorHolds(canvas, 4, 8);
		await canvas.commitText();
		expect(await savedText(canvas)).toEqual([
			{ text: "see " },
			{ text: "docs", highlight: BLUE, code: true },
			{ text: " now" },
		]);
	});
});

test.describe("highlighting and inline code", () => {
	test("Ctrl+E and Ctrl+Shift+H mark the stretch selected in the editor, and take it off again", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "run npm now");
		await editStretch(canvas, 4, 7);
		await page.keyboard.press("Control+e");
		await page.keyboard.press("Control+Shift+H");
		await expectEditorHolds(canvas, 4, 7);
		await canvas.commitText();
		expect(await savedText(canvas)).toEqual([
			{ text: "run " },
			{ text: "npm", code: true, highlight: YELLOW },
			{ text: " now" },
		]);

		await editStretch(canvas, 4, 7);
		await page.keyboard.press("Control+e");
		await page.keyboard.press("Control+Shift+H");
		await canvas.commitText();
		expect(await savedText(canvas)).toBe("run npm now");
	});

	test("over a selected shape they take the whole text, the highlight in the color picked last", async ({
		canvas,
		page,
	}) => {
		await loadDoc(page, "npm");
		await selectShape(canvas, SHAPE_ID);
		await page.keyboard.press("Control+e");
		await expect
			.poll(() => savedText(canvas))
			.toEqual([{ text: "npm", code: true }]);

		await canvas.openObjectMenu("highlight");
		await press(page, selectors.objectMenuSet("highlight", BLUE));
		await expect
			.poll(() => savedText(canvas))
			.toEqual([{ text: "npm", code: true, highlight: BLUE }]);
		await press(page, selectors.objectMenuSet("highlight", ""));
		await expect
			.poll(() => savedText(canvas))
			.toEqual([{ text: "npm", code: true }]);

		await selectShape(canvas, OTHER_SHAPE_ID);
		await page.keyboard.press("Control+Shift+H");
		await expect
			.poll(() => savedText(canvas, OTHER_SHAPE_ID))
			.toEqual([{ text: "other", highlight: BLUE }]);
	});
});

/** The file's own screen stays mounted under the one a `canvas` object is opened on. */
test.describe("marking the text of an opened `canvas` object", () => {
	const FRAME_ID = "frame";
	const INNER_ID = "inner";
	const openedScreen = (page: Page) =>
		page.locator('[data-canvas-screen="opened"]');
	const savedInnerText = async (canvas: CanvasDriver): Promise<unknown> => {
		const { root } = await canvas.savedDoc();
		const frame = root.find(({ id }) => id === FRAME_ID) as NestedCanvasDoc;
		return (frame.doc.root[0] as { text?: unknown }).text;
	};

	test.beforeEach(async ({ canvas }) => {
		const doc = {
			version: 1,
			root: [
				{
					id: SHAPE_ID,
					type: "rect",
					x: 160,
					y: 240,
					width: 200,
					height: 100,
					text: "docs",
				},
				{
					id: FRAME_ID,
					type: "canvas",
					x: 480,
					y: 200,
					width: 300,
					height: 200,
					doc: {
						version: 1,
						root: [
							{
								id: INNER_ID,
								type: "rect",
								x: 0,
								y: 0,
								width: 200,
								height: 100,
								text: "see docs now",
							},
						],
					},
				},
			],
		} as unknown as CanvasDoc;
		await loadHarnessDoc(canvas.page, JSON.stringify(doc));
	});

	const openFrame = async (page: Page): Promise<void> => {
		const { x, y } = await centerOf(page, FRAME_ID);
		await page.mouse.dblclick(x, y);
		await expect(openedScreen(page)).toHaveCount(1);
	};

	test("Ctrl+K links the word selected in its editor, and neither Enter nor Escape in the field leaves it", async ({
		canvas,
		page,
	}) => {
		await openFrame(page);
		await editStretch(canvas, 4, 8, INNER_ID);

		await openLinkField(page);
		await expect(openedScreen(page).locator(selectors.linkField)).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await expectEditorHolds(canvas, 4, 8);

		await openLinkField(page, pressLinkButton(page));
		await page.keyboard.type("example.com/docs");
		await page.keyboard.press("Enter");
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
		await expectEditorHolds(canvas, 4, 8);
		await canvas.commitText();
		expect(await savedInnerText(canvas)).toEqual([
			{ text: "see " },
			{ text: "docs", link: LINK },
			{ text: " now" },
		]);

		await canvas.undo();
		await expect.poll(() => savedInnerText(canvas)).toBe("see docs now");
		await expect(openedScreen(page)).toHaveCount(1);
	});

	test("a field left open in it is not there back in the file", async ({
		canvas,
		page,
	}) => {
		await openFrame(page);
		await selectShape(canvas, INNER_ID);
		await openLinkField(page);
		await canvas.locate(selectors.toolbarCommand("closeCanvas")).click();
		await expect(openedScreen(page)).toHaveCount(0);
		await expect(page.locator(selectors.linkField)).toHaveCount(0);

		await selectShape(canvas, SHAPE_ID);
		await expect(
			page.locator(selectors.objectMenuCommand("editLink")),
		).toBeVisible();
		await expect(page.locator(selectors.linkField)).toHaveCount(0);
	});
});

test("the highlight's colors open over a text being edited stay away once it is emptied", async ({
	canvas,
	page,
}) => {
	await loadDoc(page, "docs");
	await editStretch(canvas, 0, 4);
	const highlightButton = page.locator(selectors.objectMenuToggle("highlight"));
	const colors = page.locator(selectors.objectMenuSet("highlight", BLUE));
	await press(page, selectors.objectMenuToggle("highlight"));
	await expect(colors).toBeVisible();

	await page.keyboard.press("Delete");
	await expect(highlightButton).toHaveCount(0);
	await page.keyboard.type("guides", { delay: 30 });
	await expect(highlightButton).toBeVisible();
	await expect(colors).toHaveCount(0);
	expect(await canvas.textEditorText()).toBe("guides");
});

test("text with no character is offered no mark, from the menu or the sidebar", async ({
	canvas,
	page,
}) => {
	await loadDoc(page, "", "");
	await selectShape(canvas, SHAPE_ID);
	await expect(
		page.locator(selectors.objectMenuCommand("toggleBold")),
	).toBeVisible();
	await expect(
		page.locator(selectors.objectMenuCommand("editLink")),
	).toHaveCount(0);
	await expect(
		page.locator(selectors.objectMenuToggle("highlight")),
	).toHaveCount(0);

	await canvas.openPropertyPanel();
	await expect(
		page.locator(selectors.propertyPanelCommand("toggleBold")),
	).toBeVisible();
	await expect(
		page.locator(selectors.propertyPanelCommand("toggleCode")),
	).toHaveCount(0);
	await expect(page.locator(selectors.linkField)).toHaveCount(0);
	await expect(
		page.locator(selectors.propertyPanelSet("highlight", YELLOW)),
	).toHaveCount(0);
});
