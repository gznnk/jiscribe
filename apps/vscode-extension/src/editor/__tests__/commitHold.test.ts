import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	createCommitHold,
	HOLD_PAUSE_MS,
	MAX_HOLD_MS,
	type UndoStepped,
} from "../commitHold";

/** A commit named by its text. */
interface TestCommit extends UndoStepped {
	readonly text: string;
}

const typed = (
	text: string,
	undoStepKey: string | null = "k1",
): TestCommit => ({
	text,
	undoStepKey,
});

/** A hold over a document whose state the test sets, recording what is written. */
function setUp({ isAtRest = false } = {}) {
	const written: string[] = [];
	const state = { isAtRest };
	const whenIdle = vi.fn(() => Promise.resolve(true));
	const hold = createCommitHold<TestCommit>({
		write: (commit) => {
			written.push(commit.text);
			state.isAtRest = false;
		},
		isAtRest: () => state.isAtRest,
		whenIdle,
	});
	return { hold, written, state, whenIdle };
}

describe("commitHold", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("writes at once on a document at rest, and holds what follows", () => {
		const { hold, written } = setUp({ isAtRest: true });
		hold.take(typed("a"));
		hold.take(typed("ab"));
		expect(written).toEqual(["a"]);
	});

	it("replaces what is held by a newer one of the same step, on a document at rest too", () => {
		const { hold, written, state } = setUp();
		hold.take(typed("a"));
		state.isAtRest = true;
		hold.take(typed("ab"));
		vi.advanceTimersByTime(MAX_HOLD_MS);
		expect(written).toEqual(["ab"]);
	});

	it("writes what is held of another step first, on a document at rest too", () => {
		const { hold, written, state } = setUp();
		hold.take(typed("a"));
		state.isAtRest = true;
		hold.take(typed("ab", "k2"));
		expect(written).toEqual(["a", "ab"]);
		vi.advanceTimersByTime(MAX_HOLD_MS);
		expect(written).toEqual(["a", "ab"]);
	});

	it("writes a step by itself at once, after what is held", () => {
		const { hold, written } = setUp();
		hold.take(typed("a"));
		hold.take(typed("ab pasted", null));
		hold.take(typed("ab pasted twice", null));
		expect(written).toEqual(["a", "ab pasted", "ab pasted twice"]);
	});

	it("writes what is held when another step begins, and holds that one", () => {
		const { hold, written } = setUp();
		hold.take(typed("a"));
		hold.take(typed("ab"));
		hold.take(typed("ab c", "k2"));
		expect(written).toEqual(["ab"]);
		vi.advanceTimersByTime(HOLD_PAUSE_MS);
		expect(written).toEqual(["ab", "ab c"]);
	});

	it("writes once no commit has come for the pause", () => {
		const { hold, written } = setUp();
		hold.take(typed("a"));
		vi.advanceTimersByTime(HOLD_PAUSE_MS - 1);
		hold.take(typed("ab"));
		vi.advanceTimersByTime(HOLD_PAUSE_MS - 1);
		expect(written).toEqual([]);
		vi.advanceTimersByTime(1);
		expect(written).toEqual(["ab"]);
	});

	it("writes at the latest five seconds after the first one held", () => {
		const { hold, written } = setUp();
		let text = "";
		for (let elapsed = 0; elapsed < MAX_HOLD_MS; elapsed += 500) {
			text += "a";
			hold.take(typed(text));
			vi.advanceTimersByTime(499);
			expect(written).toEqual([]);
			vi.advanceTimersByTime(1);
		}
		expect(written).toEqual([text]);
	});

	it("counts those five seconds anew for the next step", () => {
		const { hold, written } = setUp();
		for (let elapsed = 0; elapsed < MAX_HOLD_MS - 500; elapsed += 500) {
			hold.take(typed("a"));
			vi.advanceTimersByTime(500);
		}
		hold.take(typed("ab", "k2"));
		vi.advanceTimersByTime(HOLD_PAUSE_MS - 1);
		expect(written).toEqual(["a"]);
	});

	it("writes what is held on a flush, and answers when every write is over", async () => {
		const { hold, written, whenIdle } = setUp();
		let answer = (_isAllWritten: boolean): void => {};
		whenIdle.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		hold.take(typed("a"));
		let flushed: boolean | null = null;
		void hold.flush().then((isAllWritten) => {
			flushed = isAllWritten;
		});
		expect(written).toEqual(["a"]);
		await vi.advanceTimersByTimeAsync(0);
		expect(flushed).toBeNull();
		answer(false);
		await vi.advanceTimersByTimeAsync(MAX_HOLD_MS);
		expect(flushed).toBe(false);
		expect(written).toEqual(["a"]);
	});

	it("forgets what is held on a drop, and says whether there was any", () => {
		const { hold, written } = setUp();
		expect(hold.drop()).toBe(false);
		hold.take(typed("a"));
		expect(hold.drop()).toBe(true);
		expect(hold.drop()).toBe(false);
		vi.advanceTimersByTime(MAX_HOLD_MS);
		expect(written).toEqual([]);
	});
});
