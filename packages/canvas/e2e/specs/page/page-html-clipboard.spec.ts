import type { ParagraphDoc } from "@jiscribe/doc";
import { readPage } from "@jiscribe/doc";
import type { Page } from "@playwright/test";

import { buildPageText, type PageParagraph } from "./buildPageText";
import {
	ImeDriver,
	pageText,
	readCommittedParagraphs,
	readCommittedTexts,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { openHarness, readHarnessReports } from "../../support/openHarness";

/** Text with its formats and kinds, out of a page and into one, by the browser's clipboard. */

type Block = PageParagraph | { type: string };
type Clipboard = { html?: string; text?: string };

const openPage = async (page: Page, ...blocks: Block[]): Promise<void> => {
	await openHarness(page, { docText: buildPageText(blocks) });
	await expect(pageText(page)).toBeFocused();
};

/** Puts what another program copies on the clipboard, its HTML as it wrote it. */
const setClipboard = (page: Page, clipboard: Clipboard) =>
	page.evaluate(({ html, text }) => {
		const write = (event: ClipboardEvent) => {
			event.stopImmediatePropagation();
			event.preventDefault();
			if (html !== undefined) {
				event.clipboardData!.setData("text/html", html);
			}
			if (text !== undefined) {
				event.clipboardData!.setData("text/plain", text);
			}
		};
		window.addEventListener("copy", write, { capture: true, once: true });
		document.execCommand("copy");
	}, clipboard);

const readClipboard = (page: Page) =>
	page.evaluate(async () => {
		const [item] = await navigator.clipboard.read();
		const read = async (type: string) =>
			item.types.includes(type) ? (await item.getType(type)).text() : null;
		return { html: await read("text/html"), text: await read("text/plain") };
	});

const paste = async (
	page: Page,
	clipboard?: Clipboard,
	key = "Control+v",
): Promise<void> => {
	if (clipboard !== undefined) {
		await setClipboard(page, clipboard);
	}
	await page.keyboard.press(key);
	await flushFrames(page);
};

const readCommittedIds = async (page: Page): Promise<string[]> =>
	readPage((await readHarnessReports(page)).commits.at(-1)!)!.children.map(
		({ id }) => id,
	);

const FORMATTED_BLOCKS: PageParagraph[] = [
	{ kind: "title", text: "Title" },
	{ kind: "heading1", text: "Head" },
	{ kind: "bullet", text: "one" },
	{ kind: "numbered", listLevel: 1, text: "two" },
	{ kind: "quote", text: "a\nb" },
	{ kind: "code", text: "if (a) {\n\n\tb  c;\n}" },
	{
		text: [
			{ text: "x  y ", fontWeight: "bold" },
			{ text: "z", highlight: "#ffff00", link: "https://example.com/" },
		],
	},
];

test.describe("page: the clipboard between pages", () => {
	test("gives back what was cut, and beside it a copy with ids of its own", async ({
		page,
	}) => {
		await openPage(page, ...FORMATTED_BLOCKS, { text: "end" });
		await selectText(page, [0, 0], [7, 0]);
		await page.keyboard.press("Control+x");
		await flushFrames(page);
		expect(await readCommittedTexts(page)).toEqual([["end"]]);
		await paste(page);
		await paste(page);
		const ids = await readCommittedIds(page);
		expect(ids.slice(0, 7)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => `p${i}`));
		expect(new Set(ids).size).toBe(15);
		const [, ...copied] = FORMATTED_BLOCKS;
		expect(await readCommittedParagraphs(page)).toEqual([
			...FORMATTED_BLOCKS,
			{ text: "Title" },
			...copied,
			{ text: "end" },
		]);
		await page.keyboard.press("Control+z");
		expect(await readCommittedParagraphs(page)).toEqual([
			...FORMATTED_BLOCKS,
			{ text: "end" },
		]);
	});

	test("takes a copy from one canvas on a web page to another", async ({
		page,
	}) => {
		await openHarness(
			page,
			{
				docText: buildPageText([
					{ kind: "bullet", text: [{ text: "one", fontWeight: "bold" }] },
					{},
				]),
			},
			"?multi",
		);
		const [from, to] = ["canvas-a", "canvas-b"].map((id) =>
			page.getByTestId(id).getByRole("textbox", { name: "Document" }),
		);
		await from.locator("p").first().click();
		await page.keyboard.press("Control+a");
		await page.keyboard.press("Control+c");
		await to.locator("p").nth(1).click();
		await paste(page);
		await expect(to.locator('[data-paragraph-kind="bullet"]')).toHaveText([
			"one",
			"one",
		]);
		await expect(to.locator('[data-run-style="fontWeight"]')).toHaveCount(2);
		await expect(from.locator('[data-paragraph-kind="bullet"]')).toHaveCount(1);
	});

	test("reads the page again where the selection reached beyond it", async ({
		page,
	}) => {
		// A browser lets no selection out of a text being edited.
		await openHarness(
			page,
			{ docText: buildPageText([...FORMATTED_BLOCKS, {}, { text: "end" }]) },
			"?viewOnly",
		);
		await page.evaluate(() => {
			const note = document.createElement("p");
			note.textContent = "of the host";
			document.body.prepend(note);
			const last = document.querySelector("[data-paragraph-kind]:last-child")!;
			getSelection()!.setBaseAndExtent(
				note.firstChild!,
				7,
				last.firstChild!,
				3,
			);
		});
		await flushFrames(page);
		await page.keyboard.press("Control+c");

		await openPage(page, {});
		await paste(page);
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "host" },
			...FORMATTED_BLOCKS,
			{},
			{ text: "end" },
		]);
	});

	test("leaves the clipboard as it was for a block of an unknown type", async ({
		page,
	}) => {
		await openPage(page, { text: "a" }, { type: "futureChart" });
		const before = { html: null, text: "before" };
		await setClipboard(page, { text: "before" });
		await page.locator("[data-unknown-type]").click();
		await page.keyboard.press("Control+c");
		expect(await readClipboard(page)).toEqual(before);
		await page.keyboard.press("Control+x");
		expect(await readClipboard(page)).toEqual(before);
		expect(await readCommittedTexts(page)).toEqual([["a"]]);
	});

	test("puts a copy where text is dropped with Ctrl held", async ({ page }) => {
		await openPage(
			page,
			{ kind: "heading1", text: "one" },
			{ kind: "bullet", text: "two" },
			{ text: "three" },
		);
		await selectText(page, [0, 0], [1, 3]);
		const pointIn = (block: number) =>
			pageText(page)
				.locator("> *")
				.nth(block)
				.evaluate((element) => {
					const range = document.createRange();
					range.selectNodeContents(element);
					const { x, right, y, height } = range.getBoundingClientRect();
					return { x, right, y: y + height / 2 };
				});
		const start = await pointIn(0);
		const target = await pointIn(2);
		await page.mouse.move(start.x + 8, start.y);
		await page.mouse.down();
		await page.mouse.move(start.x + 20, start.y + 4, { steps: 3 });
		await page.keyboard.down("Control");
		await page.mouse.move(target.right + 5, target.y, { steps: 5 });
		await page.mouse.up();
		await page.keyboard.up("Control");
		await flushFrames(page);
		expect(await readCommittedParagraphs(page)).toEqual([
			{ kind: "heading1", text: "one" },
			{ kind: "bullet", text: "two" },
			{ text: "threeone" },
			{ kind: "bullet", text: "two" },
		]);
		expect(new Set(await readCommittedIds(page)).size).toBe(4);
	});
});

