import { describe, expect, it } from "vitest";

import type { CanvasNotice, SourcedNotice } from "../CanvasNotice";
import type { NoticesAction, NoticesState } from "../noticesReducer";
import {
	EMPTY_NOTICES_STATE,
	MAX_TIMED_NOTICES,
	noticesReducer,
} from "../noticesReducer";

const reduce = (
	actions: readonly NoticesAction[],
	startState: NoticesState = EMPTY_NOTICES_STATE,
): NoticesState => actions.reduce(noticesReducer, startState);

const hostAddress = (id: string) => ({ source: "host" as const, id });

const show = (notice: CanvasNotice): NoticesAction => ({
	type: "SHOW",
	notice: { ...notice, source: "host" },
});

const clear = (id: string): NoticesAction => ({
	type: "CLEAR",
	address: hostAddress(id),
});

const close = (id: string): NoticesAction => ({
	type: "CLOSE",
	address: hostAddress(id),
});

const expire = (id: string, serial: number): NoticesAction => ({
	type: "EXPIRE",
	address: hostAddress(id),
	serial,
});

const ongoing = (
	id: string,
	message = id,
	details?: readonly string[],
): CanvasNotice => ({ id, message, lifetime: "untilCleared", details });

const preventable = (id: string, message = id): CanvasNotice => ({
	id,
	message,
	lifetime: "untilDismissed",
});

const happened = (id: string, message = id): CanvasNotice => ({
	id,
	message,
	lifetime: "timed",
	severity: "info",
});

const idsOf = (state: NoticesState): string[] =>
	state.entries.map((entry) => entry.notice.id);

/** The one entry the state holds, for a test about a single notice. */
const onlyEntry = (state: NoticesState) => {
	expect(state.entries).toHaveLength(1);
	return state.entries[0];
};

