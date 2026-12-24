import { describe, expect, it } from "vitest";

import { closeUpParts } from "../closeUpParts";
import {
	type SlotColumn,
	type SlotPair,
	createSlotColumns,
} from "../createSlotColumns";
import type { RankSlot } from "../listRankSlots";

/** How far a box reaches either way; a container's side reaches nowhere. */
const REACH = 40;
const SPACING = 20;
/** Between the centres of two boxes next to each other. */
const BOX_GAP = REACH + SPACING + REACH;

const isSide = (name: string): boolean => /[[\]]/.test(name);

/**
 * The columns of rows written "name:across" for each slot, or "name:across:reach" for one
 * reaching further than others either way. A name on rows next to each other is one
 * column, its first letter the part it is of; "[" and "]" are a container's sides.
 */
const createColumns = (rowTexts: readonly string[]) => {
	const slotsByName = new Map<string, RankSlot[]>();
	const rows = rowTexts.map((text, row) =>
		text.split(" ").map((slotText): RankSlot => {
			const [name, across, ownReach] = slotText.split(":");
			const reach = isSide(name) ? 0 : Number(ownReach ?? REACH);
			const slot = {
				row,
				across: Number(across),
				reachBefore: reach,
				reachAfter: reach,
				spacing: SPACING,
			};
			slotsByName.set(name, [...(slotsByName.get(name) ?? []), slot]);
			return slot;
		}),
	);
	const { columns, columnBySlot } = createSlotColumns(
		rows,
		[...slotsByName.values()].flatMap((slots) =>
			slots.slice(1).map((slot, index): SlotPair => [slots[index], slot]),
		),
	);
	const columnByName = new Map(
		[...slotsByName].map(
			([name, slots]) =>
				[name, columnBySlot.get(slots[0]) as SlotColumn] as const,
		),
	);
	const partByLetter = new Map<string, Set<SlotColumn>>();
	for (const [name, column] of columnByName) {
		if (!isSide(name)) {
			const part = partByLetter.get(name[0]) ?? new Set();
			partByLetter.set(name[0], part.add(column));
		}
	}
	return { columns, columnByName, parts: [...partByLetter.values()] };
};

/** Where each column stands once the parts are closed up, by its name. */
const closeUp = (...rowTexts: string[]): Record<string, number> => {
	const { columns, columnByName, parts } = createColumns(rowTexts);
	closeUpParts(columns, parts);
	return Object.fromEntries(
		[...columnByName].map(([name, { across }]) => [name, across]),
	);
};

