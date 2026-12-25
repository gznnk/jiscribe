import { describe, expect, it, vi } from "vitest";

import { createCompositionOwner } from "../createCompositionOwner";

const createOwner = () => {
	const onEnd = vi.fn();
	return { onEnd, owner: createCompositionOwner(onEnd) };
};

const runMicrotasks = async (count: number): Promise<void> => {
	for (let i = 0; i < count; i++) {
		await Promise.resolve();
	}
};

describe("createCompositionOwner", () => {
	it("ends after the microtask ProseMirror reads the screen in, and once", async () => {
		const { owner, onEnd } = createOwner();
		owner.start();
		owner.start();
		owner.endSoon();
		// The surface loses the focus right behind its `compositionend`.
		owner.endSoon();
		let wasReadFirst = false;
		queueMicrotask(() => {
			wasReadFirst = onEnd.mock.calls.length === 0;
		});
		await runMicrotasks(4);
		expect(wasReadFirst).toBe(true);
		expect(onEnd).toHaveBeenCalledOnce();
		expect(owner.isComposing()).toBe(false);
	});

	it("ends at once at a key outside of a composition, and not again", async () => {
		const { owner, onEnd } = createOwner();
		owner.start();
		owner.endSoon();
		owner.finish();
		expect(onEnd).toHaveBeenCalledOnce();
		// The next one is under way by the time the first would have ended.
		owner.start();
		await runMicrotasks(4);
		expect(onEnd).toHaveBeenCalledOnce();
		expect(owner.isComposing()).toBe(true);
	});

	it("does nothing at an end without a start", async () => {
		const { owner, onEnd } = createOwner();
		owner.endSoon();
		owner.finish();
		await runMicrotasks(4);
		expect(onEnd).not.toHaveBeenCalled();
	});

	it("forgets one without an end", async () => {
		const { owner, onEnd } = createOwner();
		owner.start();
		owner.endSoon();
		owner.forget();
		await runMicrotasks(4);
		expect(onEnd).not.toHaveBeenCalled();
		expect(owner.isComposing()).toBe(false);
	});
});
