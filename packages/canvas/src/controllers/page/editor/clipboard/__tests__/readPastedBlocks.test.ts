// @vitest-environment jsdom

import type { Node } from "prosemirror-model";
import { describe, expect, it } from "vitest";

import { readBlockKind } from "../../readBlockKind";
import { preparePastedHtml } from "../preparePastedHtml";
import { readPastedBlocks } from "../readPastedBlocks";

/** The HTML other programs put on the clipboard, in the shape they write it. */

const read = (html: string): Node[] => {
	const { body } = document.implementation.createHTMLDocument();
	body.innerHTML = preparePastedHtml(html);
	return readPastedBlocks(body);
};

const MARK_SIGNS: Record<string, string> = {
	fontWeight: "b",
	fontStyle: "i",
	textDecoration: "s",
	code: "c",
	link: "a",
};

/** Each block as `kind level: text`, a formatted stretch as `[bi text]`. */
const describeBlocks = (html: string): string[] =>
	read(html).map((block) => {
		const { listLevel = 0 } = block.attrs;
		const text = block.children
			.map((inline) => {
				const signs = inline.marks
					.map(({ type }) => MARK_SIGNS[type.name])
					.join("");
				return signs === "" ? inline.text! : `[${signs} ${inline.text!}]`;
			})
			.join("");
		return `${readBlockKind(block)}${Number(listLevel) === 0 ? "" : ` ${listLevel}`}: ${text}`;
	});

