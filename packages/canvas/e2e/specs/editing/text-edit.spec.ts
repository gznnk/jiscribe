import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * Content-box top and height of an element, in viewport px. The two text boxes
 * carry the same padding, so comparing content boxes compares where the first
 * line actually starts.
 */
async function contentBoxOf(
	locator: ReturnType<CanvasDriver["page"]["locator"]>,
): Promise<{ top: number; height: number }> {
	return locator.evaluate((el) => {
		const rect = el.getBoundingClientRect();
		const style = getComputedStyle(el);
		const paddingTop = parseFloat(style.paddingTop);
		return {
			top: rect.top + parseFloat(style.borderTopWidth) + paddingTop,
			height: rect.height - paddingTop - parseFloat(style.paddingBottom),
		};
	});
}

/**
 * The div a TextOverlay draws its text in (foreignObject > wrapper > content). A
 * connector's label is drawn in the same nesting, so its foreignObject is left out.
 */
function displayTextOf(canvas: CanvasDriver) {
	return canvas.page
		.locator("foreignObject:not([data-kind=connector]) > div > div")
		.first();
}

/**
 * Top and height of the first character's glyph box, in viewport px. The glyph
 * is measured rather than the box, since a box of the wrong height shifts it.
 */
async function firstGlyphOf(
	locator: ReturnType<CanvasDriver["page"]["locator"]>,
): Promise<{ top: number; height: number }> {
	return locator.evaluate((el) => {
		const firstText = document
			.createTreeWalker(el, NodeFilter.SHOW_TEXT)
			.nextNode();
		if (!firstText) {
			throw new Error("no text is drawn");
		}
		const range = document.createRange();
		range.setStart(firstText, 0);
		range.setEnd(firstText, 1);
		const rect = range.getBoundingClientRect();
		return { top: rect.top, height: rect.height };
	});
}

/** How many resize/rotation handles are on screen; they all carry data-id="transform". */
async function transformHandleCount(canvas: CanvasDriver): Promise<number> {
	const controlIds = await canvas.visibleControlIds();
	return controlIds.filter((controlId) => controlId.startsWith("transform/"))
		.length;
}