describe("noticesReducer", () => {
	describe("showing an id that is already up", () => {
		it.each([
			["untilCleared", ongoing],
			["untilDismissed", preventable],
		] as const)(
			"replaces an %s notice in place, as the same showing",
			(_lifetime, createNotice) => {
				const first = reduce([
					show(createNotice("a", "one")),
					show(ongoing("later")),
				]);
				const replaced = reduce([show(createNotice("a", "two"))], first);

				expect(idsOf(replaced)).toEqual(["a", "later"]);
				expect(replaced.entries[0].notice).toMatchObject({ message: "two" });
				expect(replaced.entries[0].serial).toBe(first.entries[0].serial);
			},
		);

		it("starts a timed notice over in its place, even with the same text", () => {
			const first = reduce([show(happened("a")), show(happened("later"))]);
			const repeated = reduce([show(happened("a"))], first);

			expect(idsOf(repeated)).toEqual(["a", "later"]);
			expect(repeated.entries[0].serial).toBeGreaterThan(
				first.entries[1].serial,
			);
		});

		it("returns the same state for content that has not changed", () => {
			const state = reduce([
				show(ongoing("a", "text", ["line 1", "line 2"])),
				show(preventable("b")),
			]);

			expect(
				reduce([show(ongoing("a", "text", ["line 1", "line 2"]))], state),
			).toBe(state);
			expect(reduce([show(preventable("b"))], state)).toBe(state);
		});

		it.each([
			["a changed line", ["line 1", "other"]],
			["an added line", ["line 1", "line 2", "line 3"]],
			["no details any more", undefined],
		])("takes in %s of the details", (_change, details) => {
			const state = reduce([
				show(ongoing("a", "text", ["line 1", "line 2"])),
				show(ongoing("a", "text", details)),
			]);

			expect(onlyEntry(state).notice).toMatchObject({ details });
		});

		it("keeps the details open while they are replaced", () => {
			const state = reduce([
				show(ongoing("a", "text", ["line 1"])),
				{ type: "TOGGLE_DETAILS", address: hostAddress("a") },
				show(ongoing("a", "text", ["line 2"])),
			]);

			expect(onlyEntry(state).isDetailsOpen).toBe(true);
		});
	});

	describe("what the user did with an id", () => {
		it("keeps a dismissed notice away until it is cleared", () => {
			const dismissed = reduce([show(preventable("a")), close("a")]);
			expect(onlyEntry(dismissed).visibility).toBe("dismissed");

			expect(reduce([show(preventable("a", "new text"))], dismissed)).toBe(
				dismissed,
			);
			expect(
				onlyEntry(reduce([clear("a"), show(preventable("a"))], dismissed))
					.visibility,
			).toBe("shown");
		});

		it("keeps a minimized notice minimized while its content is replaced", () => {
			const minimized = reduce([show(ongoing("a", "one")), close("a")]);
			expect(onlyEntry(minimized).visibility).toBe("minimized");

			const replaced = onlyEntry(
				reduce([show(ongoing("a", "two"))], minimized),
			);
			expect(replaced.visibility).toBe("minimized");
			expect(replaced.notice).toMatchObject({ message: "two" });
		});

		it("forgets a minimized notice was minimized once it is cleared", () => {
			const state = reduce([
				show(ongoing("a")),
				close("a"),
				clear("a"),
				show(ongoing("a")),
			]);

			expect(onlyEntry(state).visibility).toBe("shown");
		});

		it("brings every minimized notice back at once, and no dismissed one", () => {
			const state = reduce([
				show(ongoing("a")),
				show(ongoing("b")),
				show(preventable("c")),
				close("a"),
				close("b"),
				close("c"),
				{ type: "RESTORE_MINIMIZED" },
			]);

			expect(state.entries.map((entry) => entry.visibility)).toEqual([
				"shown",
				"shown",
				"dismissed",
			]);
		});

		it("shows a timed notice every time, whatever was closed under its id", () => {
			const state = reduce([show(happened("a")), close("a")]);
			expect(onlyEntry(state).visibility).toBe("shown");

			expect(
				onlyEntry(
					reduce(
						[expire("a", onlyEntry(state).serial), show(happened("a"))],
						state,
					),
				).visibility,
			).toBe("shown");
		});

		it("treats another lifetime under the id as a new notice", () => {
			const dismissed = reduce([
				show(preventable("a")),
				show(ongoing("later")),
				close("a"),
			]);
			const reshown = reduce([show(ongoing("a"))], dismissed);

			expect(idsOf(reshown)).toEqual(["later", "a"]);
			expect(reshown.entries[1].visibility).toBe("shown");
			expect(reshown.entries[1].serial).not.toBe(dismissed.entries[0].serial);
		});
	});

	it("keeps the canvas's own notices apart from the host's under the same id", () => {
		const engineNotice: SourcedNotice = {
			source: "engine",
			id: "a",
			messageKey: "exportImageError",
			lifetime: "untilDismissed",
		};
		const both = reduce([
			show(preventable("a")),
			{ type: "SHOW", notice: engineNotice },
		]);
		expect(both.entries).toHaveLength(2);

		const hostCleared = reduce([clear("a")], both);
		expect(onlyEntry(hostCleared).notice).toBe(engineNotice);
	});

	it("takes in a changed count of the canvas's own notice, and no other change", () => {
		const engineNotice = (count: number): SourcedNotice => ({
			source: "engine",
			id: "a",
			messageKey: "noticeMoreDetails",
			count,
			lifetime: "untilCleared",
		});
		const state = reduce([{ type: "SHOW", notice: engineNotice(1) }]);

		expect(reduce([{ type: "SHOW", notice: engineNotice(1) }], state)).toBe(
			state,
		);
		expect(
			onlyEntry(reduce([{ type: "SHOW", notice: engineNotice(2) }], state))
				.notice,
		).toMatchObject({ count: 2 });
	});

	it("ignores the expiry of a showing the notice has been repeated since", () => {
		const first = reduce([show(happened("a"))]);
		const staleSerial = onlyEntry(first).serial;
		const repeated = reduce([show(happened("a"))], first);

		expect(reduce([expire("a", staleSerial)], repeated)).toBe(repeated);
		expect(
			reduce([expire("a", onlyEntry(repeated).serial)], repeated).entries,
		).toEqual([]);
	});

	describe("the limit on timed notices", () => {
		const fullState = reduce([
			show(ongoing("stays")),
			...Array.from({ length: MAX_TIMED_NOTICES }, (_, index) =>
				show(happened(`timed-${index}`)),
			),
		]);

		it("takes down the one said longest ago, and only timed ones", () => {
			expect(idsOf(reduce([show(happened("one-more"))], fullState))).toEqual([
				"stays",
				"timed-1",
				"timed-2",
				"timed-3",
				"timed-4",
				"one-more",
			]);
		});

		it("counts a repeated notice from its last repeat", () => {
			expect(
				idsOf(
					reduce(
						[show(happened("timed-0")), show(happened("one-more"))],
						fullState,
					),
				),
			).toEqual([
				"stays",
				"timed-0",
				"timed-2",
				"timed-3",
				"timed-4",
				"one-more",
			]);
		});

		it("holds when a notice already up becomes a timed one", () => {
			expect(idsOf(reduce([show(happened("stays"))], fullState))).toEqual([
				"timed-1",
				"timed-2",
				"timed-3",
				"timed-4",
				"stays",
			]);
		});

		it("counts the canvas's own with the host's", () => {
			const state = reduce(
				[
					{
						type: "SHOW",
						notice: {
							source: "engine",
							id: "clipboardWriteError",
							messageKey: "clipboardWriteError",
							lifetime: "timed",
							severity: "warning",
						},
					},
				],
				fullState,
			);

			expect(idsOf(state)).not.toContain("timed-0");
			expect(idsOf(state)).toContain("clipboardWriteError");
		});
	});

	it("returns the same state for an action about a notice that is not there", () => {
		const state = reduce([show(preventable("a")), close("a")]);

		for (const action of [
			clear("gone"),
			close("gone"),
			close("a"),
			expire("gone", 0),
			{ type: "TOGGLE_DETAILS", address: hostAddress("gone") },
			{ type: "RESTORE_MINIMIZED" },
		] satisfies NoticesAction[]) {
			expect(noticesReducer(state, action)).toBe(state);
		}
	});
});