describe("readPastedBlocks: plain tags", () => {
	it("reads headings, quotes and code, and text outside of any block", () => {
		expect(
			describeBlocks(
				"one<h1>1</h1><h2>2</h2><h3>3</h3><h4>4</h4><h5>5</h5><h6>6</h6>" +
					"<blockquote>q<p>r</p><h2>s</h2></blockquote>" +
					"<pre><code>  a\n\n\tb\n</code></pre>two",
			),
		).toEqual([
			"body: one",
			"heading1: 1",
			"heading2: 2",
			"heading3: 3",
			"heading3: 4",
			"heading3: 5",
			"heading3: 6",
			"quote: q",
			"quote: r",
			"heading2: s",
			"code:   a\n\n\tb",
			"body: two",
		]);
	});

	it("reads the level of a list item off the lists around it", () => {
		expect(
			describeBlocks(
				"<ul>\n<li>a\n<ol>\n<li>b</li>\n<ul><li>c</li></ul></ol>\n</li>\n<li>d</li></ul>" +
					"<ol><li><p>e</p></li></ol><blockquote><ul><li>f</li></ul></blockquote><li>g",
			),
		).toEqual([
			"bullet: a",
			"numbered 1: b",
			"bullet 2: c",
			"bullet: d",
			"numbered: e",
			"bullet: f",
			"bullet -1: g",
		]);
	});

	it("keeps the paragraphs of one list item lines of it", () => {
		expect(
			describeBlocks(
				"<ul><li><p>a</p><p>b</p><pre>c</pre></li><li><div>d</div></li></ul>",
			),
		).toEqual(["bullet: a\nb", "code: c", "bullet: d"]);
	});

	it("reads the formats, off tags and off CSS, and no others", () => {
		expect(
			describeBlocks(
				"<p><b>1</b><strong>2</strong><i>3</i><em>4</em><s>5</s><del>6</del><strike>7</strike><code>8</code>" +
					'<a href="https://example.com/">9</a><u>10</u><mark>11</mark><font color="red" size="7">12</font></p>',
			),
		).toEqual(["body: [b 12][i 34][s 567][c 8][a 9]101112"]);
		expect(
			describeBlocks(
				'<p><span style="font-weight:700">1</span><span style="font-weight:500">2</span><span style="font-style:oblique 10deg">3</span>' +
					'<span style="text-decoration:line-through solid red">4</span><b><i>5<span style="font-weight:400;font-style:normal">6</span></i></b><b style="font-weight:normal">7</b></p>',
			),
		).toEqual(["body: [b 1]2[i 3][s 4][bi 5]67"]);
	});

	it("reads a keyboard's keys, a program's output and typewriting as code", () => {
		expect(
			describeBlocks("<p><kbd>1</kbd>-<samp>2</samp>-<tt>3</tt></p>"),
		).toEqual(["body: [c 1]-[c 2]-[c 3]"]);
	});

	it("keeps the formats around an element that says to inherit them", () => {
		expect(
			describeBlocks(
				'<p><b><i>1<span style="font-weight:inherit;font-style:inherit">2</span></i></b></p>',
			),
		).toEqual(["body: [bi 12]"]);
	});

	it.each([
		["", "a b c d"],
		["white-space:normal", "a b c d"],
		["white-space:nowrap", "a b c d"],
		["white-space:pre", "a  b \n c\nd "],
		["white-space:break-spaces", "a  b \n c\nd "],
		["white-space:pre-line", "a b\nc\nd"],
		["white-space-collapse:preserve", "a  b \n c\nd "],
		["white-space-collapse:preserve-breaks", "a b\nc\nd"],
		["white-space-collapse:collapse", "a b c d"],
	])("draws white space as %j says", (css, expected) => {
		expect(
			describeBlocks(`<p style="${css}">a  b \n c\n<i></i>d </p>`),
		).toEqual([`body: ${expected}`]);
	});

	it("draws white space as around an element that says to inherit it", () => {
		expect(
			describeBlocks(
				'<p style="white-space:pre"><span style="white-space:inherit">a  b</span></p><p style="white-space-collapse:preserve"><span style="white-space-collapse:inherit">a  b</span></p>',
			),
		).toEqual(["body: a  b", "body: a  b"]);
	});

	it("starts one line of code, not two, behind a line break an element ends with", () => {
		expect(
			describeBlocks("<pre><div>a\n</div><div>b</div><div>c</div>d</pre>"),
		).toEqual(["code: a\nb\nc\nd"]);
	});

	it("leaves hidden text out of paragraphs and code alike", () => {
		const hidden =
			'<span hidden>1</span><span style="display:none">2</span><script>3</script>';
		expect(
			describeBlocks(
				`<p>a${hidden}</p><pre>b${hidden}</pre><pre hidden>c</pre>`,
			),
		).toEqual(["body: a", "code: b"]);
	});

	it("writes no bold on a heading, which is so by itself", () => {
		expect(
			describeBlocks('<h1 style="font-weight:600">a<i>b</i></h1><p>c</p>'),
		).toEqual(["heading1: a[i b]", "body: c"]);
	});

	it("makes a paragraph of each cell of a table", () => {
		expect(
			describeBlocks(
				"<table>\n<caption>t</caption><tr>\n<th>a</th>\n<td>b<br>c</td></tr>\n<tr><td></td><td><p>d</p></td></tr></table>",
			),
		).toEqual(["body: t", "body: a", "body: b\nc", "body: d"]);
	});

	it("reads no script, no picture and nothing that is hidden", () => {
		expect(
			describeBlocks(
				"<title>1</title><style>p{color:red}</style><script>2</script><svg><text>3</text></svg>" +
					'<p>a<img src="x" alt="4"><span style="display:none">5</span></p><noscript>6</noscript><textarea>7</textarea>',
			),
		).toEqual(["body: a"]);
	});

	it("drops paragraphs with nothing but white space, and white space around text", () => {
		expect(
			describeBlocks(
				"\n<p>&nbsp;</p>\n <p> \n a  \n<b> b </b> c </p>\n<p></p><p><br></p><ul><li> </li></ul>",
			),
		).toEqual(["body: a [b b ]c"]);
	});

	it("reads a line break in a paragraph as one, and between two as none", () => {
		expect(
			describeBlocks(
				"<p>a <br> b<br><br>c<br></p><br><p>d</p>e<br>f<br><div>g</div>",
			),
		).toEqual(["body: a\nb\n\nc", "body: d", "body: e\nf", "body: g"]);
	});

	it("keeps white space where the CSS does", () => {
		expect(
			describeBlocks(
				'<p style="white-space:pre-wrap">  a   b\nc<span style="white-space:normal">   d  </span></p>',
			),
		).toEqual(["body:   a   b\nc d"]);
	});
});

