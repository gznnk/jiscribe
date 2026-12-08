import { describe, expect, it } from "vitest";

import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import {
	docOps,
	emptyDoc,
	expectValid,
	readObject,
	twoConnectedRects,
} from "./support/docFixtures";
import {
	captionedDefinition,
	creatableCardDefinition,
	sourceBodyDefinition,
} from "./support/pluginFixtures";

describe("setStyle", () => {
	it("colours a shape and reports nothing ignored", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		const result = docOps.setStyle(doc, ["rect-1"], {
			fill: "#e3f2fd",
			fontColor: "#0d47a1",
		});

		expect(result).toEqual({ styledIds: ["rect-1"], ignored: [] });
		expect(readObject(doc, "rect-1")).toMatchObject({
			fill: "#e3f2fd",
			fontColor: "#0d47a1",
		});
		expectValid(doc);
	});

	it("wins over the ranges a property was set on part of the text", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		const rect = readObject(doc, "rect-1");
		rect.text = [
			{ text: "yes" },
			{ text: " (2FA)", fontColor: "#d32f2f", fontWeight: "bold" },
		];

		docOps.setStyle(doc, ["rect-1"], { fontColor: "#0d47a1" });

		// Only the styled property is dropped from the run; the rest of it stays.
		expect(readObject(doc, "rect-1")).toMatchObject({
			fontColor: "#0d47a1",
			text: [{ text: "yes" }, { text: " (2FA)", fontWeight: "bold" }],
		});
		expectValid(doc);
	});

	it("styles the line of a connector and reports the rest as ignored", () => {
		const doc = twoConnectedRects();

		const result = docOps.setStyle(doc, ["connector-1"], {
			stroke: "#c62828",
			strokeDashType: "dashed",
			fill: "#ffffff",
		});

		expect(readObject(doc, "connector-1")).toMatchObject({
			stroke: "#c62828",
			strokeDashType: "dashed",
		});
		// A connector's fill belongs to its label, and this one has none yet.
		expect(result.ignored).toEqual([
			{ id: "connector-1", properties: ["fill"] },
		]);
		expectValid(doc);
	});

	it("sets a connector's arrowScale with its arrowheads", () => {
		const doc = twoConnectedRects();

		const result = docOps.setStyle(doc, ["connector-1"], {
			endArrow: "HollowTriangle",
			arrowScale: 1.5,
		});

		expect(readObject(doc, "connector-1")).toMatchObject({
			endArrow: "HollowTriangle",
			arrowScale: 1.5,
		});
		expect(result.ignored).toEqual([]);
		expectValid(doc);
	});

	it("sends a connector's fill and typography to its label once it has one", () => {
		const doc = twoConnectedRects();
		docOps.setText(doc, "connector-1", "yes");

		const result = docOps.setStyle(doc, ["connector-1"], {
			fill: "#ffffff",
			fontSize: 12,
		});

		expect(readObject(doc, "connector-1").label).toMatchObject({
			text: "yes",
			fill: "#ffffff",
			fontSize: 12,
		});
		expect(result.ignored).toEqual([]);
		expectValid(doc);
	});

	it("sends the caption's typography and alignment to a connector's label, dropping what its runs override", () => {
		const doc = twoConnectedRects();
		readObject(doc, "connector-1").label = {
			text: [
				{ text: "on " },
				{ text: "failure", fontColor: "#ff0000", fontWeight: "bold" },
			],
		};

		const result = docOps.setStyle(doc, ["connector-1"], {
			fontColor: "#0000ff",
			fontFamily: "Noto Sans JP",
			fontStyle: "italic",
			textDecoration: "underline",
			textAlign: "left",
			verticalAlign: "top",
		});

		expect(readObject(doc, "connector-1").label).toEqual({
			text: [{ text: "on " }, { text: "failure", fontWeight: "bold" }],
			fontColor: "#0000ff",
			fontFamily: "Noto Sans JP",
			fontStyle: "italic",
			textDecoration: "underline",
			textAlign: "left",
		});
		expect(result.ignored).toEqual([
			{ id: "connector-1", properties: ["verticalAlign"] },
		]);
		expectValid(doc);
	});

	it("sets a fill opacity on a type that has a fill to soften", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		const result = docOps.setStyle(doc, ["rect-1"], { fillOpacity: 0.4 });

		expect(result).toEqual({ styledIds: ["rect-1"], ignored: [] });
		expect(readObject(doc, "rect-1")).toMatchObject({ fillOpacity: 0.4 });
		expectValid(doc);
	});

	it("reports a fill opacity as ignored on a type that has no fill", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polyline", {
			x: 0,
			y: 0,
			points: [
				{ x: 0, y: 0 },
				{ x: 10, y: 10 },
			],
		});

		const result = docOps.setStyle(doc, ["polyline-1"], {
			fillOpacity: 0.4,
			strokeOpacity: 0.6,
		});

		expect(readObject(doc, "polyline-1")).toMatchObject({ strokeOpacity: 0.6 });
		expect(result.ignored).toEqual([
			{ id: "polyline-1", properties: ["fillOpacity"] },
		]);
		expectValid(doc);
	});

	it("leaves every object untouched when any id is missing", () => {
		const doc = twoConnectedRects();

		expect(() =>
			docOps.setStyle(doc, ["rect-1", "missing"], { fill: "#000000" }),
		).toThrow(DocOperationError);
		expect(readObject(doc, "rect-1").fill).not.toBe("#000000");
	});
});

