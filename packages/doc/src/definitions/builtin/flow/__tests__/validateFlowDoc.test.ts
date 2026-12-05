import { describe, expect, it } from "vitest";

import { FlowFeatures } from "../../../../model/objects/primitives/FlowDoc";
import { extractShapeStyleDefaults } from "../../../../rules/style/extractShapeStyleDefaults";
import { resolveShapeStyle } from "../../../../rules/style/shapeStyleFallback";
import { builtinObjectDocDefinitions } from "../../builtinObjectDocDefinitions";
import { calcFlowDocBounds } from "../calcFlowDocBounds";
import { FlowObjectFactory } from "../FlowObjectFactory";
import { validateFlowDoc } from "../validateFlowDoc";

const validFlow = { x: 0, y: 0, width: 400, children: [] };

const errorPaths = (doc: Record<string, unknown>) =>
	validateFlowDoc(doc, "root")
		.filter(({ severity }) => severity === "error")
		.map(({ path }) => path);

describe("validateFlowDoc", () => {
	it("accepts a flow giving only its place and width, and one giving every field", () => {
		expect(errorPaths(validFlow)).toEqual([]);
		expect(
			errorPaths({
				...validFlow,
				height: 0,
				padding: 0,
				gap: 0,
				fill: "#ffffff",
				stroke: "#999999",
				strokeWidth: 2,
				strokeDashType: "dashed",
				strokeOpacity: 0.5,
			}),
		).toEqual([]);
	});

	it("refuses a bad border field", () => {
		expect(
			errorPaths({ ...validFlow, strokeWidth: -1, strokeDashType: "wavy" }),
		).toEqual(["root.strokeWidth", "root.strokeDashType"]);
	});

	it("requires a width of at least 80", () => {
		expect(errorPaths({ ...validFlow, width: undefined })).toEqual([
			"root.width",
		]);
		expect(errorPaths({ ...validFlow, width: 79 })).toEqual(["root.width"]);
		expect(errorPaths({ ...validFlow, width: 80 })).toEqual([]);
	});

	it("refuses a negative height, padding or gap", () => {
		expect(
			errorPaths({ ...validFlow, height: -1, padding: -1, gap: -1 }),
		).toEqual(["root.height", "root.padding", "root.gap"]);
	});

	it("caps the padding at (width - 40) / 2, judged only against a valid width", () => {
		expect(errorPaths({ ...validFlow, width: 100, padding: 30 })).toEqual([]);
		expect(errorPaths({ ...validFlow, width: 100, padding: 30.5 })).toEqual([
			"root.padding",
		]);
		expect(errorPaths({ ...validFlow, width: 50, padding: 1000 })).toEqual([
			"root.width",
		]);
	});
});

describe("the flow's style defaults", () => {
	const flowDefaults = extractShapeStyleDefaults(
		FlowFeatures,
		builtinObjectDocDefinitions.flow.defaults,
	);

	it("resolve a flow stating no stroke to no border, and to the stated one otherwise", () => {
		expect(flowDefaults).toEqual({ stroke: "transparent" });
		expect(resolveShapeStyle({}, flowDefaults).stroke).toBe("transparent");
		expect(resolveShapeStyle({ stroke: "#999999" }, flowDefaults).stroke).toBe(
			"#999999",
		);
	});

	it("leave a flow the factory creates with no border", () => {
		const created: Record<string, unknown> = FlowObjectFactory.createDoc({
			x: 0,
			y: 0,
		});
		expect(created).not.toHaveProperty("stroke");
		expect(resolveShapeStyle(created, flowDefaults).stroke).toBe("transparent");
	});
});

describe("calcFlowDocBounds", () => {
	it("reads the box off the flow's own place, width and height", () => {
		expect(
			calcFlowDocBounds({ ...validFlow, x: 10, y: 20, height: 300 }),
		).toEqual({ x: 10, y: 20, width: 400, height: 300 });
	});

	it("measures a flow holding no height as one holding nothing", () => {
		expect(calcFlowDocBounds(validFlow)).toEqual({
			x: 0,
			y: 0,
			width: 400,
			height: 2 * 24 + 40,
		});
		expect(calcFlowDocBounds({ ...validFlow, padding: 10 })?.height).toBe(
			2 * 10 + 40,
		);
	});
});