describe("readPastedBlocks: what programs write", () => {
	// Google Docs: everything in a `<b>`, the formats on spans, a nested list beside the item above it.
	it("Google Docs", () => {
		const span = (text: string, css = "font-weight:400;font-style:normal") =>
			`<span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;${css};text-decoration:none;vertical-align:baseline;white-space:pre;white-space:pre-wrap;">${text}</span>`;
		const item = (level: number, text: string) =>
			`<li dir="ltr" style="list-style-type:disc;font-size:11pt;font-weight:400;" aria-level="${level}"><p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;" role="presentation">${span(text)}</p></li>`;
		expect(
			describeBlocks(
				`<meta charset='utf-8'><meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-0a1b"><h2 dir="ltr" style="line-height:1.38;">${span("Plan")}</h2>` +
					`<p dir="ltr" style="line-height:1.38;">${span("one ")}${span("two", "font-weight:700;font-style:italic")}${span("  three")}</p><br />` +
					`<ul style="margin-top:0;margin-bottom:0;">${item(1, "a")}<ul style="margin-top:0;">${item(2, "b")}</ul>${item(1, "c")}</ul></b><br class="Apple-interchange-newline">`,
			),
		).toEqual([
			"heading2: Plan",
			"body: one [bi two]  three",
			"bullet: a",
			"bullet 1: b",
			"bullet: c",
		]);
	});

	// Word: list items as paragraphs, the marker in a span, conditional comments around it.
	it("Word", () => {
		const item = (list: string, marker: string, font: string, text: string) =>
			`<p class=MsoListParagraphCxSpMiddle style='text-indent:-18.0pt;mso-list:${list}'><![if !supportLists]><span lang=EN-US style='${font}'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]><span lang=EN-US>${text}<o:p></o:p></span></p>`;
		const symbol =
			"font-family:Symbol;mso-fareast-font-family:Symbol;mso-bidi-font-family:Symbol";
		const calibri = "mso-fareast-font-family:Calibri";
		expect(
			describeBlocks(
				`<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><title>x</title></head><body lang=EN-US><!--StartFragment--><h1 style='mso-list:l3 level1 lfo2'><span style='mso-list:Ignore'>1.</span>Head</h1>${item(
					"l0 level1 lfo1",
					"·",
					symbol,
					"dot",
				)}${item(
					"l0 level2 lfo1",
					"o",
					'font-family:"Courier New";mso-fareast-font-family:"Courier New"',
					"ring",
				)}${item("l1 level1 lfo2", "1.", calibri, "first\r\n  line")}${item(
					"l1 level3 lfo2",
					"iv)",
					calibri,
					"roman",
				)}${item(
					"l2 level1 lfo3",
					"1",
					"font-family:Wingdings",
					"drawn",
				)}<p class=MsoNormal><b>bold</b><o:p></o:p></p><p class=MsoNormal><o:p>&nbsp;</o:p></p><!--EndFragment--></body></html>`,
			),
		).toEqual([
			"heading1: Head",
			"bullet: dot",
			"bullet 1: ring",
			"numbered: first line",
			"numbered 2: roman",
			"bullet: drawn",
			"body: [b bold]",
		]);
	});

	// Chromium: a stretch of a web page with the computed style of what it was in.
	it("a browser", () => {
		const css =
			"color: rgb(31, 35, 40); font-family: -apple-system, sans-serif; font-size: 16px; font-style: normal; font-weight: 400; white-space: normal; background-color: rgb(255, 255, 255); text-decoration-thickness: initial; display: inline !important; float: none;";
		expect(
			describeBlocks(
				`<meta charset='utf-8'><span style="${css}">Read the<span> </span></span><a href="https://example.com/a" style="box-sizing: border-box; font-weight: 600;">manual</a><span style="${css}"><span> </span>first</span>`,
			),
		).toEqual(["body: Read the [ba manual] first"]);
	});

	// WebKit: spaces at the ends of elements as no-break ones in a span of their own.
	it("Safari", () => {
		expect(
			describeBlocks(
				'<b>one</b><span class="Apple-converted-space">&nbsp;</span>two<span class="Apple-converted-space">&nbsp; </span>a&nbsp;b<br class="Apple-interchange-newline">',
			),
		).toEqual(["body: [b one] two  a\u00a0b"]);
	});

	// VSCode: a div of divs, an empty line as a bare `<br>`, spaces as `&#160;` on Windows.
	it("VSCode", () => {
		const open =
			"<meta charset='utf-8'><div style=\"color: #cccccc;background-color: #1f1f1f;font-family: Consolas, 'Courier New', monospace;font-weight: normal;font-size: 14px;line-height: 19px;white-space: pre;\">";
		expect(
			describeBlocks(
				`${open}<div><span style="color: #c586c0;">if</span><span style="color: #cccccc;"> (a) {</span></div><br><div><span style="color: #cccccc;">&#160;&#160;b;</span></div><div>}</div></div>`,
			),
		).toEqual(["code: if (a) {\n\n  b;\n}"]);
		expect(
			describeBlocks(
				`${open}<div><span style="color: #9cdcfe;">readText</span></div></div>`,
			),
		).toEqual(["code: readText"]);
	});

	// JetBrains editors: a pre with `<br>` between the lines.
	it("a JetBrains editor", () => {
		expect(
			describeBlocks(
				'<html><head><meta http-equiv="content-type" content="text/html; charset=UTF-8"></head><body><pre style="background-color:#2b2b2b;color:#a9b7c6;font-family:\'JetBrains Mono\',monospace;font-size:9.8pt;"><span style="color:#cc7832;">if </span>a:<br>    b<br><br>c<br></pre></body></html>',
			),
		).toEqual(["code: if a:\n    b\n\nc"]);
	});

	it("reads a div in a monospaced font with more than lines in it as what is in it", () => {
		expect(
			describeBlocks(
				'<div style="font-family:monospace"><h1>a</h1><p>b</p></div>',
			),
		).toEqual(["heading1: a", "body: b"]);
	});
});

