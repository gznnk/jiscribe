import { describe, expect, it } from "vitest";

import { listLayoutConnectPlaceFaults } from "../../../testing/listLayoutConnectPlaceFaults";
import type { LayoutConnectPlace } from "../../plugin/LayoutConnectPlace";

const offeredIds = ["0:left", "0:right", "1:left", "1:right"];
const listFaults = (
	places: readonly LayoutConnectPlace[],
	extraConnectPointIds: () => readonly string[] = () => offeredIds,
): string[] =>
	listLayoutConnectPlaceFaults(
		{ id: "card-1", type: "card" },
		{ extraConnectPointIds, layoutConnectPlaces: () => places },
	);

describe("listLayoutConnectPlaceFaults", () => {
	it("finds none in places of offered points on their sides, used once each", () => {
		expect(
			listFaults([
				{ left: { id: "0:left", t: 0 }, right: { id: "0:right", t: 0 } },
				{ left: { id: "1:left", t: 1 } },
			]),
		).toEqual([]);
	});

	it("finds none for a type that declares no places", () => {
		expect(
			listLayoutConnectPlaceFaults(
				{ id: "card-1", type: "card" },
				{ extraConnectPointIds: () => offeredIds },
			),
		).toEqual([]);
	});

	it.each([-0.1, 1.1, Number.NaN])("names a point with a t of %s", (t) => {
		expect(
			listFaults([
				{ left: { id: "0:left", t: 0.5 }, right: { id: "0:right", t } },
			]),
		).toEqual([`place 0, right, "0:right": t is ${t}, not in 0..1`]);
	});

	it("names a point the object does not offer, every one where it offers none", () => {
		const places = [
			{ left: { id: "0:left", t: 0.5 } },
			{ left: { id: "2:left", t: 0.5 } },
		];

		expect(listFaults(places)).toEqual([
			'place 1, left, "2:left": not a connect point of the object',
		]);
		expect(listFaults(places, () => [])).toHaveLength(2);
	});

	it("names an id used again, in the same place or another", () => {
		const point = { id: "0:left", t: 0.5 };

		expect(listFaults([{ left: point, right: point }])).toEqual([
			'place 0, left, "0:left": used by an earlier point',
		]);
		expect(listFaults([{ left: point }, { right: point }])).toEqual([
			'place 1, right, "0:left": used by an earlier point',
		]);
	});

	it("names a place without a point", () => {
		expect(listFaults([{ left: { id: "0:left", t: 0.5 } }, {}])).toEqual([
			"place 1 has no point",
		]);
	});
});
