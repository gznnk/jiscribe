import { describe, expect, it } from "vitest";

import { calcFigureDocBounds } from "../calcFigureDocBounds";
import { FigureObjectFactory } from "../FigureObjectFactory";
import { validateFigureDoc } from "../validateFigureDoc";

const validFigure = { x: 0, y: 0, width: 352, height: 240, children: [] };

const errorPaths = (doc: Record<string, unknown>) =>
	validateFigureDoc(doc, "root")
		.filter(({ severity }) => severity === "error")
		.map(({ path }) => path);

describe("validateFigureDoc", () => {
	it("accepts an empty figure, and one giving a border and a fill", () => {
		expect(errorPaths(validFigure)).toEqual([]);
		expect(
			errorPaths({
				...validFigure,
				fill: "#ffffff",
				stroke: "#999999",
				strokeWidth: 2,
				strokeDashType: "dashed",
				strokeOpacity: 0.5,
			}),
		).toEqual([]);
	});

	it("requires a height of at least 40", () => {
		expect(errorPaths({ ...validFigure, height: undefined })).toEqual([
			"root.height",
		]);
		expect(errorPaths({ ...validFigure, height: 39 })).toEqual(["root.height"]);
		expect(errorPaths({ ...validFigure, height: 40 })).toEqual([]);
	});

	it("requires a width greater than 0 and nothing more", () => {
		expect(errorPaths({ ...validFigure, width: undefined })).toEqual([
			"root.width",
		]);
		expect(errorPaths({ ...validFigure, width: 0 })).toEqual(["root.width"]);
		expect(errorPaths({ ...validFigure, width: 1 })).toEqual([]);
	});
});

describe("FigureObjectFactory", () => {
	it("makes an empty figure 240 high, or as high as asked, its width a placeholder the flow replaces", () => {
		const created = FigureObjectFactory.createDoc({ x: 0, y: 0 }) as Record<
			string,
			unknown
		>;
		expect(created).toMatchObject({
			type: "figure",
			width: 720 - 48,
			height: 240,
			children: [],
		});
		expect(errorPaths(created)).toEqual([]);
		expect(
			FigureObjectFactory.createDoc({ x: 0, y: 0 }, { height: 100 }),
		).toMatchObject({ height: 100 });
	});
});

describe("calcFigureDocBounds", () => {
	it("reads the figure's own box, whatever it holds", () => {
		expect(
			calcFigureDocBounds({
				...validFigure,
				x: 5,
				y: 6,
				children: [{ type: "rect", x: 900, y: 900, width: 10, height: 10 }],
			}),
		).toEqual({ x: 5, y: 6, width: 352, height: 240 });
	});
});
