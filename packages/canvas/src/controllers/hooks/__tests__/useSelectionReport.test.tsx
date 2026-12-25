// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import type { FileScreenKind } from "../../utils/resolveFileScreenKind";
import { useSelectionReport } from "../useSelectionReport";

/** When the host hears that nothing is selected any more, the screen having changed. */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const renderHook = () => {
	const onSelectionChange = vi.fn<(selectedIds: string[]) => void>();
	let reportSelection!: (selectedIds: string[]) => void;
	const Probe = ({ kind }: { kind: FileScreenKind }) => {
		reportSelection = useSelectionReport(kind, (selectedIds) => {
			onSelectionChange(selectedIds);
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const rerender = (kind: FileScreenKind) => {
		act(() => {
			root.render(<Probe kind={kind} />);
		});
	};
	rerender("canvas");
	return {
		onSelectionChange,
		rerender,
		select: (...ids: string[]) => {
			reportSelection(ids);
		},
		readReportSelection: () => reportSelection,
	};
};

describe("useSelectionReport", () => {
	it("passes each selection on", () => {
		const hook = renderHook();
		hook.select("a", "b");
		hook.select();
		expect(hook.onSelectionChange.mock.calls).toEqual([[["a", "b"]], [[]]]);
	});

	it("reports an empty selection once when the screen changes with something selected", () => {
		const hook = renderHook();
		hook.select("a");
		hook.rerender("page");
		expect(hook.onSelectionChange.mock.calls).toEqual([[["a"]], [[]]]);

		hook.rerender("canvas");
		expect(hook.onSelectionChange).toHaveBeenCalledTimes(2);
	});

	it("reports nothing when the screen changes with nothing selected", () => {
		const hook = renderHook();
		hook.rerender("page");
		expect(hook.onSelectionChange).not.toHaveBeenCalled();

		hook.select("a");
		hook.select();
		hook.onSelectionChange.mockClear();
		hook.rerender("canvas");
		expect(hook.onSelectionChange).not.toHaveBeenCalled();
	});

	it("gives the screen the same function between renders", () => {
		const hook = renderHook();
		const reportSelection = hook.readReportSelection();
		hook.rerender("page");
		expect(hook.readReportSelection()).toBe(reportSelection);
	});
});
