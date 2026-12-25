// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import type { NoticesAction } from "../../notices/noticesReducer";
import type { CanvasNoticesHandle } from "../useNoticesHandle";
import { useNoticesHandle } from "../useNoticesHandle";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe("useNoticesHandle", () => {
	it("sends the host's notices under the host's name, as one handle for the canvas's lifetime", () => {
		const dispatchNotices = vi.fn<(action: NoticesAction) => void>();
		const handles: CanvasNoticesHandle[] = [];
		const Probe = () => {
			handles.push(useNoticesHandle(dispatchNotices));
			return null;
		};
		const root = createRoot(document.createElement("div"));
		act(() => root.render(<Probe />));
		act(() => root.render(<Probe />));
		expect(handles.length).toBeGreaterThan(1);
		expect(new Set(handles).size).toBe(1);

		handles[0].show({ id: "a", message: "text", lifetime: "untilCleared" });
		handles[0].clear("a");
		expect(dispatchNotices.mock.calls).toEqual([
			[
				{
					type: "SHOW",
					notice: {
						source: "host",
						id: "a",
						message: "text",
						lifetime: "untilCleared",
					},
				},
			],
			[{ type: "CLEAR", address: { source: "host", id: "a" } }],
		]);
		act(() => root.unmount());
	});
});