test.describe("page: pasting from other programs", () => {
	test("goes in over what is selected across paragraphs", async ({ page }) => {
		await openPage(page, { text: "one" }, { kind: "quote", text: "two" });
		await selectText(page, [0, 1], [1, 2]);
		await paste(page, {
			html: "<h1>x</h1><ol><li>y <em>z</em></li></ol>",
			text: "no",
		});
		await page.keyboard.type("!");
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "ox" },
			{
				kind: "numbered",
				text: [
					{ text: "y " },
					{ text: "z!", fontStyle: "italic" },
					{ text: "o" },
				],
			},
		]);
	});

	test("reads the lists of Word, whose own rules are written over their style", async ({
		page,
	}) => {
		await openPage(page, {});
		const item = (list: string, marker: string, font: string, text: string) =>
			`<p class=MsoListParagraph style='margin-left:36.0pt;text-indent:-18.0pt;mso-list:${list}'><![if !supportLists]><span style='${font}'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>`;
		await paste(page, {
			html:
				'<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><style><!-- /* Style Definitions */ p.MsoNormal {margin:0cm; font-size:11.0pt;} p.MsoListParagraph {mso-style-priority:34; margin-left:36.0pt; font-size:11.0pt;} @page WordSection1 {size:595.0pt 842.0pt;} @list l0:level1 {mso-level-text:\\F0B7;} --></style></head><body><!--StartFragment-->' +
				`<p class=MsoNormal>Intro<o:p></o:p></p>${item("l0 level1 lfo1", "·", "font-family:Symbol", "dot")}${item("l1 level2 lfo2", "a.", "mso-fareast-font-family:Calibri", "sub")}` +
				"<!--EndFragment--></body></html>",
			text: "no",
		});
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "Intro" },
			{ kind: "bullet", text: "dot" },
			{ kind: "numbered", listLevel: 1, text: "sub" },
		]);
	});

	test("reads formats off a style sheet, but none off one that would take long", async ({
		page,
	}) => {
		await openPage(page, {});
		const html = (rule: string) =>
			`<style>.a { font-weight: 700 } ${rule}</style><p class="a">x</p>${"<p><i>y</i></p>".repeat(1000)}`;
		const italic = [{ text: "y", fontStyle: "italic" }];
		await paste(page, { html: html("p { top: 0 }".repeat(300)) });
		expect((await readCommittedParagraphs(page)).slice(0, 2)).toEqual([
			{ text: [{ text: "x", fontWeight: "bold" }] },
			{ text: italic },
		]);
		await page.keyboard.press("Control+z");
		await paste(page, { html: html("* { font-weight: 700 }".repeat(400)) });
		const committed = await readCommittedParagraphs(page);
		expect(committed).toHaveLength(1001);
		expect(committed.slice(0, 2)).toEqual([{ text: "x" }, { text: italic }]);
	});

	test("reads a form whose fields have the names of its properties", async ({
		page,
	}) => {
		await openPage(page, {});
		await paste(page, {
			html: '<form name="styleSheets"><input name="style"><input id="childNodes"><p>a</p></form><p>b</p>',
		});
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "a" },
			{ text: "b" },
		]);
	});

	test("reads the clipboard's text alone where no format is asked for", async ({
		page,
	}) => {
		await openPage(page, {});
		await paste(
			page,
			{ html: "<h1><b>one</b></h1>", text: "plain\ntext" },
			"Control+Shift+v",
		);
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "plain" },
			{ text: "text" },
		]);
	});

	test("puts one line of code into a sentence, and several beside it", async ({
		page,
	}) => {
		const code = (...lines: string[]) => ({
			html: `<div style="font-family: Consolas, monospace; white-space: pre;">${lines.map((line) => (line === "" ? "<br>" : `<div><span style="color: #9cdcfe;">${line}</span></div>`)).join("")}</div>`,
			text: lines.join("\n"),
		});
		await openPage(page, {
			text: [{ text: "one " }, { text: " two", fontWeight: "bold" }],
		});
		await selectText(page, [0, 4]);
		await paste(page, code("readText"));
		const sentence = [
			{ text: "one readText" },
			{ text: " two", fontWeight: "bold" },
		];
		expect(await readCommittedParagraphs(page)).toEqual([{ text: sentence }]);
		const several = code("a", "", "  b");
		await paste(page, { ...several, html: `<p>so:</p>${several.html}` });
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "one readTextso:" },
			{ kind: "code", text: "a\n\n  b" },
			{ text: [{ text: " two", fontWeight: "bold" }] },
		]);
		await page.keyboard.press("Control+z");
		expect(await readCommittedParagraphs(page)).toEqual([{ text: sentence }]);
	});

	test("keeps the lines and spaces of the text in code", async ({ page }) => {
		await openPage(page, { kind: "code", text: "ab" });
		await selectText(page, [0, 1]);
		await paste(page, { html: "<p>x</p><p>y</p>", text: "\n  x\n\ny" });
		expect(await readCommittedTexts(page)).toEqual([["a\n  x\n\nyb"]]);
		await paste(page, { html: "<p>x</p><p>y</p>" });
		expect((await readCommittedTexts(page)).at(-1)).toEqual([
			"a\n  x\n\nyx\nyb",
		]);
	});

	test("takes what is beside a picture, as Office copies it", async ({
		page,
	}) => {
		await openPage(page, { text: "a" });
		await page.evaluate(async () => {
			const canvas = document.createElement("canvas");
			const picture = await new Promise<Blob>((resolve) => {
				canvas.toBlob((blob) => resolve(blob!));
			});
			await navigator.clipboard.write([
				new ClipboardItem({
					"image/png": picture,
					"text/html": new Blob(["<b>x</b>"], { type: "text/html" }),
				}),
			]);
		});
		await paste(page);
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: [{ text: "x", fontWeight: "bold" }, { text: "a" }] },
		]);
	});

	test("waits with its formats for the end of a word being composed", async ({
		page,
	}) => {
		await openPage(page, { text: "a" });
		const ime = await ImeDriver.create(page);
		await ime.compose("に");
		// By the event: pressed, the key would end the composition first.
		await pageText(page).evaluate((surface) => {
			const clipboardData = new DataTransfer();
			clipboardData.setData("text/html", "<p>x</p><h1>y</h1>");
			clipboardData.setData("text/plain", "no");
			surface.dispatchEvent(
				new ClipboardEvent("paste", {
					clipboardData,
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(await readShownTexts(page)).toEqual(["にa"]);
		await ime.confirm("日");
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "日x" },
			{ kind: "heading1", text: "ya" },
		]);
	});

	test("takes in what is dropped from elsewhere, where it is dropped", async ({
		page,
	}) => {
		await openPage(page, { text: "one" }, { kind: "code", text: "c" });
		const drop = (block: number) =>
			pageText(page).evaluate((surface, index) => {
				const element = surface.children[index];
				const range = document.createRange();
				range.selectNodeContents(element);
				const { right, y, height } = range.getBoundingClientRect();
				const dataTransfer = new DataTransfer();
				dataTransfer.setData("text/html", "<p>x</p><h2>y</h2>");
				dataTransfer.setData("text/plain", "x\n\ny");
				element.dispatchEvent(
					new DragEvent("drop", {
						dataTransfer,
						bubbles: true,
						cancelable: true,
						clientX: right + 2,
						clientY: y + height / 2,
					}),
				);
			}, block);
		await drop(1);
		await drop(0);
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "onex" },
			{ kind: "heading2", text: "y" },
			{ kind: "code", text: "cx\n\ny" },
		]);
	});
});

