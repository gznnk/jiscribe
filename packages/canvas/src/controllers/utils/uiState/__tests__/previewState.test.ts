import { describe, expect, it } from "vitest";

import {
	isPreviewExitOffered,
	isPreviewPanTarget,
	isPreviewing,
} from "../previewState";

describe("isPreviewing / isPreviewExitOffered", () => {
	it.each([
		[null, false, false],
		["toggle", true, true],
		["host", true, false],
	] as const)(
		"owner %s → previewing %s, exit offered %s",
		(previewOwner, isPreviewingExpected, isExitOfferedExpected) => {
			expect(isPreviewing({ previewOwner })).toBe(isPreviewingExpected);
			expect(isPreviewExitOffered({ previewOwner })).toBe(
				isExitOfferedExpected,
			);
		},
	);
});

describe("isPreviewPanTarget", () => {
	it.each(["host", "toggle"] as const)(
		"in %s preview every target but a menu pans",
		(previewOwner) => {
			for (const targetKind of ["canvas", "object", "control", undefined]) {
				expect(isPreviewPanTarget({ previewOwner }, targetKind)).toBe(true);
			}
			expect(isPreviewPanTarget({ previewOwner }, "menu")).toBe(false);
		},
	);

	it("is false for every target while editing", () => {
		for (const targetKind of ["canvas", "object", "menu", undefined]) {
			expect(isPreviewPanTarget({ previewOwner: null }, targetKind)).toBe(
				false,
			);
		}
	});
});
