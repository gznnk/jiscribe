import { describe, expect, it, vi } from "vitest";

import type { EndpointRef } from "../../../model/objects/types/EndpointRef";
import type { LayoutConnectPlace } from "../../../plugin/LayoutConnectPlace";
import {
	type LayoutConnectPlacesReader,
	createLayoutConnectPlacesReader,
	findLayoutConnectPlace,
	isLayoutEndKept,
	listLayoutConnectPlaces,
	readLayoutEndFields,
} from "../layoutConnectPlaces";

/** A row met from the left and the right, `t` of the way down the box. */
const rowAt = (index: number, t: number): LayoutConnectPlace => ({
	left: { id: `row:${index}:left`, t },
	right: { id: `row:${index}:right`, t },
});
const rows = [rowAt(0, 0.25), rowAt(1, 0.75)];

/** "a" and "b" have the two rows; no other object has a place. */
const placesOf: LayoutConnectPlacesReader = (ownerId) =>
	["a", "b"].includes(ownerId) ? rows : undefined;

const onPoint = (ownerId: string, id: string): EndpointRef => ({
	owner: { id: ownerId },
	anchor: { kind: "connectPoint", id },
});

/** An end on anything a type does not declare a connect point for. */
const undeclaredEnds: readonly [string, EndpointRef][] = [
	["an edge midpoint", onPoint("a", "leftCenter")],
	[
		"an edge",
		{ owner: { id: "a" }, anchor: { kind: "edge", side: "left", t: 0.25 } },
	],
	["the centre", { owner: { id: "a" }, anchor: { kind: "center" } }],
	["a coordinate", { anchor: { kind: "free", point: { x: 0, y: 0 } } }],
];

describe("listLayoutConnectPlaces", () => {
	const offeredIds = [0, 1].flatMap((index) => [
		`row:${index}:left`,
		`row:${index}:right`,
	]);
	const listOf = (
		places: readonly LayoutConnectPlace[],
		extraConnectPointIds?: () => readonly string[],
	): readonly LayoutConnectPlace[] =>
		listLayoutConnectPlaces(
			{ id: "a", type: "card" },
			{ extraConnectPointIds, layoutConnectPlaces: () => places },
		);

	it("answers what the type declares for the object asked about", () => {
		const placesById: Record<string, readonly LayoutConnectPlace[]> = {
			a: rows,
			b: [rows[1]],
		};
		const listFor = (id: string): readonly LayoutConnectPlace[] =>
			listLayoutConnectPlaces(
				{ id, type: "card" },
				{
					extraConnectPointIds: () => offeredIds,
					layoutConnectPlaces: (object) => placesById[object.id],
				},
			);

		expect(listFor("a")).toEqual(rows);
		expect(listFor("b")).toEqual([rows[1]]);
	});

	it("answers none for a type that declares none", () => {
		expect(
			listLayoutConnectPlaces(
				{ id: "a", type: "card" },
				{ extraConnectPointIds: () => offeredIds },
			),
		).toEqual([]);
	});

	it.each([
		["before the start of its side", -0.01],
		["past the end of its side", 1.01],
		["at no number", Number.NaN],
	])("leaves out a place with either of its points %s", (_, t) => {
		const [first, second] = rows;
		for (const side of ["left", "right"] as const) {
			const bad = { ...first, [side]: { id: `row:0:${side}`, t } };
			expect(listOf([bad, second], () => offeredIds)).toEqual([second]);
		}
	});

	it("keeps one with its points at the very ends of their sides", () => {
		const corners = [rowAt(0, 0), rowAt(1, 1)];

		expect(listOf(corners, () => offeredIds)).toEqual(corners);
	});

	it("leaves out a place with a point the object does not offer", () => {
		expect(
			listOf(rows, () => offeredIds.filter((id) => id !== "row:0:right")),
		).toEqual([rows[1]]);
		expect(listOf(rows)).toEqual([]);
	});
});

describe("createLayoutConnectPlacesReader", () => {
	it("asks once for each owner, one without places too", () => {
		const readPlaces = vi.fn(placesOf);
		const read = createLayoutConnectPlacesReader(readPlaces);

		expect([read("a"), read("c"), read("a"), read("c")]).toEqual([
			rows,
			undefined,
			rows,
			undefined,
		]);
		expect(readPlaces.mock.calls).toEqual([["a"], ["c"]]);
	});
});

