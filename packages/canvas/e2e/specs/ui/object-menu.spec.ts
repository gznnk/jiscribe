import { test, expect } from "../../fixtures";
import { selectors } from "../../support/selectors";

test.describe("styling through the ObjectMenu", () => {
	test("sets the background and stroke color from the CSS color input", async ({
		canvas,
	}) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);

		await canvas.setColor("bg-color", "#6366f1");
		await canvas.setColor("stroke-color", "#4f46e5");

		// Colors come from emotion CSS rather than SVG attributes, so check the computed
		// style. Polled because the commit reaches the render on a later frame.
		const expectedFill = await canvas.normalizeColor("#6366f1");
		const expectedStroke = await canvas.normalizeColor("#4f46e5");
		await expect
			.poll(() => canvas.computedColor(id, "fill"))
			.toBe(expectedFill);
		await expect
			.poll(() => canvas.computedColor(id, "stroke"))
			.toBe(expectedStroke);
	});

	test("sets transparent as well", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);

		await canvas.setColor("stroke-color", "transparent");

		// transparent resolves to rgba(0, 0, 0, 0) in the computed style
		expect(await canvas.computedColor(id, "stroke")).toBe(
			await canvas.normalizeColor("transparent"),
		);
	});

	test("makes a polyline dashed", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Polyline",
			{ x: 400, y: 400 },
			{ x: 700, y: 450 },
		);

		await canvas.setStrokeDashType("line-style", "dashed");

		// The style lands on the visual element, not the hit-test element
		await expect(await canvas.visualPolylineFor(id)).toHaveAttribute(
			"stroke-dasharray",
			/.+/,
		);
	});

	test("leaves the keyboard shortcuts working right after a slider drag", async ({
		canvas,
	}) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		const rect = canvas.objectById(id);
		const before = await rect.getAttribute("stroke-width");

		await canvas.openObjectMenu("border-style");
		await canvas.dragSliderBy("strokeWidth", 40);
		await expect.poll(() => rect.getAttribute("stroke-width")).not.toBe(before);

		// Shortcuts are skipped while a form element has the focus, so the slider
		// gives it up on the pointer release rather than holding it until something
		// else is clicked: the undo lands without a detour.
		await canvas.undo();

		await expect.poll(() => rect.getAttribute("stroke-width")).toBe(before);
	});

	test("applies a one-step slider nudge while the pointer is still held", async ({
		canvas,
	}) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		const rect = canvas.objectById(id);
		await canvas.openObjectMenu("border-style");

		const slider = canvas.page.locator(
			selectors.objectMenuSlider("strokeWidth"),
		);
		await expect(slider).toBeVisible();
		const track = await slider.evaluate((el) => {
			const input = el as HTMLInputElement;
			return {
				value: Number(input.value),
				min: Number(input.min),
				max: Number(input.max),
			};
		});
		const box = await slider.boundingBox();
		if (!box) {
			throw new Error("cannot read the position of slider strokeWidth");
		}
		// The thumb is 12px wide (ObjectMenuSliderStyled) and its center travels
		// the track inset by half of it. Pressing 1px short of the boundary between
		// the current value and the next leaves a 2px move enough to cross it, while
		// staying under the 3px drag threshold the recognizer applies elsewhere.
		const thumbWidth = 12;
		const stepPitch = (box.width - thumbWidth) / (track.max - track.min);
		const pressX =
			box.x + thumbWidth / 2 + (track.value - track.min + 0.5) * stepPitch - 1;
		const y = box.y + box.height / 2;

		await canvas.page.mouse.move(pressX, y);
		await canvas.page.mouse.down();
		try {
			await canvas.page.mouse.move(pressX + 2, y);
			const nudgedValue = await slider.evaluate(
				(el) => (el as HTMLInputElement).value,
			);
			expect(
				Number(nudgedValue),
				"a 2px move crosses one step boundary",
			).not.toBe(track.value);

			await expect
				.poll(() => rect.getAttribute("stroke-width"), {
					message: "the nudged value reaches the shape before the release",
				})
				.toBe(nudgedValue);
		} finally {
			await canvas.page.mouse.up();
		}
	});

	test("keeps the submenu open when its background is clicked", async ({
		canvas,
	}) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });

		await canvas.openObjectMenu("bg-color");
		const colorInput = canvas.page.locator(selectors.cssColorInput);
		await expect(colorInput).toBeVisible();

		// Click the blank part of the panel (background, not a button): the top-left
		// corner falls inside the padding of ColorPickerContainer.
		const panel = canvas.page.locator(
			`${selectors.objectMenu} [data-action="panel"]`,
		);
		await panel.click({ position: { x: 6, y: 6 } });

		// The submenu stays open and the shape stays selected
		await expect(colorInput).toBeVisible();
		await expect(canvas.page.locator(selectors.control).first()).toBeVisible();
	});

	test("narrows the ObjectMenu to its text items while text is being edited", async ({
		canvas,
	}) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });

		const objectMenu = canvas.page.locator(selectors.objectMenu);
		const backgroundColor = canvas.page.locator(
			selectors.objectMenuToggle("bg-color"),
		);
		const fontSize = canvas.page.locator(
			selectors.objectMenuToggle("font-size"),
		);
		await expect(objectMenu).toBeVisible();
		await expect(backgroundColor).toBeVisible();

		// The menu stays through the edit — it is how a stretch of the text being
		// edited is styled — but only its text items, since the rest acts on the
		// shape rather than on the text.
		await canvas.typeTextAt({ x: 500, y: 260 }, "Editing");
		await expect(objectMenu).toBeVisible();
		await expect(fontSize).toBeVisible();
		await expect(backgroundColor).toHaveCount(0);

		// Leaving the editor keeps the body picked, so the menu stays narrowed until
		// the pick is dropped by a second Escape.
		await canvas.cancelText();
		await expect(backgroundColor).toHaveCount(0);
		await canvas.pressEscape();
		await expect(backgroundColor).toBeVisible();
	});

	test("offers Bold on the menu itself, with the highlight and the link once there is text, whether the shape is selected or its text edited", async ({
		canvas,
	}) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });

		const textFormatToggle = canvas.page.locator(
			selectors.objectMenuToggle("text-format"),
		);
		const bold = canvas.page.locator(selectors.objectMenuCommand("toggleBold"));
		const highlight = canvas.page.locator(
			selectors.objectMenuToggle("highlight"),
		);
		const link = canvas.page.locator(selectors.objectMenuCommand("editLink"));
		// Italic, underline, strikethrough and inline code are left to the sidebar and
		// the keystrokes.
		const otherFormats = canvas.page.locator(
			["toggleItalic", "toggleUnderline", "toggleStrikethrough", "toggleCode"]
				.map(selectors.objectMenuCommand)
				.join(", "),
		);
		const expectBoldAlone = async () => {
			await expect(bold).toBeVisible();
			await expect(textFormatToggle).toHaveCount(0);
			await expect(otherFormats).toHaveCount(0);
		};

		// The empty shape has no character to highlight or to link.
		await expectBoldAlone();
		await expect(highlight).toHaveCount(0);
		await expect(link).toHaveCount(0);

		await canvas.typeTextAt({ x: 500, y: 260 }, "Editing");
		await expectBoldAlone();
		await expect(highlight).toBeVisible();
		await expect(link).toBeVisible();

		await canvas.commitText();
		await canvas.selectAt({ x: 500, y: 260 });
		await expectBoldAlone();
		await expect(highlight).toBeVisible();
		await expect(link).toBeVisible();
	});

	test("keeps the color setting after text editing", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		await canvas.setColor("bg-color", "#dbeafe");

		await canvas.deselect();
		await canvas.typeTextAt({ x: 500, y: 260 }, "Styled");
		await canvas.commitText();

		expect(await canvas.computedColor(id, "fill")).toBe(
			await canvas.normalizeColor("#dbeafe"),
		);
		await expect(canvas.page.locator("body")).toContainText("Styled");
	});

	test("follows the box a keystroke regrows while the text is being edited", async ({
		canvas,
	}) => {
		// A keystroke regrows an auto-sized text before any commit, and the pointer
		// sits on the editing surface rather than the menu, so nothing holds the
		// anchor: the menu tracks the draft box instead of waiting for the commit.
		const id = await canvas.placeShape("Text");
		const objectMenu = canvas.page.locator(selectors.objectMenu);
		await expect(objectMenu).toBeVisible();

		// Open the editor before taking the baseline, so the move measured below is
		// the growth alone and not the menu narrowing to its text items.
		const box = await canvas.objectById(id).boundingBox();
		await canvas.typeTextAt(
			canvas.toContent({
				x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
				y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
			}),
			"",
		);
		await expect(objectMenu).toBeVisible();
		const anchored = await objectMenu.boundingBox();

		// Each Enter moves the box's bottom edge down, one keystroke at a time.
		await canvas.page.keyboard.type("one\ntwo\nthree");

		// Still editing: the movement happened on the draft, not on a commit.
		await expect(canvas.page.locator(selectors.textEditor)).toBeVisible();
		await expect
			.poll(async () => (await objectMenu.boundingBox())?.y)
			.toBeGreaterThan(anchored?.y ?? 0);
	});

	test("stays put while a font size change regrows the text it is anchored to", async ({
		canvas,
	}) => {
		// A `text` re-measures its box from its own content, so a larger font grows it
		// down and to the right — and the menu is anchored to the bottom center of that
		// box. Following the growth would walk the control out from under the pointer
		// still using it, one step per change.
		const id = await canvas.placeShape("Text");
		const objectMenu = canvas.page.locator(selectors.objectMenu);
		await expect(objectMenu).toBeVisible();
		const anchored = await objectMenu.boundingBox();

		await canvas.openObjectMenu("font-size");
		await canvas.setNumberInput("fontSize", 48);
		await expect
			.poll(async () => (await canvas.textStyleOf(id))?.fontSize)
			.toBe("48px");

		expect(await objectMenu.boundingBox()).toEqual(anchored);

		// Closing the panel and taking the pointer off the menu ends the interaction,
		// and the anchor is re-taken below the box as it is now.
		await canvas.openObjectMenu("font-size");
		await canvas.page.mouse.move(0, 0);
		await expect
			.poll(async () => (await objectMenu.boundingBox())?.y)
			.toBeGreaterThan(anchored?.y ?? 0);
	});
});
