// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	REJECTED_CHECKED_DOC,
	checkedPlugin,
} from "../../__tests__/support/checkedPlugin";
import type { CanvasAction } from "../../reducer/CanvasActions";
import type { CanvasCapabilities } from "../../registries/CanvasRegistries";
import { createCanvasRegistries } from "../../registries/createCanvasRegistries";
import { useClipboardPaste } from "../useClipboardPaste";

/** A clipboard holding one embedded canvas whose document holds a refused `checked` object. */
const clipboardText = JSON.stringify({
	__type: "jiscribe-canvas-clipboard",
	version: 1,
	center: { x: 0, y: 0 },
	rootIds: ["c1"],
	objects: {
		c1: {
			id: "c1",
			type: "canvas",
			cx: 0,
			cy: 0,
			width: 320,
			height: 200,
			doc: { version: 1, root: [REJECTED_CHECKED_DOC] },
		},
	},
});

/** Mounts the hook for `capabilities`, pastes the clipboard above, and gives what it dispatched. */
const pasteWith = async (
	capabilities: CanvasCapabilities | undefined,
): Promise<CanvasAction["type"][]> => {
	vi.stubGlobal("navigator", {
		clipboard: { readText: () => Promise.resolve(clipboardText) },
	});
	const registries = createCanvasRegistries(capabilities);
	const dispatched: CanvasAction["type"][] = [];
	let handlePaste: (() => Promise<void>) | null = null;
	const Probe = () => {
		handlePaste = useClipboardPaste(
			null,
			(action) => {
				dispatched.push(action.type);
			},
			registries,
			capabilities,
		);
		return null;
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	await act(async () => {
		root.render(<Probe />);
	});
	await act(async () => {
		await handlePaste!();
	});
	act(() => {
		root.unmount();
	});
	return dispatched;
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("useClipboardPaste", () => {
	it("checks a pasted embedded document against the canvas's own plugins", async () => {
		expect(await pasteWith({ plugins: [checkedPlugin] })).toEqual([
			"CLOSE_CONTEXT_MENU",
		]);
	});

	it("passes a type the canvas has no plugin for as an opaque object", async () => {
		expect(await pasteWith(undefined)).toEqual(["PASTE"]);
	});
});