describe("setStyle: values the document could not hold", () => {
	// The constraints themselves live in the doc validators; what is checked here is
	// that they run before anything is written, so a refused call leaves no trace.
	it.each([
		["a colour that breaks out of its declaration", { fill: "red; } body {" }],
		["a colour naming a url", { stroke: "url(http://evil.example/x)" }],
		["a font family that breaks out", { fontFamily: "a; } body {" }],
		["a font size below the schema minimum", { fontSize: 0 }],
		["a font size that is not a number", { fontSize: Number.NaN }],
		["a negative stroke width", { strokeWidth: -5 }],
		["a dash type the document has no name for", { strokeDashType: "double" }],
		["a stroke width of infinity", { strokeWidth: Number.POSITIVE_INFINITY }],
		["a font size of infinity", { fontSize: Number.POSITIVE_INFINITY }],
		["a fill opacity below the range", { fillOpacity: -0.1 }],
		["a fill opacity above the range", { fillOpacity: 1.5 }],
		["a fill opacity written as text", { fillOpacity: "0.5" }],
		["a stroke opacity that is not a number", { strokeOpacity: Number.NaN }],
		["an arrow scale below the range", { arrowScale: 0.19 }],
		["an arrow scale above the range", { arrowScale: 4.5 }],
	])("refuses %s", (_label, style) => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		const before = structuredClone(doc.root);

		expect(() => docOps.setStyle(doc, ["rect-1"], style as never)).toThrow(
			DocOperationError,
		);
		expect(doc.root).toEqual(before);
		expectValid(doc);
	});

	it("names every property it refuses, not just the first", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		expect(() =>
			docOps.setStyle(doc, ["rect-1"], {
				fill: "red; }",
				fontSize: 0,
			} as never),
		).toThrow(/fill.*fontSize|fontSize.*fill/s);
	});

	it("refuses on addObject too, which styles what the factory built", () => {
		const doc = emptyDoc();

		expect(() =>
			docOps.addObject(doc, "rect", {
				x: 0,
				y: 0,
				fill: "url(http://evil.example/x)",
			} as never),
		).toThrow(DocOperationError);
		expect(doc.root).toEqual([]);
	});

	it("still writes a property the type has no place for as ignored, not refused", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "ellipse", { x: 0, y: 0 });

		// rx is valid in itself; an ellipse simply has no corner to round
		const result = docOps.setStyle(doc, ["ellipse-1"], { rx: 4 });

		expect(result.ignored).toEqual([{ id: "ellipse-1", properties: ["rx"] }]);
	});
});

describe("setStyle on a source-text type", () => {
	const sourceOps = createDocOps({
		plugins: [
			{ id: "source-plugin", objects: { "source-card": sourceBodyDefinition } },
		],
	});

	it("writes the ground typography and reports the emphasis as ignored", () => {
		const doc = emptyDoc();
		sourceOps.addObject(doc, "source-card", { x: 0, y: 0, text: "# title" });

		const result = sourceOps.setStyle(doc, ["source-card-1"], {
			textAlign: "left",
			verticalAlign: "top",
			fontColor: "#0d47a1",
			fontSize: 14,
			fontFamily: "Noto Sans JP",
			fontWeight: "bold",
			fontStyle: "italic",
			textDecoration: "underline",
		});

		expect(result).toEqual({
			styledIds: ["source-card-1"],
			ignored: [
				{
					id: "source-card-1",
					properties: ["fontWeight", "fontStyle", "textDecoration"],
				},
			],
		});
		const card = readObject(doc, "source-card-1");
		expect(card).toMatchObject({
			textAlign: "left",
			verticalAlign: "top",
			fontColor: "#0d47a1",
			fontSize: 14,
			fontFamily: "Noto Sans JP",
		});
		expect(card).not.toHaveProperty("fontWeight");
		expect(card).not.toHaveProperty("fontStyle");
		expect(card).not.toHaveProperty("textDecoration");
	});
});

