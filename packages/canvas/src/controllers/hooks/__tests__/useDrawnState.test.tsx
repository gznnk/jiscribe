// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../CanvasTypes";
import { useDrawnState } from "../useDrawnState";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

/** States told apart by identity alone, which is all the hook looks at. */
const createState = (): CanvasControllerState =>
	({}) as unknown as CanvasControllerState;

/** Renders the hook, answering what each render returned. */
const renderDrawnState = () => {
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	let drawnState: CanvasControllerState | null = null;
	const Probe = ({
		state,
		isHeld,
	}: {
		state: CanvasControllerState;
		isHeld: boolean;
	}) => {
		drawnState = useDrawnState(state, isHeld);
		return null;
	};
	return (state: CanvasControllerState, isHeld: boolean) => {
		act(() => {
			root.render(<Probe state={state} isHeld={isHeld} />);
		});
		return drawnState;
	};
};

describe("useDrawnState", () => {
	it("follows the live state while the screen is in sight", () => {
		const render = renderDrawnState();
		const first = createState();
		const second = createState();
		expect(render(first, false)).toBe(first);
		expect(render(second, false)).toBe(second);
	});

	it("keeps the state the screen went out of sight with, through every later one", () => {
		const render = renderDrawnState();
		render(createState(), false);
		const asHidden = createState();
		expect(render(asHidden, true)).toBe(asHidden);
		expect(render(createState(), true)).toBe(asHidden);
		expect(render(createState(), true)).toBe(asHidden);
	});

	it("draws the live state again on the render that ends the hold, and holds anew after it", () => {
		const render = renderDrawnState();
		render(createState(), true);
		const live = createState();
		expect(render(live, false)).toBe(live);
		const nextHidden = createState();
		expect(render(nextHidden, true)).toBe(nextHidden);
		expect(render(createState(), true)).toBe(nextHidden);
	});
});
