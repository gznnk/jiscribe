import { useCallback, useEffect, useRef } from "react";

import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { CanvasProps } from "../CanvasProps";
import type { FileScreenKind } from "../utils/resolveFileScreenKind";

/**
 * Passes the selection on to the host, and tells it that nothing is selected when the
 * screen changes while something was: a screen just mounted does not report the empty
 * selection it starts with (useNotifySelectionChange).
 *
 * @param kind - The screen in sight
 * @param onSelectionChange - The host's callback
 * @returns The callback for the screen in sight; the same function between renders
 */
export const useSelectionReport = (
	kind: FileScreenKind,
	onSelectionChange: CanvasProps["onSelectionChange"],
): ((selectedIds: string[]) => void) => {
	const onSelectionChangeRef = useLatestRef(onSelectionChange);
	const isSelectionReportedRef = useRef(false);

	const reportSelection = useCallback(
		(selectedIds: string[]) => {
			isSelectionReportedRef.current = selectedIds.length > 0;
			onSelectionChangeRef.current?.(selectedIds);
		},
		[onSelectionChangeRef],
	);

	useEffect(() => {
		if (isSelectionReportedRef.current) {
			reportSelection([]);
		}
	}, [kind, reportSelection]);

	return reportSelection;
};