test.describe("page: pasting from a hostile program", () => {
	const HOSTILE_HTML = [
		'<style>@import url("https://evil.test/import.css"); p { background: url("https://evil.test/rule.png") }</style>',
		'<link rel="stylesheet" href="https://evil.test/link.css">',
		'<p>1<img src="https://evil.test/a.png" onerror="window.hasRun=1" onload="window.hasRun=1"><img src=x onerror="window.hasRun=1"></p>',
		'<svg onload="window.hasRun=1"><image href="https://evil.test/b.png"/><script>window.hasRun=1</script></svg>',
		"<script>window.hasRun=1</script>",
		'<iframe src="https://evil.test/frame" srcdoc="<script>parent.hasRun=1</script>"></iframe><video src="https://evil.test/v" poster="https://evil.test/p"></video>',
		'<p><a href="javascript:window.hasRun=1">2</a><a href=" data:text/html,x">2</a></p>',
		'<p style="background-image:url(https://evil.test/c.png)">3</p>',
		'<p data-jiscribe-kind="body" data-jiscribe-id="__proto__"><mark data-jiscribe-style="highlight" data-jiscribe-value="url(https://evil.test/d.png)">4</mark></p>',
		'<p data-jiscribe-kind="body"><span data-jiscribe-style="fontWeight" data-jiscribe-value="bold;background:url(https://evil.test/e.png)">5</span></p>',
		'<ul><li data-jiscribe-kind="bullet" onclick="window.hasRun=1">6</li></ul>',
	].join("");
	const TEXTS = ["1", "22", "3", "4", "5", "6"];

	/** Has the page hear of a paste of HTML that no browser has cleaned. */
	const pasteAsWritten = async (page: Page, html: string) => {
		await pageText(page).evaluate((surface, pastedHtml) => {
			const clipboardData = new DataTransfer();
			clipboardData.setData("text/html", pastedHtml);
			surface.dispatchEvent(
				new ClipboardEvent("paste", {
					clipboardData,
					bubbles: true,
					cancelable: true,
				}),
			);
		}, html);
		await flushFrames(page);
	};

	for (const { name, html } of [
		{ name: "as it is", html: HOSTILE_HTML },
		{
			name: "as a slice of ProseMirror's",
			html: `<p data-pm-slice='1 1 ["paragraph",{"id":"constructor","kind":"poem","listLevel":12}]'></p>${HOSTILE_HTML}`,
		},
		{
			// Read once more for its lists (markWordLists).
			name: "as Word's",
			html: `${HOSTILE_HTML}<p style="mso-list:l0 level99 lfo1">&nbsp;</p>`,
		},
		{
			name: "wrapped in a document",
			html: `<p data-pm-slice='1 1 ["doc",{"pageId":"x","background":"url(https://evil.test/f.png)"}]'></p>${HOSTILE_HTML}`,
		},
	]) {
		test(`runs nothing, requests nothing and keeps nothing of it, ${name}`, async ({
			page,
		}) => {
			const requests: string[] = [];
			await page.route("https://evil.test/**", (route) => {
				requests.push(route.request().url());
				return route.abort();
			});
			page.on("request", (request) => {
				if (/evil|\/x$/.test(request.url())) {
					requests.push(request.url());
				}
			});
			await openPage(page, {});
			await pasteAsWritten(page, html);
			await page.waitForTimeout(300);
			expect(
				await page.evaluate(
					() => (window as unknown as { hasRun?: number }).hasRun,
				),
			).toBeUndefined();
			expect(requests).toEqual([]);

			expect((await readCommittedTexts(page)).at(-1)).toEqual(TEXTS);
			const file = (await readHarnessReports(page)).commits.at(-1)!;
			expect(JSON.stringify(file)).not.toMatch(
				/evil|javascript|data:|hasRun|proto|poem|constructor/,
			);
			const attributeNames = await pageText(page).evaluate((surface) =>
				[...surface.querySelectorAll("*")].flatMap((element) =>
					element.getAttributeNames(),
				),
			);
			expect(
				attributeNames.filter((name) => /^on|src|href/.test(name)),
			).toEqual([]);

			// Taken by the parser, and the same page.
			await openHarness(page, { docText: JSON.stringify(file) });
			expect(await readShownTexts(page)).toEqual(TEXTS);
			expect(
				(readPage(file)!.children as ParagraphDoc[]).map(({ kind }) => kind),
			).toEqual([
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				"bullet",
			]);
		});
	}
});
