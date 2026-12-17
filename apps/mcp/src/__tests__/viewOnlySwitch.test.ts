// When the viewer puts the host's view-only state on the canvas. Turning it on
// waits for a person's drag to be let go; what is checked here is which values
// arriving meanwhile start, keep or cancel that wait.

import { describe, expect, it } from "vitest";

import { createViewOnlySwitch } from "../viewer/viewOnlySwitch";

describe("createViewOnlySwitch", () => {
	it("waits before turning view-only on, and turns it on once the wait ends", () => {
		const viewOnlySwitch = createViewOnlySwitch();

		const step = viewOnlySwitch.receive(true);

		expect(step).toEqual({ kind: "wait-to-turn-on", waitId: 1 });
		expect(viewOnlySwitch.isTurnOnStillWanted(1)).toBe(true);
	});

	it("turns it off at once, without a wait", () => {
		const viewOnlySwitch = createViewOnlySwitch();
		viewOnlySwitch.receive(true);

		expect(viewOnlySwitch.receive(false)).toEqual({ kind: "turn-off" });
	});

	it("does not turn it on when a false came during the wait", () => {
		const viewOnlySwitch = createViewOnlySwitch();
		viewOnlySwitch.receive(true);

		viewOnlySwitch.receive(false);

		expect(viewOnlySwitch.isTurnOnStillWanted(1)).toBe(false);
	});

	it("starts no new wait for a true during the wait, so the first one's deadline stands", () => {
		const viewOnlySwitch = createViewOnlySwitch();
		viewOnlySwitch.receive(true);

		expect(viewOnlySwitch.receive(true)).toEqual({ kind: "none" });
		expect(viewOnlySwitch.isTurnOnStillWanted(1)).toBe(true);
	});

	it("leaves only the newest wait to turn it on after true, false, true", () => {
		// The first wait ending while the second runs would turn it on before the
		// drag the second waits for is let go
		const viewOnlySwitch = createViewOnlySwitch();
		viewOnlySwitch.receive(true);
		viewOnlySwitch.receive(false);

		const step = viewOnlySwitch.receive(true);

		expect(step).toEqual({ kind: "wait-to-turn-on", waitId: 2 });
		expect(viewOnlySwitch.isTurnOnStillWanted(1)).toBe(false);
		expect(viewOnlySwitch.isTurnOnStillWanted(2)).toBe(true);
	});

	it("changes nothing for a true once it is on", () => {
		const viewOnlySwitch = createViewOnlySwitch();
		viewOnlySwitch.receive(true);

		expect(viewOnlySwitch.receive(true)).toEqual({ kind: "none" });
		expect(viewOnlySwitch.receive(true)).toEqual({ kind: "none" });
	});

	it("starts as off, so a first false is put on and a first true waits", () => {
		expect(createViewOnlySwitch().receive(false)).toEqual({ kind: "turn-off" });
		expect(createViewOnlySwitch().receive(true)).toEqual({
			kind: "wait-to-turn-on",
			waitId: 1,
		});
	});
});
