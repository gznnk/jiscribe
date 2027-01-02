import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { GEOMETRY_MAGNITUDE_MAX } from "../../../model/objects/types/GeometryType";
import { findGeometryValuesOverMax } from "../findGeometryValuesOverMax";

const definitions = resolveDocDefinitions(undefined);

const OVER = GEOMETRY_MAGNITUDE_MAX + 1;

const find = (root: object[]) =>
	findGeometryValuesOverMax(root as ObjectDoc[], definitions);

/** The field, path and kind of each value found, in order. */
const locate = (root: object[]) =>
	find(root).map(({ field, path, kind }) => ({ field, path, kind }));

describe("findGeometryValuesOverMax", () => {
	it("finds a rect's position and size past the bound either way, naming the object", () => {
		expect(
			find([
				{ id: "box", type: "rect", x: -OVER, y: 0, width: OVER, height: 40 },
			]),
		).toEqual([
			{
				objectId: "box",
				objectType: "rect",
				kind: "field",
				field: "x",
				path: "root[0].x",
				value: -OVER,
			},
			{
				objectId: "box",
				objectType: "rect",
				kind: "field",
				field: "width",
				path: "root[0].width",
				value: OVER,
			},
		]);
	});

	it("passes over a value of exactly the bound, either way", () => {
		expect(
			find([
				{
					id: "box",
					type: "rect",
					x: -GEOMETRY_MAGNITUDE_MAX,
					y: GEOMETRY_MAGNITUDE_MAX,
					width: GEOMETRY_MAGNITUDE_MAX,
					height: 40,
				},
			]),
		).toEqual([]);
	});

	it("reads an ellipse's center and radii", () => {
		expect(
			locate([
				{ id: "oval", type: "ellipse", cx: OVER, cy: 0, rx: 10, ry: OVER },
			]),
		).toEqual([
			{ field: "cx", path: "root[0].cx", kind: "field" },
			{ field: "ry", path: "root[0].ry", kind: "field" },
		]);
	});

	it("reads a point-geometry object's position and a block text's width", () => {
		expect(
			locate([
				{
					id: "label",
					type: "text",
					x: 0,
					y: OVER,
					width: OVER,
					textLayout: "block",
					text: "hi",
				},
			]),
		).toEqual([
			{ field: "y", path: "root[0].y", kind: "field" },
			{ field: "width", path: "root[0].width", kind: "field" },
		]);
	});

	it("reads each vertex of a polyline and each of its handles", () => {
		expect(
			locate([
				{
					id: "line",
					type: "polyline",
					points: [
						{ x: 0, y: 0, handleOut: { x: OVER, y: 0 } },
						{ x: OVER, y: 0, handleIn: { x: 0, y: -OVER } },
					],
				},
			]),
		).toEqual([
			{
				field: "points[0].handleOut.x",
				path: "root[0].points[0].handleOut.x",
				kind: "vertex",
			},
			{ field: "points[1].x", path: "root[0].points[1].x", kind: "vertex" },
			{
				field: "points[1].handleIn.y",
				path: "root[0].points[1].handleIn.y",
				kind: "vertex",
			},
		]);
	});

	it("reads a connector's waypoints, its free ends and its label's offset", () => {
		expect(
			locate([
				{ id: "a", type: "rect", x: 0, y: 0, width: 40, height: 40 },
				{
					id: "link",
					type: "connector",
					source: { owner: { id: "a" }, anchor: { kind: "center" } },
					target: { anchor: { kind: "free", point: { x: OVER, y: 0 } } },
					points: [{ x: 0, y: -OVER }],
					label: { text: "go", offset: OVER },
				},
			]),
		).toEqual([
			{ field: "points[0].y", path: "root[1].points[0].y", kind: "vertex" },
			{
				field: "target.anchor.point.x",
				path: "root[1].target.anchor.point.x",
				kind: "freeEnd",
			},
			{
				field: "label.offset",
				path: "root[1].label.offset",
				kind: "labelOffset",
			},
		]);
	});

	it("reads the children of a group, by their path in the tree", () => {
		expect(
			find([
				{
					id: "g",
					type: "group",
					children: [
						{ id: "a", type: "rect", x: 0, y: 0, width: 40, height: 40 },
						{ id: "far", type: "rect", x: OVER, y: 0, width: 40, height: 40 },
					],
				},
			]).map(({ objectId, path }) => ({ objectId, path })),
		).toEqual([{ objectId: "far", path: "root[0].children[1].x" }]);
	});

	it("passes over a field that is not a coordinate, and a type the table does not know", () => {
		expect(
			find([
				{
					id: "box",
					type: "rect",
					x: 0,
					y: 0,
					width: 40,
					height: 40,
					strokeWidth: OVER,
				},
				{ id: "odd", type: "unknownType", x: OVER },
			]),
		).toEqual([]);
	});
});
