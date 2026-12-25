import { describe, it, expect } from "vitest";

import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { createFrameDocValidator } from "../createFrameDocValidator";

/**
 * Tests the generator itself rather than any one shape: per-shape suites
 * (validateRectDoc, ...) pin down one features combination each, so the
 * feature gating — "a disabled group is not validated at all" — is only
 * observable here.
 */
const features = (extra: Partial<ObjectFeatures> = {}): ObjectFeatures => ({
	type: "rect",
	geometry: "rect",
	...extra,
});

const paths = (diagnostics: SemanticDiagnostic[]): string[] =>
	diagnostics.map((diagnostic) => diagnostic.path);

describe("createFrameDocValidator geometry", () => {
	it("requires x/y/width/height for rect geometry", () => {
		const validate = createFrameDocValidator(features());
		expect(paths(validate({}, "root"))).toEqual([
			"root.x",
			"root.y",
			"root.width",
			"root.height",
		]);
	});

	it("requires cx/cy/rx/ry for ellipse geometry", () => {
		const validate = createFrameDocValidator(
			features({ type: "ellipse", geometry: "ellipse" }),
		);
		expect(paths(validate({}, "root"))).toEqual([
			"root.cx",
			"root.cy",
			"root.rx",
			"root.ry",
		]);
	});

	it("requires x/y alone for point geometry, whose size is derived", () => {
		const validate = createFrameDocValidator(
			features({ type: "text", geometry: "point" }),
		);
		expect(paths(validate({}, "root"))).toEqual(["root.x", "root.y"]);
		expect(validate({ x: -10, y: -20 }, "root")).toEqual([]);
	});

	it("requires a points array for poly geometry", () => {
		const validate = createFrameDocValidator(
			features({ type: "polyline", geometry: "poly" }),
		);
		expect(paths(validate({}, "root"))).toEqual(["root.points"]);
	});

	it("rejects negative width/height but allows negative x/y", () => {
		const validate = createFrameDocValidator(features());
		const errors = validate({ x: -10, y: -20, width: -1, height: -1 }, "root");
		expect(paths(errors)).toEqual(["root.width", "root.height"]);
	});

	it("rejects negative radii but allows negative cx/cy", () => {
		const validate = createFrameDocValidator(
			features({ type: "ellipse", geometry: "ellipse" }),
		);
		const errors = validate({ cx: -10, cy: -20, rx: -1, ry: -1 }, "root");
		expect(paths(errors)).toEqual(["root.rx", "root.ry"]);
	});

	it("prefixes every diagnostic with the given path", () => {
		const validate = createFrameDocValidator(features());
		const errors = validate({}, "root.children[2]");
		expect(paths(errors)).toContain("root.children[2].x");
	});
});

describe("createFrameDocValidator feature gating", () => {
	const geometry = { x: 0, y: 0, width: 10, height: 10 };
	/** One malformed value per optional style group, all present at once. */
	const brokenStyles = {
		rotation: "0",
		stroke: "url(javascript:alert(1))",
		fill: "url(javascript:alert(1))",
		textAlign: "justify",
		rx: -1,
		startArrow: "NotAnArrow",
	};

	it("reports nothing beyond geometry when every flag is off", () => {
		const validate = createFrameDocValidator(features());
		// A disabled group's fields are not checked here at all; the names the type
		// does not hold are the registry's to report (ObjectDocValidatorRegistry).
		expect(validate({ ...geometry, ...brokenStyles }, "root")).toEqual([]);
	});

	it.each([
		["transform", { transform: true }, "root.rotation"],
		["stroke", { stroke: true }, "root.stroke"],
		["fill", { fill: true }, "root.fill"],
		["text", { text: "body" }, "root.textAlign"],
		["radius", { radius: true }, "root.rx"],
		["arrow", { arrow: true }, "root.startArrow"],
	] as [string, Partial<ObjectFeatures>, string][])(
		"validates %s fields only when the flag is on",
		(_flag, flags, path) => {
			const validate = createFrameDocValidator(features(flags));
			expect(paths(validate({ ...geometry, ...brokenStyles }, "root"))).toEqual(
				[path],
			);
		},
	);

	it("composes every enabled group", () => {
		const validate = createFrameDocValidator(
			features({
				transform: true,
				stroke: true,
				fill: true,
				text: "body",
				radius: true,
				arrow: true,
			}),
		);
		expect(paths(validate({ ...geometry, ...brokenStyles }, "root"))).toEqual([
			"root.rotation",
			"root.stroke",
			"root.fill",
			"root.textAlign",
			"root.rx",
			"root.startArrow",
		]);
	});
});

describe("createFrameDocValidator extra validator", () => {
	const extra = (o: Record<string, unknown>, path: string) =>
		"tail" in o
			? []
			: [
					{
						path: `${path}.tail`,
						message: "is required",
						severity: "error" as const,
					},
				];

	it("appends the extra diagnostics after the generated ones", () => {
		const validate = createFrameDocValidator(features(), extra);
		expect(paths(validate({}, "root"))).toEqual([
			"root.x",
			"root.y",
			"root.width",
			"root.height",
			"root.tail",
		]);
	});

	it("is the only source of error when everything else is valid", () => {
		const validate = createFrameDocValidator(features(), extra);
		const doc = { x: 0, y: 0, width: 10, height: 10 };
		expect(paths(validate(doc, "root"))).toEqual(["root.tail"]);
		expect(validate({ ...doc, tail: null }, "root")).toEqual([]);
	});
});

