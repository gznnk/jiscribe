import { describe, expect, it } from "vitest";

import { measureUnder } from "../../measure/__tests__/support/measureUnder";
import type { TextWidthMeasurer } from "../../measure/textWidthMeasurer";
import { scanFirstOverflow, searchFirstOverflow } from "../findFirstOverflow";
import { isMonotoneWidthText } from "../isMonotoneWidthText";
import { createOffsetMeasurer, splitAuthoredLines } from "../textOffsets";
import { wrapLine } from "../wrapLine";
import { FALLBACK_FONT } from "./support/fallbackFont";

/** Deterministic pseudo-random numbers in [0, 1) (mulberry32), so a failure replays. */
const createRandom = (seed: number): (() => number) => {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = state;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
};

const pick = <T>(random: () => number, items: readonly T[]): T =>
	items[Math.floor(random() * items.length)];

const WORDS = ["a", "AV", "T.", "wrap", "jiscribe", "αβγ", "слово", "café"];
const SINGLE_CHARACTERS = "あ漢字テ、。「」（）・ー한ＡＢ１！→©①";

/** One piece of generated text, every character of it allowed by isMonotoneWidthText. */
const generatePiece = (random: () => number): string => {
	const roll = random();
	if (roll < 0.3) {
		return pick(random, WORDS) + " ".repeat(Math.floor(random() * 3));
	}
	if (roll < 0.65) {
		return pick(random, [...SINGLE_CHARACTERS]);
	}
	if (roll < 0.75) {
		return " ".repeat(1 + Math.floor(random() * 4));
	}
	if (roll < 0.8) {
		return "\t";
	}
	if (roll < 0.86) {
		return "\n";
	}
	// An unbroken token, longer than most of the widths below.
	return `${"x".repeat(10 + Math.floor(random() * 60))}/${"y".repeat(5)}`;
};

const generatePlain = (random: () => number): string => {
	let plain = "";
	const pieceCount = Math.floor(random() * 40);
	for (let index = 0; index < pieceCount; index += 1) {
		plain += generatePiece(random);
	}
	return plain;
};

const generateWidth = (random: () => number): number =>
	pick(random, [
		1,
		5,
		6,
		7,
		1 + Math.floor(random() * 60),
		1 + Math.floor(random() * 300),
		1 + Math.floor(random() * 3000),
		1e9,
	]);

/**
 * Widths that differ per character and kern some pairs together, the way a real
 * face does, without ever letting a longer string measure narrower: a kerning
 * pair takes back less than the narrowest advance.
 */
const measureWithAdvancesAndKerning: TextWidthMeasurer = (text) => {
	let width = 0;
	let previous = "";
	for (const char of text) {
		width += 3 + ((char.codePointAt(0) ?? 0) % 7);
		if (
			(previous === "A" && char === "V") ||
			(previous === "V" && char === "A")
		) {
			width -= 2;
		}
		previous = char;
	}
	return width;
};

/** Two adjacent CJK punctuation marks take half a fullwidth advance less together. */
const measureWithTuckedPunctuation: TextWidthMeasurer = (text) => {
	let width = 0;
	let previous = "";
	for (const char of text) {
		width += 6;
		if ("、。「」（）".includes(previous) && "、。「」（）".includes(char)) {
			width -= 3;
		}
		previous = char;
	}
	return width;
};

const CASE_COUNT = 3000;

const expectSearchToBreakWhereScanDoes = (seed: number): void => {
	const random = createRandom(seed);
	for (let caseIndex = 0; caseIndex < CASE_COUNT; caseIndex += 1) {
		const plain = generatePlain(random);
		const availableWidth = generateWidth(random);
		// Runs at other sizes, cut anywhere: a unit spans them as it would a styled word.
		const cut = Math.floor(random() * (plain.length + 1));
		const text =
			random() < 0.5
				? plain
				: [
						{ text: plain.slice(0, cut) },
						{ text: plain.slice(cut), fontSize: 24 },
					];
		const { measurer } = createOffsetMeasurer(text, FALLBACK_FONT);
		for (const line of splitAuthoredLines(plain)) {
			expect(isMonotoneWidthText(plain.slice(line.start, line.end))).toBe(true);
			expect(
				wrapLine(plain, line, measurer, availableWidth, searchFirstOverflow),
				JSON.stringify({ plain, cut, availableWidth }),
			).toEqual(
				wrapLine(plain, line, measurer, availableWidth, scanFirstOverflow),
			);
		}
	}
};

describe("wrapLine breaks a monotone line where a scan does when it searches", () => {
	it("under the estimate", () => {
		expectSearchToBreakWhereScanDoes(1);
	});

	describe("under per-character advances with kerning", () => {
		measureUnder({
			source: "estimate",
			createMeasurer: () => measureWithAdvancesAndKerning,
		});

		it("on generated text", () => {
			expectSearchToBreakWhereScanDoes(2);
		});
	});

	describe("under punctuation the font tucks", () => {
		measureUnder({
			source: "estimate",
			createMeasurer: () => measureWithTuckedPunctuation,
		});

		it("on generated text", () => {
			expectSearchToBreakWhereScanDoes(3);
		});
	});
});