describe("findLayoutConnectPlace", () => {
	it("finds the place by whichever of its points the end is on", () => {
		expect(findLayoutConnectPlace(onPoint("a", "row:1:left"), placesOf)).toBe(
			rows[1],
		);
		expect(findLayoutConnectPlace(onPoint("a", "row:0:right"), placesOf)).toBe(
			rows[0],
		);
	});

	it("finds none for a declared point in no place, or on an object without places", () => {
		expect(findLayoutConnectPlace(onPoint("a", "tip"), placesOf)).toBe(
			undefined,
		);
		expect(findLayoutConnectPlace(onPoint("c", "row:0:left"), placesOf)).toBe(
			undefined,
		);
	});

	it.each(undeclaredEnds)(
		"finds none for an end on %s, and asks for no places",
		(_, endpoint) => {
			const readPlaces = vi.fn(placesOf);

			expect(findLayoutConnectPlace(endpoint, readPlaces)).toBe(undefined);
			expect(readPlaces).not.toHaveBeenCalled();
		},
	);
});

describe("isLayoutEndKept", () => {
	it("holds for a declared point in no place alone", () => {
		expect(isLayoutEndKept(onPoint("a", "tip"), placesOf)).toBe(true);
		expect(isLayoutEndKept(onPoint("c", "row:0:left"), placesOf)).toBe(true);
		expect(isLayoutEndKept(onPoint("a", "row:0:left"), placesOf)).toBe(false);
	});

	it.each(undeclaredEnds)("does not hold for an end on %s", (_, endpoint) => {
		expect(isLayoutEndKept(endpoint, placesOf)).toBe(false);
	});
});

describe("readLayoutEndFields", () => {
	const arrowStyle = { strokeWidth: 2, arrowScale: 1.5 };
	const onEdge: EndpointRef = {
		owner: { id: "d" },
		anchor: { kind: "edge", side: "left", t: 0.5 },
	};
	/** 9 and 8.1 long, 4.5 to either side, at the stroke width times the scale. */
	const many = { length: 27, halfWidth: 13.5 };
	const one = { length: expect.closeTo(24.3, 9), halfWidth: 13.5 };

	it.each(undeclaredEnds)(
		"says nothing of a connector with both ends on %s, its arrowheads included",
		(_, endpoint) => {
			expect(
				readLayoutEndFields(
					{
						source: endpoint,
						target: endpoint,
						startArrow: "CrowFootMany",
						endArrow: "CrowFootOne",
					},
					placesOf,
					arrowStyle,
				),
			).toEqual({});
		},
	);

	it("ties an end to every point of its place, and sizes both arrowheads, the free end's too", () => {
		const arrows = {
			startArrow: "CrowFootMany",
			endArrow: "CrowFootOne",
		} as const;

		expect(
			readLayoutEndFields(
				{ source: onPoint("a", "row:0:right"), target: onEdge, ...arrows },
				placesOf,
				arrowStyle,
			),
		).toEqual({
			sourceTie: { left: 0.25, right: 0.25 },
			sourceArrowhead: many,
			targetArrowhead: one,
		});
		expect(
			readLayoutEndFields(
				{ source: onEdge, target: onPoint("b", "row:1:left"), ...arrows },
				placesOf,
				arrowStyle,
			),
		).toEqual({
			targetTie: { left: 0.75, right: 0.75 },
			sourceArrowhead: many,
			targetArrowhead: one,
		});
	});

	it("sizes no arrowhead that is not drawn, or that no finite number measures", () => {
		const tied = {
			source: onPoint("a", "row:0:right"),
			target: onPoint("b", "row:1:left"),
			endArrow: "None",
		} as const;
		const ties = {
			sourceTie: { left: 0.25, right: 0.25 },
			targetTie: { left: 0.75, right: 0.75 },
		};

		expect(readLayoutEndFields(tied, placesOf, arrowStyle)).toEqual(ties);
		expect(
			readLayoutEndFields({ ...tied, startArrow: "CrowFootMany" }, placesOf, {
				strokeWidth: Number.MAX_VALUE,
				arrowScale: 1.5,
			}),
		).toEqual(ties);
	});

	it("ties each end of a self loop to the point it is on alone", () => {
		expect(
			readLayoutEndFields(
				{
					source: onPoint("a", "row:0:right"),
					target: onPoint("a", "row:1:right"),
				},
				placesOf,
				arrowStyle,
			),
		).toEqual({ sourceTie: { right: 0.25 }, targetTie: { right: 0.75 } });
	});

	it("tells of an end that stays where it is, whatever the other is on", () => {
		const kept = onPoint("c", "tip");
		const read = (source: EndpointRef, target: EndpointRef) =>
			readLayoutEndFields({ source, target }, placesOf, arrowStyle);

		expect(read(kept, onEdge)).toEqual({ hasKeptEnd: true });
		expect(read(onEdge, kept)).toEqual({ hasKeptEnd: true });
		expect(read(kept, onPoint("a", "row:0:left"))).toEqual({
			targetTie: { left: 0.25, right: 0.25 },
			hasKeptEnd: true,
		});
	});
});
