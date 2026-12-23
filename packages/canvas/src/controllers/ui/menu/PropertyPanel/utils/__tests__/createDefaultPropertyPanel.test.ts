import type { ObjectFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { hasSelectedLabelText } from "../../../utils/hasSelectedLabelText";
import { createDefaultPropertyPanel } from "../createDefaultPropertyPanel";

const features = (extra: Partial<ObjectFeatures>): ObjectFeatures => ({
	type: "rect",
	geometry: "rect",
	...extra,
});

/** Section ids in display order, which is what the panel's layout is judged by. */
const sectionIds = (sections: { id: string }[]): string[] =>
	sections.map((section) => section.id);

/** Item kinds of one section, or undefined when the section was not derived. */
const itemsOf = (
	sections: { id: string; items: { type: string }[] }[],
	id: string,
): string[] | undefined =>
	sections.find((section) => section.id === id)?.items.map((item) => item.type);

describe("createDefaultPropertyPanel", () => {
	it("derives layout / fill / border / text for a rect-like type", () => {
		const sections = createDefaultPropertyPanel(
			features({
				transform: true,
				stroke: true,
				fill: true,
				text: "body",
				radius: true,
			}),
		);

		expect(sectionIds(sections)).toEqual(["layout", "fill", "stroke", "text"]);
		expect(itemsOf(sections, "layout")).toEqual([
			"position",
			"size",
			"rotation",
			"lockAspectRatio",
		]);
		expect(itemsOf(sections, "fill")).toEqual(["fill", "fillOpacity"]);
		expect(itemsOf(sections, "stroke")).toEqual([
			"strokeColor",
			"strokeWidth",
			"strokeDashType",
			"strokeOpacity",
			"radius",
		]);
		expect(itemsOf(sections, "text")).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textFormat",
			"textAlign",
			"verticalAlign",
		]);
	});

	it("leaves the corner radius out of a filled type that has none", () => {
		const sections = createDefaultPropertyPanel(
			features({
				geometry: "ellipse",
				transform: true,
				stroke: true,
				fill: true,
			}),
		);

		expect(itemsOf(sections, "stroke")).toEqual([
			"strokeColor",
			"strokeWidth",
			"strokeDashType",
			"strokeOpacity",
		]);
	});

	it("calls the stroke of a faceless type a line, and offers no fill", () => {
		const sections = createDefaultPropertyPanel(
			features({ geometry: "poly", stroke: true, arrow: true }),
		);

		expect(sectionIds(sections)).toEqual(["line", "arrow"]);
		expect(itemsOf(sections, "line")).toEqual([
			"strokeColor",
			"strokeWidth",
			"strokeDashType",
			"strokeOpacity",
		]);
		expect(itemsOf(sections, "arrow")).toEqual(["arrowHeads"]);
	});

	it("gives a transform-only type the layout section alone", () => {
		const sections = createDefaultPropertyPanel(
			features({ geometry: "none", transform: true }),
		);

		expect(sectionIds(sections)).toEqual(["layout"]);
	});

	it("offers a point only position and rotation, since its box is its content", () => {
		const sections = createDefaultPropertyPanel(
			features({ geometry: "point", transform: true, text: "body" }),
		);

		expect(sectionIds(sections)).toEqual(["layout", "text"]);
		expect(itemsOf(sections, "layout")).toEqual(["position", "rotation"]);
	});

	it("offers no vertical alignment for a point holding one body, which has no slack to move through", () => {
		const sections = createDefaultPropertyPanel(
			features({ geometry: "point", transform: true, text: "body" }),
		);

		expect(itemsOf(sections, "text")).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textFormat",
			"textAlign",
		]);
	});

	it("offers the vertical alignment for a point holding slots, whose rows may be taller than their text", () => {
		const sections = createDefaultPropertyPanel(
			features({ geometry: "point", text: "slots" }),
		);

		expect(itemsOf(sections, "text")).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textFormat",
			"textAlign",
			"verticalAlign",
		]);
	});

	it("offers no format row for a source-language body, whose syntax carries the emphasis", () => {
		const sections = createDefaultPropertyPanel(
			features({ type: "markdown", transform: true, text: "source" }),
		);

		expect(itemsOf(sections, "text")).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textAlign",
			"verticalAlign",
		]);
	});

	it("offers a caption's background under label-style, offered while there is caption text, and no vertical alignment", () => {
		const sections = createDefaultPropertyPanel(
			features({
				type: "server",
				transform: true,
				stroke: true,
				fill: true,
				text: "label",
			}),
		);

		expect(sectionIds(sections)).toEqual([
			"layout",
			"fill",
			"stroke",
			"label-style",
			"text",
		]);
		expect(itemsOf(sections, "label-style")).toEqual(["labelBackgroundColor"]);
		expect(itemsOf(sections, "text")).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textFormat",
			"textAlign",
		]);
		expect(
			sections.find((section) => section.id === "label-style")?.isShown,
		).toBe(hasSelectedLabelText);
	});

	it("offers an innerLabel caption no background and no vertical alignment", () => {
		const sections = createDefaultPropertyPanel(
			features({
				type: "awsGroup",
				geometry: "rect",
				transform: true,
				stroke: true,
				fill: true,
				text: "innerLabel",
			}),
		);

		expect(sectionIds(sections)).toEqual(["layout", "fill", "stroke", "text"]);
		expect(itemsOf(sections, "text")).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textFormat",
			"textAlign",
		]);
	});

	it("offers a path label the alignment row, as a caption", () => {
		const sections = createDefaultPropertyPanel(
			features({
				type: "connector",
				geometry: "route",
				stroke: true,
				arrow: true,
				text: "pathLabel",
			}),
		);

		expect(sectionIds(sections)).toEqual(["line", "arrow", "text"]);
		expect(itemsOf(sections, "text")).toEqual([
			"fontFamily",
			"fontSize",
			"fontColor",
			"textFormat",
			"textAlign",
		]);
	});

	it("derives the position and size rows from a frame type that declares no other feature", () => {
		const sections = createDefaultPropertyPanel(features({}));

		expect(sectionIds(sections)).toEqual(["layout"]);
		expect(itemsOf(sections, "layout")).toEqual(["position", "size"]);
	});

	it("derives nothing from a type with no frame that declares no feature at all", () => {
		expect(createDefaultPropertyPanel(features({ geometry: "none" }))).toEqual(
			[],
		);
	});

	it.each(["poly", "route"] as const)(
		'derives no layout section from a geometry "%s" type declaring no transform',
		(geometry) => {
			expect(
				itemsOf(createDefaultPropertyPanel(features({ geometry })), "layout"),
			).toBeUndefined();
		},
	);

	it("keeps the layout rows of a type with no frame that declares a transform, as the group does", () => {
		expect(
			itemsOf(
				createDefaultPropertyPanel(
					features({ geometry: "none", transform: true }),
				),
				"layout",
			),
		).toEqual(["position", "size", "rotation", "lockAspectRatio"]);
	});

	it("adds the aspect lock row, without the rotation, for a type declaring only aspectLock", () => {
		expect(
			itemsOf(
				createDefaultPropertyPanel(
					features({ transform: { aspectLock: true } }),
				),
				"layout",
			),
		).toEqual(["position", "size", "lockAspectRatio"]);
	});

	it("adds the rotation row, without the aspect lock, for a type declaring only turnAndFlip", () => {
		expect(
			itemsOf(
				createDefaultPropertyPanel(
					features({ transform: { turnAndFlip: true } }),
				),
				"layout",
			),
		).toEqual(["position", "size", "rotation"]);
	});

	it("leaves the size and aspect lock rows out of a point type, whatever it declares", () => {
		expect(
			itemsOf(
				createDefaultPropertyPanel(
					features({ geometry: "point", transform: { aspectLock: true } }),
				),
				"layout",
			),
		).toEqual(["position"]);
	});

	it("labels the core sections with their English wording", () => {
		const sections = createDefaultPropertyPanel(
			features({ transform: true, stroke: true, fill: true, text: "body" }),
		);

		expect(sections.map((section) => section.label)).toEqual([
			"Layout",
			"Fill",
			"Border",
			"Text",
		]);
	});
});