describe("createFrameDocValidator auto height", () => {
	const textBox = features({ text: "body" });

	it("lets a type whose box holds its text leave the height out", () => {
		const validate = createFrameDocValidator(textBox);
		expect(validate({ x: 0, y: 0, width: 10 }, "root")).toEqual([]);
	});

	it("still refuses a height that is there but is not a number", () => {
		const validate = createFrameDocValidator(textBox);
		expect(
			paths(validate({ x: 0, y: 0, width: 10, height: "10px" }, "root")),
		).toEqual(["root.height"]);
	});

	it("keeps the height required for a caption sized from its own text", () => {
		const validate = createFrameDocValidator(features({ text: "label" }));
		expect(paths(validate({ x: 0, y: 0, width: 10 }, "root"))).toEqual([
			"root.height",
		]);
	});

	it("keeps the height required where the type denies what its features imply", () => {
		const validate = createFrameDocValidator(textBox, undefined, {
			autoHeight: false,
		});
		expect(paths(validate({ x: 0, y: 0, width: 10 }, "root"))).toEqual([
			"root.height",
		]);
	});
});

describe("createFrameDocValidator source text group", () => {
	const geometry = { x: 0, y: 0, width: 10, height: 10 };
	const validate = createFrameDocValidator(features({ text: "source" }));

	it("accepts a plain body and the styling its shape admits", () => {
		expect(
			validate(
				{
					...geometry,
					text: "# title",
					textAlign: "left",
					verticalAlign: "top",
					fontColor: "#0d47a1",
					fontSize: 14,
					fontFamily: "Noto Sans JP",
					textVerticalBasis: "frame",
				},
				"root",
			),
		).toEqual([]);
	});

	it("rejects a run list, which the shape renders none of", () => {
		expect(
			validate(
				{ ...geometry, text: [{ text: "# title", fontWeight: "bold" }] },
				"root",
			),
		).toEqual([
			{
				path: "root.text",
				message:
					"must be a plain string: a source text takes no styled runs, so write the emphasis in the source itself",
				severity: "error",
			},
		]);
	});

	it("checks the styling it admits and the body's placement", () => {
		expect(
			paths(
				validate(
					{
						...geometry,
						textAlign: "justify",
						fontSize: 0,
						textVerticalBasis: "middle",
					},
					"root",
				),
			),
		).toEqual(["root.textVerticalBasis", "root.textAlign", "root.fontSize"]);
	});

	it("passes over the emphasis fields, as it does every field the features exclude", () => {
		// A field outside the features is not checked here; the registry is what
		// reports it as a name the shape does not hold.
		expect(
			validate(
				{
					...geometry,
					fontWeight: "url(javascript:alert(1))",
					fontStyle: "url(javascript:alert(1))",
					textDecoration: "url(javascript:alert(1))",
				},
				"root",
			),
		).toEqual([]);
	});
});

describe("createFrameDocValidator label text group", () => {
	const geometry = { x: 0, y: 0, width: 10, height: 10 };
	const validate = createFrameDocValidator(features({ text: "label" }));

	it("accepts runs, the typography a caption takes and its background", () => {
		expect(
			validate(
				{
					...geometry,
					text: [{ text: "Lam" }, { text: "bda", fontWeight: "bold" }],
					textAlign: "left",
					fontWeight: "bold",
					labelFill: "auto",
				},
				"root",
			),
		).toEqual([]);
	});

	it("holds the background to the rule a shape's fill is held to", () => {
		expect(
			validate({ ...geometry, labelFill: "url(javascript:alert(1))" }, "root"),
		).toEqual([
			{
				path: "root.labelFill",
				message: "must be a safe CSS color value",
				severity: "error",
				beyondSchema: true,
			},
		]);
	});

	it("passes over the vertical placement, as it does every field the features exclude", () => {
		expect(
			validate(
				{ ...geometry, verticalAlign: "sideways", textVerticalBasis: "middle" },
				"root",
			),
		).toEqual([]);
	});

	it("checks the run list and the typography it does take", () => {
		expect(
			paths(validate({ ...geometry, text: [], fontSize: 0 }, "root")),
		).toEqual(["root.text", "root.fontSize"]);
	});
});

describe("createFrameDocValidator innerLabel text group", () => {
	const geometry = { x: 0, y: 0, width: 10, height: 10 };
	const validate = createFrameDocValidator(features({ text: "innerLabel" }));

	it("checks the run list and the typography a caption takes, as a label one's are", () => {
		expect(
			paths(validate({ ...geometry, text: [], fontSize: -1 }, "root")),
		).toEqual(["root.text", "root.fontSize"]);
		expect(
			validate(
				{ ...geometry, text: [{ text: "VPC", fontWeight: "bold" }] },
				"root",
			),
		).toEqual([]);
	});

	it("passes over a background, which it does not hold", () => {
		expect(
			validate({ ...geometry, labelFill: "url(javascript:alert(1))" }, "root"),
		).toEqual([]);
	});
});

describe("createFrameDocValidator paragraph text group", () => {
	const validate = createFrameDocValidator(
		features({ type: "paragraph", geometry: "none", text: "paragraph" }),
	);

	it("asks for nothing, a type without a geometry having no field to leave out", () => {
		expect(validate({}, "root")).toEqual([]);
	});

	it("checks the runs", () => {
		expect(
			paths(validate({ text: [{ text: "a", fontWeight: 700 }] }, "root")),
		).toEqual(["root.text[0].fontWeight"]);
	});

	it("passes over a style on the object, as it does every field the features exclude", () => {
		expect(
			validate({ fontSize: "large", textAlign: "justify" }, "root"),
		).toEqual([]);
	});
});
