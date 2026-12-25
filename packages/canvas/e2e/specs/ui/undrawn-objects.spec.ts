import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * What the canvas does with an object whose drawing throws: a mark stands in its
 * place and a notice says so, for as long as it cannot be drawn, and every way of
 * getting at the object — a press, a move, text editing, Delete — still leaves the
 * canvas up. The spec plugin's `fuse` has a layout that throws once it is 300 wide.
 */

// With a text: an object that holds none has nothing for the layout to place.
const FUSE = {
	id: "fuse-1",
	type: "fuse",
	x: 150,
	y: 150,
	height: 100,
	text: "fuse",
};
const OTHER = { id: "other", type: "rect", x: 150, y: 400 };

const loadFuse = async (canvas: CanvasDriver, width: number) => {
	await canvas.page.evaluate(
		(docText) => {
			(
				window as unknown as { __setHarnessDoc: (docText: string) => void }
			).__setHarnessDoc(docText);
		},
		JSON.stringify({
			version: 1,
			root: [
				{ ...FUSE, width },
				{ ...OTHER, width: 160, height: 80 },
			],
		}),
	);
	await expect(canvas.objectById(OTHER.id)).toHaveCount(1);
};

const undrawnNotice = selectors.notice({
	source: "engine",
	id: "undrawnObjects",
});

const BLOWN_WIDTH = 320;
const BLOWN_CENTER = { x: 310, y: 200 };

// `foregroundMuted` of the dark theme, which the harness draws in.
const MUTED_COLOR = "rgb(139, 139, 139)";

test("marks and names an object that stops drawing, until it draws again", async ({
	canvas,
}) => {
	const { page } = canvas;
	const mark = page.locator(selectors.undrawnObjectMark(FUSE.id));
	const notice = page.locator(undrawnNotice);
	await loadFuse(canvas, 200);
	await canvas.selectAt({ x: 250, y: 200 });
	expect(await canvas.isControlVisible(`${FUSE.id}/selection:fuse:grip`)).toBe(
		true,
	);

	await canvas.dragTransformHandle("rightCenter", { x: 500, y: 200 });

	await expect(mark).toBeVisible();
	await expect(canvas.objectById(OTHER.id)).toBeVisible();
	await expect(notice.locator(selectors.noticeMessage)).toHaveText(
		"Shapes that could not be drawn: 1. Their data is kept.",
	);
	await notice.locator(selectors.noticeDetailsToggle).click();
	await expect(notice.locator(selectors.noticeDetails)).toHaveText(
		`fuse ${FUSE.id}: a fuse 300 wide or more has no layout`,
	);

	await canvas.undo();

	await expect(mark).toHaveCount(0);
	await expect(notice).toHaveCount(0);
	await expect(canvas.objectById(FUSE.id)).toBeVisible();
});

test("takes a press on the mark as one on the object, to move or delete it", async ({
	canvas,
}) => {
	const { page } = canvas;
	const mark = page.locator(selectors.undrawnObjectMark(FUSE.id));
	await loadFuse(canvas, BLOWN_WIDTH);
	await expect(mark).toBeVisible();

	await canvas.selectAt(BLOWN_CENTER);
	expect(await canvas.selectedObjectIds()).toEqual([FUSE.id]);

	await canvas.drag(BLOWN_CENTER, {
		x: BLOWN_CENTER.x + 60,
		y: BLOWN_CENTER.y + 40,
	});
	await expect
		.poll(async () => (await canvas.savedDoc()).root[0])
		.toMatchObject({ id: FUSE.id, x: 210, y: 190, width: BLOWN_WIDTH });
	await expect(mark).toBeVisible();
	await expect(page.locator(undrawnNotice)).toBeVisible();

	await canvas.deleteSelection();
	await expect(mark).toHaveCount(0);
	await expect(page.locator(undrawnNotice)).toHaveCount(0);
	await expect(canvas.objectById(OTHER.id)).toBeVisible();
});

test("keeps the canvas up when text editing is asked for on the mark", async ({
	canvas,
}) => {
	const { page } = canvas;
	const mark = page.locator(selectors.undrawnObjectMark(FUSE.id));
	await loadFuse(canvas, BLOWN_WIDTH);
	await expect(mark).toBeVisible();

	// The only press here is the double click, which selects the object as well: any
	// other so soon before or after it would be counted along with it.
	const { x, y } = canvas.toScreen(BLOWN_CENTER);
	for (const askToEdit of [
		() => page.mouse.dblclick(x, y),
		() => page.keyboard.press("Enter"),
	]) {
		await askToEdit();
		// The controls go while a text is edited, which is all there is to see of it:
		// the editor has no place to open at.
		await expect.poll(() => canvas.hasAnyControl()).toBe(false);
		await expect(page.locator(selectors.textEditor)).toHaveCount(0);
		await expect(mark).toBeVisible();
		await expect(canvas.objectById(OTHER.id)).toBeVisible();

		await canvas.pressEscape();
		await expect.poll(() => canvas.hasAnyControl()).toBe(true);
	}

	await canvas.deleteSelection();
	await expect(mark).toHaveCount(0);
	await expect(canvas.objectById(OTHER.id)).toBeVisible();
});

test("draws the mark in an exported image too, muted and not filled", async ({
	canvas,
}) => {
	await loadFuse(canvas, BLOWN_WIDTH);
	const svgText = await canvas.exportedSvgText();

	const drawn = await canvas.page.evaluate((text) => {
		const svg = new DOMParser().parseFromString(text, "image/svg+xml");
		const mark = svg.querySelector("[data-undrawn-object]");
		const frameRect = mark?.querySelector("rect");
		const glyphPaths = Array.from(mark?.querySelectorAll("path") ?? []);
		return {
			frameWidth: frameRect?.getAttribute("width"),
			frameFill: frameRect?.style.fill,
			frameStroke: frameRect?.style.stroke,
			glyphStrokes: glyphPaths.map((path) => path.style.stroke),
		};
	}, svgText);
	expect(drawn).toEqual({
		frameWidth: String(BLOWN_WIDTH),
		frameFill: "none",
		frameStroke: MUTED_COLOR,
		glyphStrokes: [MUTED_COLOR, MUTED_COLOR],
	});
});