describe("readPastedBlocks: what a page wrote", () => {
	it("reads the page on screen, as a browser copies it, by its own attributes", () => {
		const css = "font-weight: bold; white-space: pre-wrap; font-size: 22px;";
		const blocks = read(
			`<div style="font-family: monospace"><h2 data-paragraph-kind="heading1" data-marker="1." style="${css}">a  b</h2>` +
				`<p data-paragraph-kind="numbered" data-list-level="2" data-marker="i." data-selected="" style="${css}"> <span data-run-style="highlight" data-run-value="#ffff00" style="background-color: yellow; ${css}">c<br></span><br class="ProseMirror-trailingBreak"></p>` +
				'<p data-paragraph-kind="body"><br class="ProseMirror-trailingBreak"></p>' +
				'<pre data-paragraph-kind="code">x\n</pre><div data-unknown-type="chart"></div></div>',
		);
		expect(blocks.map((block) => block.toJSON())).toEqual([
			{
				type: "paragraph",
				attrs: { id: null, kind: "heading1", listLevel: -1, meta: null },
				content: [{ type: "text", text: "a  b" }],
			},
			{
				type: "paragraph",
				attrs: { id: null, kind: "numbered", listLevel: "2", meta: null },
				content: [
					{ type: "text", text: " " },
					{
						type: "text",
						text: "c\n",
						marks: [{ type: "highlight", attrs: { value: "#ffff00" } }],
					},
				],
			},
			{
				type: "paragraph",
				attrs: { id: null, kind: "body", listLevel: -1, meta: null },
			},
			{
				type: "codeBlock",
				attrs: { id: null, meta: null },
				content: [{ type: "text", text: "x\n" }],
			},
		]);
	});

	it("reads a kind it does not know by the tag", () => {
		expect(describeBlocks('<h2 data-jiscribe-kind="poem"> a </h2>')).toEqual([
			"heading2: a",
		]);
	});
});
