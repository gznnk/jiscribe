// What is left on screen once the canvas has thrown, the notices having gone down
// with it. That the page puts it there is the e2e suite's
// (a-canvas-that-throws-leaves-what-it-had-said.spec.ts).

import { describe, expect, it } from "vitest";

import {
	addFailureWarning,
	createCanvasFailure,
	formatCanvasFailure,
	keepShownWarning,
	WARNING_KEPT_MS,
} from "../viewer/canvasFailure";

const SHOWN_AT_MS = 1_000;

describe("createCanvasFailure", () => {
	it("carries a warning shown at the moment the canvas threw", () => {
		const shown = keepShownWarning([], "lost", SHOWN_AT_MS);

		expect(createCanvasFailure("boom", shown, SHOWN_AT_MS)).toEqual({
			errorMessage: "boom",
			warnings: ["lost"],
		});
	});

	it("carries the ones still up, oldest first, and not one whose time was up", () => {
		let shown = keepShownWarning([], "gone", SHOWN_AT_MS);
		shown = keepShownWarning(shown, "older", SHOWN_AT_MS + 1);
		shown = keepShownWarning(shown, "newer", SHOWN_AT_MS + 2);

		expect(
			createCanvasFailure("boom", shown, SHOWN_AT_MS + WARNING_KEPT_MS)
				.warnings,
		).toEqual(["older", "newer"]);
	});
});

describe("keepShownWarning", () => {
	it("counts a text shown again as shown now, once", () => {
		let shown = keepShownWarning([], "lost", SHOWN_AT_MS);
		shown = keepShownWarning(shown, "lost", SHOWN_AT_MS + 10);

		expect(shown).toEqual([{ message: "lost", shownAtMs: SHOWN_AT_MS + 10 }]);
	});

	it("drops the ones whose time is up", () => {
		const shown = keepShownWarning([], "gone", SHOWN_AT_MS);

		expect(
			keepShownWarning(shown, "lost", SHOWN_AT_MS + WARNING_KEPT_MS),
		).toEqual([{ message: "lost", shownAtMs: SHOWN_AT_MS + WARNING_KEPT_MS }]);
	});
});

describe("addFailureWarning", () => {
	it("adds a warning after those there already", () => {
		const failure = { errorMessage: "boom", warnings: ["before"] };

		expect(addFailureWarning(failure, "after").warnings).toEqual([
			"before",
			"after",
		]);
	});

	it("lists the same text once", () => {
		const failure = { errorMessage: "boom", warnings: ["before"] };

		expect(addFailureWarning(failure, "before")).toBe(failure);
	});
});

describe("formatCanvasFailure", () => {
	it("says the failure alone when there is nothing else to say", () => {
		expect(
			formatCanvasFailure({ errorMessage: "boom", warnings: [] }, null),
		).toBe("キャンバスの描画に失敗しました: boom");
	});

	it("adds the file's state with its details, then the warnings", () => {
		expect(
			formatCanvasFailure(
				{ errorMessage: "boom", warnings: ["lost", "refused"] },
				{
					kind: "file-broken",
					message: "broken",
					details: ["root[0]: no type", "root[1]: no id"],
				},
			).split("\n"),
		).toEqual([
			"キャンバスの描画に失敗しました: boom",
			"broken",
			"root[0]: no type",
			"root[1]: no id",
			"lost",
			"refused",
		]);
	});
});