describe("closeUpParts", () => {
	it("moves a part up to the one before it, and the next up to where that then stands", () => {
		expect(closeUp("a:40 b:500 c:900")).toEqual({ a: 40, b: 140, c: 240 });
	});

	it("keeps a part's shape, moving it by what its tightest row allows", () => {
		expect(closeUp("a1:40 b1:500", "a2:240 b2:640")).toEqual({
			a1: 40,
			a2: 240,
			b1: 200,
			b2: 340,
		});
	});

	it("moves a part that nothing stands before to where the drawing starts", () => {
		expect(closeUp("a:40", "b:500 c:900")).toEqual({ a: 40, b: 40, c: 140 });
	});

	it("moves no part past where the drawing starts", () => {
		expect(closeUp("a:40 b1:500", "b2:380")).toEqual({
			a: 40,
			b1: 160,
			b2: 40,
		});
		expect(closeUp("a:40", "b:500", "b:500:90")).toEqual({ a: 40, b: 90 });
	});

	it("moves two parts as one when each stands before the other on some row", () => {
		expect(closeUp("a:40 b1:300 c1:600", "c2:500 b2:700")).toEqual({
			a: 40,
			b1: 140,
			c1: 440,
			c2: 340,
			b2: 540,
		});
	});

	it("moves two parts as one when one stands before the other by way of a container", () => {
		expect(
			closeUp("a:40 b1:300 [:360", "[:360 c1:420", "c2:400 b2:600"),
		).toEqual({ a: 40, b1: 140, "[": 360, c1: 260, c2: 240, b2: 440 });
	});

	it("closes up across a container's sides, which it leaves to follow", () => {
		expect(closeUp("a:40 [:400 b:500 ]:600 c:900")).toEqual({
			a: 40,
			"[": 400,
			b: 40 + BOX_GAP + SPACING,
			"]": 600,
			c: 40 + 2 * (BOX_GAP + SPACING),
		});
	});

	it("does not hold a part back by a box of its own across a container's side", () => {
		expect(closeUp("a:40 b1:500 ]:560 b2:900")).toEqual({
			a: 40,
			b1: 140,
			"]": 560,
			b2: 540,
		});
	});

	it("closes a part up to where the one before it then stands even when it starts on an earlier row", () => {
		expect(closeUp("a:40 c1:400", "b:300 c2:500")).toEqual({
			a: 40,
			b: 140,
			c1: 140,
			c2: 240,
		});
	});

	it("leaves a part beside the next one where that cannot follow it", () => {
		expect(closeUp("title:300 b1:400", "a:40 b2:140")).toEqual({
			title: 300,
			b1: 400,
			a: 40,
			b2: 140,
		});
		expect(closeUp("title:300 [:360 b1:420", "a:40 b2:140")).toEqual({
			title: 300,
			"[": 360,
			b1: 420,
			a: 40,
			b2: 140,
		});
	});

	it("moves a part no further ahead of the next one than it stood", () => {
		expect(closeUp("title:300 b1:400", "a:40 b2:200")).toEqual({
			title: 240,
			b1: 340,
			a: 40,
			b2: 140,
		});
	});

	it("keeps a part clear of a container's side that parts moving as one hold between them", () => {
		// Toward the start past "]", which is to stand clear of c.
		expect(
			closeUp("a:40 b2:300 c:400", "c:400 ]:460 b1:520", "]:460 d:800"),
		).toEqual({ a: 40, b1: 360, b2: 140, c: 240, "]": 460, d: 360 });
		// And back to "[", which is to stand clear of c.
		expect(closeUp("c:400 b2:500", "b1:40 [:340 c:400", "d:280 [:340")).toEqual(
			{ b1: 40, b2: 500, c: 400, "[": 340, d: 280 },
		);
	});

	it("keeps gaps and shapes, moves only toward the start and changes nothing when run again, whatever the rows", () => {
		let state = 7;
		const pick = (count: number): number => {
			state = (state * 1664525 + 1013904223) % 2 ** 32;
			return Math.floor((state / 2 ** 32) * count);
		};
		for (let round = 0; round < 200; round += 1) {
			const rowTexts = Array.from({ length: 1 + pick(5) }, (_, row) => {
				let across = 0;
				return Array.from({ length: 1 + pick(5) }, (_, index) => {
					across += BOX_GAP + 10 * pick(30);
					return `${"abcd"[pick(4)]}${row}-${index}:${across}`;
				}).join(" ");
			});
			const { columns, parts } = createColumns(rowTexts);
			const readPlaces = (): number[] => columns.map(({ across }) => across);
			const before = new Map(
				columns.map((column) => [column, column.across] as const),
			);
			const drawingStart = Math.min(...readPlaces());

			closeUpParts(columns, parts);

			for (const part of parts) {
				const moves = [...part].map(
					(column) => (before.get(column) as number) - column.across,
				);
				expect(new Set(moves).size).toBe(1);
				expect(moves[0]).toBeGreaterThanOrEqual(0);
			}
			for (const column of columns) {
				expect(column.across).toBeGreaterThanOrEqual(drawingStart);
				for (const [previous, gap] of column.before) {
					expect(column.across - previous.across).toBeGreaterThanOrEqual(gap);
				}
			}
			const places = readPlaces();
			closeUpParts(columns, parts);
			expect(readPlaces()).toEqual(places);
		}
	});
});
