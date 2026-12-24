import { describe, expect, it } from "vitest";

import type { LayoutGraphEdge } from "../../types";
import { findMainLines } from "../findMainLines";

/**
 * The main lines of a graph, each as the ids of its edges.
 *
 * @param ranks - The boxes in the order they are drawn, "|" where a rank ends
 * @param edges - The edges in the order they are drawn, "a>b" from a to b and "a=b" for
 *   one that keeps an end; the text is the edge's id
 */
const findLines = (ranks: string, edges: string): string[] => {
	const nodeIdsByRank = ranks.split(" | ").map((rank) => rank.split(" "));
	const rankById = new Map(
		nodeIdsByRank.flatMap((nodeIds, rank) =>
			nodeIds.map((id) => [id, rank] as const),
		),
	);
	const parsedEdges = edges.split(" ").map((id): LayoutGraphEdge => {
		const [sourceId, targetId] = id.split(/[>=]/);
		return {
			id,
			sourceId,
			targetId,
			...(id.includes("=") ? { hasKeptEnd: true } : {}),
		};
	});
	return findMainLines(nodeIdsByRank.flat(), parsedEdges, rankById).map(
		(line) => line.map(({ id }) => id).join(" "),
	);
};

describe("findMainLines", () => {
	it("goes along the longest way, whichever branch is drawn first", () => {
		expect(findLines("a | x b | c | d", "a>x a>b b>c c>d")).toEqual([
			"a>b b>c c>d",
		]);
	});

	it("starts at the box with the longest way ahead, whichever is drawn first", () => {
		expect(findLines("x a | b | c", "x>c a>b b>c")).toEqual(["a>b b>c"]);
	});

	it("starts at the first drawn of several with a way as long", () => {
		const edges = "b>c a>c c>d";
		expect(findLines("a b | c | d", edges)).toEqual(["a>c c>d"]);
		expect(findLines("b a | c | d", edges)).toEqual(["b>c c>d"]);
	});

	it("takes the edge drawn first between ways as long that meet again", () => {
		const boxes = "a | x b | y c | d";
		expect(findLines(boxes, "a>b a>x b>c x>y c>d y>d")).toEqual([
			"a>b b>c c>d",
		]);
		expect(findLines(boxes, "a>x a>b b>c x>y c>d y>d")).toEqual([
			"a>x x>y y>d",
		]);
	});

	it("ends where the ways ahead are as long and never meet again", () => {
		expect(findLines("a | b | c | d e", "a>b b>c c>d c>e")).toEqual([
			"a>b b>c",
		]);
	});

	it("ends where the first of the ways as long meets none of the others again", () => {
		expect(
			findLines(
				"a | b | c | x y z | x2 v | x3 v2",
				"a>b b>c c>x c>y c>z x>x2 x2>x3 y>v z>v v>v2",
			),
		).toEqual(["a>b b>c"]);
	});

	it("is cut at a box three ways leave and goes on where they meet", () => {
		expect(
			findLines(
				"a | b | c | x y z | d | e | f",
				"a>b b>c c>x c>y c>z x>d y>d z>d d>e e>f",
			),
		).toEqual(["a>b b>c", "d>e e>f"]);
	});

	it("is cut where the shorter ways are at least half as long as the longest", () => {
		expect(
			findLines(
				"a | b | c | x y z | x2 | d | e | f",
				"a>b b>c c>x x>x2 c>y c>z x2>d y>d z>d d>e e>f",
			),
		).toEqual(["a>b b>c", "d>e e>f"]);
	});

	it("is cut at a box three ways leave, also with an edge into the middle of one of them", () => {
		expect(
			findLines(
				"a | b | c | x y z | x2 y2 z2 | x3 y3 z3 | d | e | f",
				"a>b b>c c>x c>x2 x>x2 x2>x3 c>y y>y2 y2>y3 c>z z>z2 z2>z3 x3>d y3>d z3>d d>e e>f",
			),
		).toEqual(["a>b b>c", "d>e e>f"]);
	});

	it("goes on where the ways meet when one of them passes a rank by", () => {
		// The ways along x and y meet at v, and the one along z meets both at d.
		expect(
			findLines(
				"a | b | c | x y z | y2 z2 | v | d | e | f",
				"a>b b>c c>x x>v c>y y>y2 y2>v v>d c>z z>z2 z2>d d>e e>f",
			),
		).toEqual(["a>b b>c", "d>e e>f"]);
	});

	it.each([
		["beside them", "a | b | c | w x y z | x2 y2 z2 | x3 y3 z3 | d | e | f"],
		[
			"past where they meet",
			"a | b | c | x y z | x2 y2 z2 | x3 y3 z3 | d | e | f w",
		],
	])(
		"leaves a short dead end %s out of the ways that have to meet",
		(_place, boxes) => {
			expect(
				findLines(
					boxes,
					"a>b b>c c>w c>x x>x2 x2>x3 c>y y>y2 y2>y3 c>z z>z2 z2>z3 x3>d y3>d z3>d d>e e>f",
				),
			).toEqual(["a>b b>c", "d>e e>f"]);
		},
	);

	it("ends at a box three ways leave when they meet nowhere", () => {
		expect(
			findLines(
				"a | b | c | x y z | x2 y2 z2 | x3",
				"a>b b>c c>x c>y c>z x>x2 y>y2 z>z2 x2>x3",
			),
		).toEqual(["a>b b>c"]);
	});

	it("ends at a box three ways leave when they meet at two boxes at once", () => {
		expect(
			findLines(
				"a | b | c | x y z | d v | e | f",
				"a>b b>c c>x c>y c>z x>d x>v y>d y>v z>d z>v d>e e>f",
			),
		).toEqual(["a>b b>c"]);
	});

	it("goes on where the ways meet when each of them also leads on past there", () => {
		expect(
			findLines(
				"a | b | c | x y z | d | e | f",
				"a>b b>c c>x c>y c>z x>d y>d z>d x>f y>f z>f d>e e>f",
			),
		).toEqual(["a>b b>c", "d>e e>f"]);
	});

	it("goes on into the long way out of a box that only short ones leave beside it", () => {
		expect(
			findLines(
				"a | b | x y c | d | e | f",
				"a>b b>x b>y b>c c>d d>e e>f x>f y>f",
			),
		).toEqual(["a>b b>c c>d d>e e>f"]);
	});

	it("measures the long way to its end, past where the short ones beside it have ended", () => {
		expect(
			findLines("a | b | x y z c | d | e", "a>b b>x b>y b>z b>c c>d d>e"),
		).toEqual(["a>b b>c c>d d>e"]);
	});

	it("counts a box another way leads to as no way of its own", () => {
		// Two ways leave b: along c, and along x and y.
		expect(
			findLines("a | b | c x | d y | e", "a>b b>c b>x b>y c>d x>y d>e y>e"),
		).toEqual(["a>b b>c c>d d>e"]);
	});

	it("is cut at a box three ways as long reach", () => {
		expect(
			findLines(
				"a b c | a2 b2 c2 | a3 b3 c3 | d | e | f",
				"a>a2 b>b2 c>c2 a2>a3 b2>b3 c2>c3 a3>d b3>d c3>d d>e e>f",
			),
		).toEqual(["a>a2 a2>a3", "d>e e>f"]);
	});

	it("runs on through a box that only short ways reach beside it", () => {
		expect(
			findLines("a | b | c | d x y | e", "a>b b>c c>d d>e x>e y>e"),
		).toEqual(["a>b b>c c>d d>e"]);
	});

	it("measures the way behind a line from before the cut it started at", () => {
		// The second line is but one box long at e, against ways of one box each.
		expect(
			findLines(
				"a | b | c | x y z | d v w | e | f",
				"a>b b>c c>x c>y c>z x>d y>d z>d d>e v>e w>e e>f",
			),
		).toEqual(["a>b b>c", "d>e e>f"]);
	});

	it("passes by a box that is a mere detour", () => {
		expect(findLines("a | b | x | c | d", "a>b b>x x>c b>c c>d")).toEqual([
			"a>b b>c c>d",
		]);
	});

	it("keeps a box on the way when something else ends on it", () => {
		expect(findLines("a | b | x | c y | d", "a>b b>x x>c b>c c>d x>y")).toEqual(
			["a>b b>x x>c c>d"],
		);
	});

	it("goes on to a box that leads to an end rather than one that leads back", () => {
		expect(findLines("a | b | retry c", "a>b b>retry retry>a b>c")).toEqual([
			"a>b b>c",
		]);
	});

	it("goes into a loop more than twice as long as the way to an end", () => {
		expect(
			findLines("a | b | r c | r2 | r3", "a>b b>c b>r r>r2 r2>r3 r3>a"),
		).toEqual(["a>b b>r r>r2 r2>r3"]);
	});

	it("follows no edge that keeps an end, though it counts as a way to an end", () => {
		expect(findLines("a | b | c | d", "a>b b>c c=d")).toEqual(["a>b b>c"]);
		// Past c lies d, so c is as good a way on as x and the line ends before both.
		expect(findLines("a | b | c | d x | e", "a>b b>c c>d d>a d=e c>x")).toEqual(
			["a>b b>c"],
		);
	});

	it("runs along the first edge it can follow between two boxes, one with no end kept or tied", () => {
		const tie = { left: 0.2, right: 0.2 };
		const line = findMainLines(
			["a", "b", "c"],
			[
				{ id: "kept", sourceId: "a", targetId: "b", hasKeptEnd: true },
				{ id: "out", sourceId: "a", targetId: "b", sourceTie: tie },
				{ id: "in", sourceId: "a", targetId: "b", targetTie: tie },
				{ id: "back", sourceId: "b", targetId: "a" },
				{ id: "first", sourceId: "a", targetId: "b" },
				{ id: "second", sourceId: "a", targetId: "b" },
				{ id: "last", sourceId: "b", targetId: "c" },
			],
			new Map([
				["a", 0],
				["b", 1],
				["c", 2],
			]),
		);
		expect(line.map((edges) => edges.map(({ id }) => id))).toEqual([
			["first", "last"],
		]);
	});

	it("finds none along fewer than three boxes", () => {
		expect(findLines("a | b", "a>b")).toEqual([]);
		expect(findLines("a | b c d", "a>b a>c a>d")).toEqual([]);
		// Cut in two, with two boxes on either half.
		expect(
			findLines("a | b | x y z | c | d", "a>b b>x b>y b>z x>c y>c z>c c>d"),
		).toEqual([]);
	});
});
