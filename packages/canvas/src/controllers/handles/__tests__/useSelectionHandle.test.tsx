// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../CanvasTypes";
import { twoRectsWithConnectorDoc } from "../../commands/__tests__/support/fixtures";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../reducer/CanvasActions";
import {
	type CanvasSelectionHandle,
	useSelectionHandle,
} from "../useSelectionHandle";

/**
 * What `select` reports back has to match what SET_SELECTION applies, the
 * refusal in preview included.
 */

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

const mountHandle = (canvasState: CanvasControllerState) => {
	const dispatch = vi.fn<(action: CanvasAction) => void>();
	let returned: CanvasSelectionHandle | null = null;
	const Probe = () => {
		returned = useSelectionHandle(dispatch, canvasState);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	act(() => {
		root.render(<Probe />);
	});
	if (returned === null) {
		throw new Error("the probe did not render");
	}
	return { dispatch, handle: returned as CanvasSelectionHandle };
};

describe("useSelectionHandle", () => {
	it("reports the ids it selects while editing", () => {
		const { handle } = mountHandle(createTestState(twoRectsWithConnectorDoc));

		expect(handle.select(["rect-1", "missing"])).toEqual({
			selectedIds: ["rect-1"],
			ignoredIds: ["missing"],
		});
	});

	it("reports every requested id as dropped in preview", () => {
		const { handle } = mountHandle(
			createTestState(twoRectsWithConnectorDoc, { previewOwner: "host" }),
		);

		expect(handle.select(["rect-1", "rect-1", "missing"])).toEqual({
			selectedIds: [],
			ignoredIds: ["rect-1", "missing"],
		});
	});
});
