// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { CanvasNotice } from "../../notices/CanvasNotice";
import { useCanvasNotices } from "../useCanvasNotices";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => root.unmount());
	});
});

const mountNotices = () => {
	const results: ReturnType<typeof useCanvasNotices>[] = [];
	const Probe = () => {
		results.push(useCanvasNotices());
		return null;
	};
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	act(() => {
		root.render(<Probe />);
	});
	return {
		/** One entry per render of the component the hook lives in. */
		results,
		latest: () => results[results.length - 1],
	};
};

const showHostNotice = (
	{ dispatchNotices }: ReturnType<typeof useCanvasNotices>,
	notice: CanvasNotice,
) => {
	dispatchNotices({ type: "SHOW", notice: { ...notice, source: "host" } });
};

describe("useCanvasNotices", () => {
	it("renders the component only for an action that changes something", () => {
		const { results, latest } = mountNotices();
		const notice = {
			id: "a",
			message: "text",
			lifetime: "untilCleared",
		} satisfies CanvasNotice;
		act(() => showHostNotice(latest(), notice));
		expect(latest().noticeEntries).toHaveLength(1);
		const renderCount = results.length;

		act(() => showHostNotice(latest(), { ...notice }));
		act(() => {
			latest().dispatchNotices({
				type: "CLEAR",
				address: { source: "host", id: "gone" },
			});
		});
		expect(results).toHaveLength(renderCount);
	});

	it("applies each of several actions sent in one go to the one before", () => {
		const { latest } = mountNotices();
		const { dispatchNotices } = latest();
		act(() => {
			showHostNotice(latest(), {
				id: "a",
				message: "text",
				lifetime: "untilCleared",
			});
			showHostNotice(latest(), {
				id: "b",
				message: "text",
				lifetime: "untilCleared",
			});
			dispatchNotices({
				type: "CLEAR",
				address: { source: "host", id: "a" },
			});
		});

		expect(latest().noticeEntries.map((entry) => entry.notice.id)).toEqual([
			"b",
		]);
		expect(latest().dispatchNotices).toBe(dispatchNotices);
	});

	it("notifies an error as a timed warning of the canvas's own, one per message", () => {
		const { latest } = mountNotices();
		act(() => {
			latest().notifyError("clipboardWriteError");
			latest().notifyError("exportImageError");
			latest().notifyError("clipboardWriteError");
		});

		expect(latest().noticeEntries.map((entry) => entry.notice)).toEqual(
			["clipboardWriteError", "exportImageError"].map((messageKey) => ({
				source: "engine",
				id: messageKey,
				messageKey,
				lifetime: "timed",
				severity: "warning",
			})),
		);
	});
});