describe("setStyle on a label-text type", () => {
	const captionOps = createDocOps({
		plugins: [
			{ id: "caption-plugin", objects: { captioned: captionedDefinition } },
		],
	});

	it("writes the caption's background and reports the vertical placement as ignored", () => {
		const doc = emptyDoc();
		captionOps.addObject(doc, "captioned", { x: 0, y: 0, text: "Lambda" });

		const result = captionOps.setStyle(doc, ["captioned-1"], {
			labelFill: "#ffffff",
			fontWeight: "bold",
			verticalAlign: "top",
		});

		expect(result).toEqual({
			styledIds: ["captioned-1"],
			ignored: [{ id: "captioned-1", properties: ["verticalAlign"] }],
		});
		const captioned = readObject(doc, "captioned-1");
		expect(captioned).toMatchObject({
			labelFill: "#ffffff",
			fontWeight: "bold",
		});
		expect(captioned).not.toHaveProperty("verticalAlign");
	});

	it("refuses a background the document could not hold, writing nothing", () => {
		const doc = emptyDoc();
		captionOps.addObject(doc, "captioned", { x: 0, y: 0, text: "Lambda" });

		expect(() =>
			captionOps.setStyle(doc, ["captioned-1"], {
				labelFill: "url(javascript:alert(1))",
			}),
		).toThrow("labelFill: must be a safe CSS color value");
		expect(readObject(doc, "captioned-1")).not.toHaveProperty("labelFill");
	});

	it("reports the caption's background as ignored on every other type, a connector included", () => {
		const doc = twoConnectedRects();

		const result = captionOps.setStyle(doc, ["rect-1", "connector-1"], {
			labelFill: "#ffffff",
		});

		expect(result.ignored).toEqual([
			{ id: "rect-1", properties: ["labelFill"] },
			{ id: "connector-1", properties: ["labelFill"] },
		]);
		expect(readObject(doc, "rect-1")).not.toHaveProperty("labelFill");
		expect(readObject(doc, "connector-1")).not.toHaveProperty("labelFill");
	});
});

describe("setStyle on an innerLabel-text type", () => {
	const innerLabelOps = createDocOps({
		plugins: [
			{
				id: "caption-plugin",
				objects: {
					captioned: {
						...captionedDefinition,
						features: { ...captionedDefinition.features, text: "innerLabel" },
					},
				},
			},
		],
	});

	it("writes the caption's typography and reports its background and vertical placement as ignored", () => {
		const doc = emptyDoc();
		innerLabelOps.addObject(doc, "captioned", { x: 0, y: 0, text: "VPC" });

		const result = innerLabelOps.setStyle(doc, ["captioned-1"], {
			labelFill: "#ffffff",
			fontWeight: "bold",
			verticalAlign: "top",
		});

		expect(result).toEqual({
			styledIds: ["captioned-1"],
			ignored: [
				{ id: "captioned-1", properties: ["verticalAlign", "labelFill"] },
			],
		});
		const captioned = readObject(doc, "captioned-1");
		expect(captioned).toMatchObject({ fontWeight: "bold" });
		expect(captioned).not.toHaveProperty("labelFill");
		expect(captioned).not.toHaveProperty("verticalAlign");
	});
});

describe("setStyle on a slots type", () => {
	const slotsOps = createDocOps({
		plugins: [
			{
				id: "slots-plugin",
				objects: {
					"slot-card": creatableCardDefinition,
				},
			},
		],
	});

	it("writes every slot under text, and nothing at the root", () => {
		const doc = emptyDoc();
		slotsOps.addObject(doc, "slot-card", { x: 0, y: 0 });

		const result = slotsOps.setStyle(doc, ["slot-card-1"], {
			fontSize: 22,
			fontWeight: "bold",
		});

		expect(result).toEqual({ styledIds: ["slot-card-1"], ignored: [] });
		const card = readObject(doc, "slot-card-1");
		expect(card.text).toEqual({
			title: { text: "Title", fontSize: 22, fontWeight: "bold" },
			body: { text: "Body", fontSize: 22, fontWeight: "bold" },
		});
		expect(card).not.toHaveProperty("fontSize");
		expect(card).not.toHaveProperty("fontWeight");
	});
});
