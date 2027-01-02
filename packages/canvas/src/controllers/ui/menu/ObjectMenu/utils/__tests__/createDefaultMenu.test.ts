import type { ObjectFeatures } from "@jiscribe/doc";
import { describe, it, expect } from "vitest";

import { createDefaultMenu } from "../createDefaultMenu";

const features = (extra: Partial<ObjectFeatures>): ObjectFeatures => ({
	type: "rect",
	geometry: "rect",
	...extra,
});

describe("createDefaultMenu", () => {
	it("rect-like (all flags + radius) -> style(radius:true) / text", () => {
		const sections = createDefaultMenu(
			features({
				transform: true,
				stroke: true,
				fill: true,
				text: "body",
				radius: true,
			}),
		);
		expect(sections).toEqual([
			{
				id: "style",
				items: [
					{ type: "backgroundColor" },
					{ type: "borderColor" },
					{ type: "borderStyle", radius: true },
				],
			},
			{
				id: "text",
				items: [
					{ type: "font" },
					{ type: "textFormat" },
					{ type: "textAlignment" },
				],
			},
		]);
	});

	it("polyline-like (stroke + arrow, no fill) -> arrowHead / line", () => {
		const sections = createDefaultMenu(
			features({ geometry: "poly", stroke: true, arrow: true }),
		);
		expect(sections).toEqual([
			{ id: "arrowHead", items: [{ type: "arrowHead" }] },
			{
				id: "line",
				items: [{ type: "lineColor" }, { type: "lineStyle" }],
			},
		]);
	});

	it("group-like (transform only) -> no sections", () => {
		const sections = createDefaultMenu(
			features({ geometry: "none", transform: true }),
		);
		expect(sections).toEqual([]);
	});

	it("text-like (point geometry) -> text only, with the vertical row dropped", () => {
		const sections = createDefaultMenu(
			features({
				type: "text",
				geometry: "point",
				transform: true,
				text: "body",
			}),
		);
		expect(sections).toEqual([
			{
				id: "text",
				items: [
					{ type: "font" },
					{ type: "textFormat" },
					{ type: "textAlignment", vertical: false },
				],
			},
		]);
	});

	it("slots on a point geometry -> the vertical row kept, a slot's row being possibly taller than its text", () => {
		const sections = createDefaultMenu(
			features({ type: "grid", geometry: "point", text: "slots" }),
		);
		expect(sections).toEqual([
			{
				id: "text",
				items: [
					{ type: "font" },
					{ type: "textFormat" },
					{ type: "textAlignment" },
				],
			},
		]);
	});

	it("source-like -> the text section without the format item", () => {
		const sections = createDefaultMenu(
			features({ type: "markdown", transform: true, text: "source" }),
		);
		expect(sections).toEqual([
			{
				id: "text",
				// The family, size and color stay offered.
				items: [{ type: "font" }, { type: "textAlignment" }],
			},
		]);
	});

	it("label-like -> the caption's background under label-style, and no vertical row", () => {
		const sections = createDefaultMenu(
			features({
				type: "server",
				transform: true,
				stroke: true,
				fill: true,
				text: "label",
			}),
		);
		expect(sections.map((section) => section.id)).toEqual([
			"style",
			"label-style",
			"text",
		]);
		expect(sections[1].items).toEqual([{ type: "labelBackgroundColor" }]);
		expect(sections[2].items).toEqual([
			{ type: "font" },
			{ type: "textFormat" },
			{ type: "textAlignment", vertical: false },
		]);
	});

	it("innerLabel -> no caption background, and no vertical row", () => {
		const sections = createDefaultMenu(
			features({
				type: "awsGroup",
				geometry: "rect",
				transform: true,
				stroke: true,
				fill: true,
				text: "innerLabel",
			}),
		);
		expect(sections.map((section) => section.id)).toEqual(["style", "text"]);
		expect(sections[1].items).toEqual([
			{ type: "font" },
			{ type: "textFormat" },
			{ type: "textAlignment", vertical: false },
		]);
	});

	it("pathLabel -> the text section with the horizontal alignment alone, the label taking no verticalAlign", () => {
		const sections = createDefaultMenu(
			features({
				type: "connector",
				geometry: "route",
				stroke: true,
				arrow: true,
				text: "pathLabel",
			}),
		);
		expect(sections.map((section) => section.id)).toEqual([
			"arrowHead",
			"line",
			"text",
		]);
		expect(sections[2].items).toEqual([
			{ type: "font" },
			{ type: "textFormat" },
			{ type: "textAlignment", vertical: false },
		]);
	});

	it("no flags -> empty", () => {
		expect(createDefaultMenu(features({}))).toEqual([]);
	});
});
