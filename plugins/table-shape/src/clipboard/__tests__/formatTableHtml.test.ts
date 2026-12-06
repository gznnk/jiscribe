import { describe, expect, it } from "vitest";

import type { TableCell } from "../../schema/TableDoc";
import { formatTableHtml } from "../formatTableHtml";

/** The markup of one row of cells, the table's fill left unset. */
const formatRow = (cells: TableCell[], tableFill?: string): string =>
	formatTableHtml([cells], tableFill);

const wrap = (rows: string): string =>
	`<meta charset="utf-8"><table>${rows}</table>`;

describe("formatTableHtml", () => {
	it("writes one row a tr and one cell a td", () => {
		expect(
			formatTableHtml(
				[
					[{ text: "a" }, { text: "b" }],
					[{ text: "c" }, { text: "" }],
				],
				undefined,
			),
		).toBe(wrap("<tr><td>a</td><td>b</td></tr><tr><td>c</td><td></td></tr>"));
	});

	it("escapes the text", () => {
		expect(formatRow([{ text: `<b>&"it's"</b>` }])).toBe(
			wrap("<tr><td>&lt;b&gt;&amp;&quot;it&#39;s&quot;&lt;/b&gt;</td></tr>"),
		);
	});

	it("keeps a line break inside the cell for Excel", () => {
		expect(formatRow([{ text: "two\nlines" }])).toBe(
			wrap(
				'<tr><td>two<br style="mso-data-placement:same-cell">lines</td></tr>',
			),
		);
	});

	it("writes each field of the cell's formatting as its CSS property", () => {
		expect(
			formatRow([
				{
					text: "x",
					fill: "#ff0000",
					fontWeight: "bold",
					fontStyle: "italic",
					textDecoration: "line-through underline",
					fontColor: "rgb(0, 0, 255)",
					textAlign: "right",
				},
			]),
		).toBe(
			wrap(
				'<tr><td style="background-color:#ff0000;font-weight:bold;font-style:italic;text-decoration:underline line-through;color:rgb(0, 0, 255);text-align:right">x</td></tr>',
			),
		);
	});

	it.each([
		["auto", "auto"],
		["transparent", "transparent"],
	])("writes no %s color", (_label, color) => {
		expect(formatRow([{ text: "x", fill: color, fontColor: color }])).toBe(
			wrap("<tr><td>x</td></tr>"),
		);
	});

	it("writes no decoration of none", () => {
		expect(formatRow([{ text: "x", textDecoration: "none" }])).toBe(
			wrap("<tr><td>x</td></tr>"),
		);
	});

	it("paints the table's fill under a cell with none of its own or a transparent one", () => {
		expect(
			formatRow(
				[
					{ text: "a" },
					{ text: "b", fill: "transparent" },
					{ text: "c", fill: "#00ff00" },
				],
				"#ffff00",
			),
		).toBe(
			wrap(
				'<tr><td style="background-color:#ffff00">a</td><td style="background-color:#ffff00">b</td><td style="background-color:#00ff00">c</td></tr>',
			),
		);
	});

	it("writes no fill for a table following the theme", () => {
		expect(formatRow([{ text: "a" }], "auto")).toBe(
			wrap("<tr><td>a</td></tr>"),
		);
	});

	it("wraps each styled run in a span, leaving plain runs bare", () => {
		expect(
			formatRow([
				{
					text: [
						{ text: "bo", fontWeight: "bold", fontColor: "#123456" },
						{ text: "<ld>" },
						{ text: "i\nt", fontStyle: "italic", fontColor: "auto" },
					],
				},
			]),
		).toBe(
			wrap(
				'<tr><td><span style="font-weight:bold;color:#123456">bo</span>&lt;ld&gt;<span style="font-style:italic">i<br style="mso-data-placement:same-cell">t</span></td></tr>',
			),
		);
	});

	it("escapes a value written into the style attribute", () => {
		expect(formatRow([{ text: "x", fontColor: '"red"' }])).toBe(
			wrap('<tr><td style="color:&quot;red&quot;">x</td></tr>'),
		);
	});
});
