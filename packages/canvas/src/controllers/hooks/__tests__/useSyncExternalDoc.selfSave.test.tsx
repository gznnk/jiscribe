// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { CanvasAction } from "../../reducer/CanvasActions";
import { createInitialControllerState } from "../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { useSyncExternalDoc } from "../useSyncExternalDoc";
import { createSelfSaveNonceTracker } from "../utils/createSelfSaveNonceTracker";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const registries = createTestRegistries();

const docWithRectAt = (x: number): CanvasDoc =>
	({
		version: 1,
		root: [{ id: "rect-1", type: "rect", x, y: 0, width: 10, height: 10 }],
	}) as unknown as CanvasDoc;

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

it("ignores a save of its own coming back after the canvas moved on, and syncs a doc under any other nonce", () => {
	const dispatch = vi.fn<(action: CanvasAction) => void>();
	const resetGestureState = vi.fn();
	const selfSaveNonceTracker = createSelfSaveNonceTracker();
	const canvasState = createInitialControllerState(
		docWithRectAt(0),
		registries,
	);
	const Probe = ({
		doc,
		syncNonce,
	}: {
		doc: CanvasDoc;
		syncNonce?: string;
	}) => {
		useSyncExternalDoc({
			canvasDoc: doc,
			syncNonce,
			docLoadId: "file-a",
			canvasState,
			dispatch,
			resetGestureState,
			selfSaveNonceTracker,
			registries,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	act(() => root.render(<Probe doc={docWithRectAt(0)} />));

	selfSaveNonceTracker.register("nonce-own");
	act(() =>
		root.render(<Probe doc={docWithRectAt(50)} syncNonce="nonce-own" />),
	);
	expect(resetGestureState).not.toHaveBeenCalled();
	expect(dispatch).not.toHaveBeenCalled();

	act(() =>
		root.render(<Probe doc={docWithRectAt(100)} syncNonce="nonce-other" />),
	);
	expect(resetGestureState).toHaveBeenCalledTimes(1);
	expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
		"SYNC_EXTERNAL",
	]);
});