test.describe("text editing", () => {
	test("edits on double click and commits on an outside click", async ({
		canvas,
	}) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });
		await canvas.deselect();

		await canvas.typeTextAt({ x: 500, y: 260 }, "Hello Canvas");
		await canvas.commitText();

		await expect(canvas.page.locator("body")).toContainText("Hello Canvas");
	});

	test("cancels on Escape and does not save the text", async ({ canvas }) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });
		await canvas.deselect();

		await canvas.typeTextAt({ x: 500, y: 260 }, "Discarded");
		await canvas.cancelText();

		await expect(canvas.page.locator("body")).not.toContainText("Discarded");
	});

	test("outlines the body while it is edited, and steps out one Escape at a time", async ({
		canvas,
	}) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });
		await canvas.deselect();
		await canvas.typeTextAt({ x: 500, y: 260 }, "Kept out");

		// The body is picked like a compartment, its box drawn alone: the shape's
		// outline just outside it would double it.
		await expect.poll(() => canvas.selectionOutlineKinds()).toEqual(["part"]);
		expect(await transformHandleCount(canvas)).toBe(0);

		// The first Escape leaves the editor, the body staying picked.
		await canvas.cancelText();
		expect(await canvas.selectionOutlineKinds()).toEqual(["part"]);
		expect(await transformHandleCount(canvas)).toBe(0);

		// The second drops the body, back to the shape alone.
		await canvas.pressEscape();
		await expect.poll(() => canvas.selectionOutlineKinds()).toEqual(["object"]);
		expect(await transformHandleCount(canvas)).toBeGreaterThan(0);

		// The third deselects it.
		await canvas.pressEscape();
		await expect.poll(() => canvas.hasAnyControl()).toBe(false);
	});

	test("keeps the text being typed on its shape when a click-placed shape is added", async ({
		canvas,
	}) => {
		const rectId = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		await canvas.deselect();
		await canvas.typeTextAt({ x: 500, y: 260 }, "Kept on the rect");

		// Placing selects the new shape, and the editor belongs to the selection,
		// so the draft has to be written back before the placement or it follows
		// the selection onto the shape just placed.
		await canvas.placeShape("Pin");

		await expect(canvas.page.locator(selectors.textEditor)).toHaveCount(0);
		await expect
			.poll(async () =>
				(await canvas.drawnTextRuns(rectId)).map((run) => run.text).join(""),
			)
			.toBe("Kept on the rect");
	});

	test("accepts multi-line text", async ({ canvas }) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 650, y: 360 });
		await canvas.deselect();

		await canvas.typeTextAt({ x: 525, y: 280 }, "Line One\nLine Two");
		await canvas.commitText();

		const body = canvas.page.locator("body");
		await expect(body).toContainText("Line One");
		await expect(body).toContainText("Line Two");
	});

	// Chrome lays a pasted multi-line text out as one block per line, an empty line
	// being a block holding nothing but a placeholder <br>. Both the block boundary
	// and that <br> stand at the same line end, and counting them both read one
	// blank line as two.
	test("keeps a pasted blank line to one blank line", async ({ canvas }) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 180 }, { x: 660, y: 400 });
		await canvas.deselect();
		await canvas.typeTextAt({ x: 530, y: 290 }, "");

		// A real paste: the editor takes the text off the event and inserts it as
		// plain text, which is the multi-line insert Chrome builds the blocks for.
		await canvas.textEditorSurface().evaluate((surface, pasted) => {
			const clipboardData = new DataTransfer();
			clipboardData.setData("text/plain", pasted);
			surface.dispatchEvent(
				new ClipboardEvent("paste", {
					clipboardData,
					bubbles: true,
					cancelable: true,
				}),
			);
		}, "first\n\nlast");

		await expect.poll(() => canvas.textEditorText()).toBe("first\n\nlast");
		await canvas.commitText();

		await canvas.typeTextAt({ x: 530, y: 290 }, "");
		expect(await canvas.textEditorText()).toBe("first\n\nlast");
	});

	// VS Code's webview hands a paste to the page as document.execCommand("paste"),
	// so the paste event fires from inside that call, and Chrome refuses any
	// execCommand nested in a running one. That is emulated by dispatching the
	// paste from the input event of an execCommand of the test's own, the one
	// place a page script can stand inside a running execCommand.
	test("inserts a paste dispatched from inside execCommand", async ({
		canvas,
	}) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 180 }, { x: 660, y: 400 });
		await canvas.deselect();
		await canvas.typeTextAt({ x: 530, y: 290 }, "");

		await canvas.textEditorSurface().evaluate((surface, pasted) => {
			surface.addEventListener(
				"input",
				() => {
					const clipboardData = new DataTransfer();
					clipboardData.setData("text/plain", pasted);
					surface.dispatchEvent(
						new ClipboardEvent("paste", {
							clipboardData,
							bubbles: true,
							cancelable: true,
						}),
					);
				},
				{ once: true },
			);
			surface.ownerDocument.execCommand("insertText", false, "typed ");
		}, "pasted");

		await expect.poll(() => canvas.textEditorText()).toBe("typed pasted");
	});

	// A text ending in a newline has an empty last line, which the box is sized
	// for and the editor draws. The display has to draw it too, or a centred body
	// is drawn half a line lower, and a bottom-aligned one a whole line lower, the
	// moment the edit is committed.
	test.describe("keeps a text ending in a newline where the editor drew it", () => {
		const SHAPE_CENTER = { x: 520, y: 290 };

		test("in a vertically centred rect", async ({ canvas }) => {
			await canvas.drawShape(
				"Rectangle",
				{ x: 400, y: 180 },
				{ x: 640, y: 400 },
			);
			await canvas.deselect();

			await canvas.typeTextAt(SHAPE_CENTER, "R\n");
			expect(await canvas.textEditorText()).toBe("R\n");
			const editing = await firstGlyphOf(canvas.textEditorSurface());
			await canvas.commitText();
			const drawn = await firstGlyphOf(displayTextOf(canvas));

			expect(Math.abs(drawn.top - editing.top)).toBeLessThanOrEqual(1);
		});

		test("when the last run is larger than the slot", async ({ canvas }) => {
			const id = await canvas.drawShape(
				"Rectangle",
				{ x: 400, y: 180 },
				{ x: 640, y: 400 },
			);
			await canvas.deselect();
			await canvas.typeTextAt(SHAPE_CENTER, "R");
			await canvas.page.keyboard.press("Home");
			await canvas.page.keyboard.press("Shift+ArrowRight");
			await canvas.openObjectMenu("font-size");
			await canvas.setNumberInput("fontSize", 40);
			await expect
				.poll(async () => (await canvas.drawnTextRuns(id))[0]?.fontSize)
				.toBe("40px");
			await canvas.commitText();

			// Reopened with the caret at the end of the 40px run, so Enter opens the
			// empty line in that run.
			await canvas.typeTextAt(SHAPE_CENTER, "");
			await canvas.page.keyboard.press("Enter");
			expect(await canvas.textEditorText()).toBe("R\n");
			const editing = await firstGlyphOf(canvas.textEditorSurface());
			await canvas.commitText();
			const drawn = await firstGlyphOf(displayTextOf(canvas));

			expect(Math.abs(drawn.top - editing.top)).toBeLessThanOrEqual(1);

			// Reopened, the editor draws the empty line in the same run it was typed in.
			await canvas.typeTextAt(SHAPE_CENTER, "");
			const reopened = await firstGlyphOf(canvas.textEditorSurface());
			expect(Math.abs(reopened.top - drawn.top)).toBeLessThanOrEqual(1);
			await canvas.cancelText();
		});

		/**
		 * Replaces the document with one holding `shape` alone, through the harness
		 * hook (as in text-vertical-basis.spec.ts): for fields the menus do not set
		 * directly, such as a bottom alignment or a run holding only a newline.
		 */
		async function loadHarnessDoc(
			canvas: CanvasDriver,
			shape: { id: string } & Record<string, unknown>,
		): Promise<void> {
			await canvas.page.evaluate(
				(docText) => {
					const hook = (
						window as unknown as { __setHarnessDoc?: (docText: string) => void }
					).__setHarnessDoc;
					if (!hook) {
						throw new Error(
							"__setHarnessDoc is undefined (harness hook not installed)",
						);
					}
					hook(docText);
				},
				JSON.stringify({ version: 1, root: [shape] }),
			);
			await expect(canvas.objectById(shape.id)).toHaveCount(1);
		}

		test("in a bottom-aligned rect", async ({ canvas }) => {
			await loadHarnessDoc(canvas, {
				id: "bottom",
				type: "rect",
				x: 400,
				y: 180,
				width: 240,
				height: 220,
				fill: "#cbd5e1",
				verticalAlign: "bottom",
				text: "",
			});

			await canvas.typeTextAt(SHAPE_CENTER, "R\n");
			expect(await canvas.textEditorText()).toBe("R\n");
			const editing = await firstGlyphOf(canvas.textEditorSurface());
			await canvas.commitText();
			const display = displayTextOf(canvas);
			const drawn = await firstGlyphOf(display);

			expect(Math.abs(drawn.top - editing.top)).toBeLessThanOrEqual(1);
			// Where the two lines put the glyph when the last one ends at the box's
			// bottom less its padding: the glyph sits centred in the first line box.
			const expectedTop = await display.evaluate((content, glyphHeight) => {
				const box = content.closest("foreignObject");
				if (!box) {
					throw new Error("the text is not drawn in a foreignObject");
				}
				const boxRect = box.getBoundingClientRect();
				const scale = boxRect.height / box.height.baseVal.value;
				const style = getComputedStyle(content);
				const lineHeight = parseFloat(style.lineHeight) * scale;
				const contentBottom =
					boxRect.bottom - parseFloat(style.paddingBottom) * scale;
				return contentBottom - 2 * lineHeight + (lineHeight - glyphHeight) / 2;
			}, drawn.height);
			expect(Math.abs(drawn.top - expectedTop)).toBeLessThanOrEqual(1);
		});

		// Deletes Chrome resolves by moving the padding break (see syncTrailingLineMarkers).
		test.describe("and after a delete", () => {
			/** A centred rect holding `text`, the same box the tests above draw. */
			const loadCentredRect = (
				canvas: CanvasDriver,
				text: { text: string; fontSize?: number }[],
			) =>
				loadHarnessDoc(canvas, {
					id: "runs",
					type: "rect",
					x: 400,
					y: 180,
					width: 240,
					height: 220,
					fill: "#cbd5e1",
					text,
				});

			test("empties a larger last run holding only that newline", async ({
				canvas,
			}) => {
				await loadCentredRect(canvas, [
					{ text: "R" },
					{ text: "\n", fontSize: 40 },
				]);

				await canvas.typeTextAt(SHAPE_CENTER, "");
				await canvas.page.keyboard.press("Backspace");
				await expect.poll(() => canvas.textEditorText()).toBe("R");
				const editing = await firstGlyphOf(canvas.textEditorSurface());
				await canvas.commitText();
				const drawn = await firstGlyphOf(displayTextOf(canvas));

				expect(Math.abs(drawn.top - editing.top)).toBeLessThanOrEqual(1);
			});

			test("is undone with the newline back at the run's size", async ({
				canvas,
			}) => {
				await loadCentredRect(canvas, [
					{ text: "R" },
					{ text: "\n", fontSize: 40 },
				]);

				await canvas.typeTextAt(SHAPE_CENTER, "");
				const opened = await firstGlyphOf(canvas.textEditorSurface());
				await canvas.page.keyboard.press("Backspace");
				await expect.poll(() => canvas.textEditorText()).toBe("R");
				await canvas.page.keyboard.press("Control+z");
				await expect.poll(() => canvas.textEditorText()).toBe("R\n");
				const undone = await firstGlyphOf(canvas.textEditorSurface());

				expect(Math.abs(undone.top - opened.top)).toBeLessThanOrEqual(1);
				await canvas.cancelText();
			});

			test("removes what followed a larger run's newline", async ({
				canvas,
			}) => {
				await loadCentredRect(canvas, [
					{ text: "R" },
					{ text: "\n", fontSize: 40 },
					{ text: "Z" },
				]);

				await canvas.typeTextAt(SHAPE_CENTER, "");
				await canvas.page.keyboard.press("Backspace");
				await expect.poll(() => canvas.textEditorText()).toBe("R\n");
				const editing = await firstGlyphOf(canvas.textEditorSurface());
				await canvas.commitText();
				const drawn = await firstGlyphOf(displayTextOf(canvas));

				expect(Math.abs(drawn.top - editing.top)).toBeLessThanOrEqual(1);
			});
		});
	});

	// A line box is fontSize × 1.5 tall, so an odd size makes the drawn box end on
	// a half pixel. The editing surface has to end on the same one: a box rounded
	// to whole pixels moves vertically centered text the moment editing starts.
	for (const fontSize of [15, 21]) {
		test(`opens the editor on the text at font size ${fontSize}`, async ({
			canvas,
		}) => {
			await canvas.drawShape(
				"Rectangle",
				{ x: 400, y: 200 },
				{ x: 640, y: 320 },
			);
			await canvas.deselect();
			await canvas.typeTextAt({ x: 520, y: 260 }, "Hello Canvas");
			await canvas.commitText();

			await canvas.selectAt({ x: 520, y: 260 });
			await canvas.openObjectMenu("font-size");
			await canvas.setNumberInput("fontSize", fontSize);
			await canvas.deselect();

			const display = await contentBoxOf(displayTextOf(canvas));
			await canvas.typeTextAt({ x: 520, y: 260 }, "");
			const editor = await contentBoxOf(canvas.textEditorSurface());

			expect(editor).toEqual(display);
		});
	}
});
