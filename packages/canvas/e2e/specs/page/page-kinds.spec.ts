import type { Page } from "@playwright/test";

import { buildPageText, type PageParagraph } from "./buildPageText";
import { expect, test } from "../../fixtures";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { openHarness } from "../../support/openHarness";

/**
 * How a page document is drawn: what each kind of paragraph looks like, what stands
 * before it, and what is shown of a block no page knows.
 *
 * The numbers here are the look itself, written out so that a change of it shows up;
 * the rules they come from are PARAGRAPH_LOOKS, calcParagraphSpaceBefore and
 * calcParagraphMarkers in @jiscribe/doc.
 */

/** What is drawn of each block, top to bottom. */
const readBlocks = (page: Page) =>
	page
		.locator("[data-paragraph-kind], [data-unknown-type]")
		.evaluateAll((elements) =>
			elements.map((element) => {
				const { fontSize, fontWeight, marginTop } = getComputedStyle(element);
				const textRange = document.createRange();
				textRange.selectNodeContents(element);
				return {
					tag: element.tagName.toLowerCase(),
					// What stands before the text, null where nothing does.
					marker:
						getComputedStyle(element, "::before").content === "none"
							? null
							: JSON.parse(getComputedStyle(element, "::before").content),
					fontSize,
					fontWeight,
					marginTop,
					/** From the edge of the column to the first character. */
					textLeft: Math.round(
						textRange.getClientRects()[0].left -
							element.parentElement!.getBoundingClientRect().left,
					),
				};
			}),
		);

test.describe("page: the kinds of paragraphs", () => {
	test("draws each kind in its element, size, weight and place", async ({
		page,
	}) => {
		const kinds: PageParagraph["kind"][] = [
			"title",
			"heading1",
			"heading2",
			"heading3",
			"body",
			"bullet",
			"numbered",
			"quote",
			"code",
			undefined,
		];
		await openHarness(page, {
			docText: buildPageText(kinds.map((kind) => ({ kind, text: "text" }))),
		});

		const regular = { fontWeight: "400", marker: null, textLeft: 0 };
		const bold = { fontWeight: "700", marker: null, textLeft: 0 };
		await expect
			.poll(() => readBlocks(page))
			.toEqual([
				{ ...bold, tag: "h1", fontSize: "28px", marginTop: "8px" },
				{ ...bold, tag: "h2", fontSize: "22px", marginTop: "30px" },
				{ ...bold, tag: "h3", fontSize: "18px", marginTop: "22px" },
				{ ...bold, tag: "h4", fontSize: "16px", marginTop: "16px" },
				// Closer to the heading over it than to a paragraph.
				{ ...regular, tag: "p", fontSize: "16px", marginTop: "8px" },
				{
					...regular,
					tag: "p",
					fontSize: "16px",
					marginTop: "10px",
					marker: "•",
					textLeft: 26,
				},
				{
					...regular,
					tag: "p",
					fontSize: "16px",
					marginTop: "4px",
					marker: "1.",
					textLeft: 26,
				},
				{
					...regular,
					tag: "p",
					fontSize: "16px",
					marginTop: "10px",
					textLeft: 20,
				},
				{
					...regular,
					tag: "pre",
					fontSize: "14px",
					marginTop: "16px",
					textLeft: 12,
				},
				// As far from the code as the code is from the quote.
				{ ...regular, tag: "p", fontSize: "16px", marginTop: "16px" },
			]);
	});

	test("sets each level of a list further in, under a mark of its own", async ({
		page,
	}) => {
		const items = (kind: PageParagraph["kind"], ...levels: number[]) =>
			levels.map((listLevel) => ({ kind, listLevel, text: "item" }));
		await openHarness(page, {
			docText: buildPageText([
				...items("bullet", 0, 1, 2, 3),
				...items("numbered", 0, 1, 2, 1, 0),
			]),
		});

		await expect
			.poll(async () =>
				(await readBlocks(page)).map(({ marker, textLeft }) => [
					marker,
					textLeft,
				]),
			)
			.toEqual([
				["•", 26],
				["◦", 52],
				["▪", 78],
				["•", 104],
				["1.", 26],
				["a.", 52],
				["i.", 78],
				["b.", 52],
				["2.", 26],
			]);
	});

	test("numbers the headings for as long as the file asks for it", async ({
		page,
	}) => {
		const blocks: PageParagraph[] = [
			{ kind: "title", text: "Title" },
			{ kind: "heading1", text: "One" },
			{ kind: "heading2", text: "One in one" },
			{ kind: "heading3", text: "One in one in one" },
			{ kind: "heading1", text: "Two" },
			{ kind: "heading2", text: "One in two" },
		];
		const readMarkers = async () =>
			(await readBlocks(page)).map(({ marker }) => marker);
		await openHarness(page, {
			docText: buildPageText(blocks, { headingNumbers: true }),
		});
		await expect
			.poll(readMarkers)
			.toEqual([null, "1.", "1.1", "1.1.1", "2.", "2.1"]);
		await expect(
			page.getByRole("heading", { name: "1.1 One in one", exact: true }),
		).toBeVisible();

		await loadHarnessDoc(page, buildPageText(blocks));
		await expect.poll(readMarkers).toEqual(blocks.map(() => null));
	});

	test("shows a block it does not know as a box naming its type", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "before" }, { type: "futureChart" }]),
		});
		const box = page.locator('[data-unknown-type="futureChart"]');
		await expect(box).toBeVisible();
		// The harness page sets no font of its own, so the name is in the paragraph's
		// because the page gives it that.
		expect(
			await box.evaluate((element) => {
				const { content, fontFamily } = getComputedStyle(element, "::before");
				const paragraph = document.querySelector("[data-paragraph-kind]")!;
				return {
					content,
					isInParagraphFont:
						fontFamily === getComputedStyle(paragraph).fontFamily,
					borderStyle: getComputedStyle(element).borderTopStyle,
				};
			}),
		).toEqual({
			content: '"futureChart"',
			isInParagraphFont: true,
			borderStyle: "dashed",
		});
	});
});

test.describe("page: the colors", () => {
	const readColors = (page: Page) =>
		page.locator('[data-canvas-screen="page"]').evaluate((frame) => ({
			paper: getComputedStyle(frame).backgroundColor,
			text: getComputedStyle(frame.querySelector("[data-paragraph-kind]")!)
				.color,
		}));

	for (const { theme, search, colors } of [
		{
			theme: "dark",
			search: "",
			colors: { paper: "rgb(30, 30, 30)", text: "rgb(255, 255, 255)" },
		},
		{
			theme: "light",
			search: "?lightTheme",
			colors: { paper: "rgb(255, 255, 255)", text: "rgb(0, 0, 0)" },
		},
	]) {
		test(`takes the paper and the text from the ${theme} theme`, async ({
			page,
		}) => {
			await openHarness(
				page,
				{ docText: buildPageText([{ text: "text" }]) },
				search,
			);
			// A host's own, for the theme's to be told from what the page would inherit.
			await page.evaluate(() => {
				document.body.style.color = "rgb(255, 0, 0)";
			});
			expect(await readColors(page)).toEqual(colors);
		});
	}

	test("paints the paper in the background the file names", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "text" }], { background: "#204060" }),
		});
		expect(await readColors(page)).toEqual({
			paper: "rgb(32, 64, 96)",
			text: "rgb(255, 255, 255)",
		});
	});
});
