import { useLayoutEffect, useRef } from "react";

import type { CanvasProps } from "../CanvasProps";
import type { FileScreenKind } from "../utils/resolveFileScreenKind";

type OnCommit = NonNullable<CanvasProps["onCommit"]>;

/**
 * Gates `onCommit` so that only the screen in sight gets through to the host.
 *
 * A canvas delivers the save it still holds back as it unmounts (useNotifySaveRequest).
 * When it unmounts because the document changed to a page of text, or the other way
 * round, that save is of the document before it, and would overwrite the one that came.
 *
 * @param kind - The screen this render mounts
 * @param onCommit - The host's callback
 * @returns The callback for that screen, which passes nothing on once another kind is
 *   in sight; undefined when the host passes none
 */
export const useShownScreenCommit = (
	kind: FileScreenKind,
	onCommit: OnCommit | undefined,
): OnCommit | undefined => {
	// Written in a layout effect: the leaving screen delivers from the cleanup of a
	// passive one, which runs ahead of the passive effects useLatestRef writes in.
	const shownKindRef = useRef(kind);
	useLayoutEffect(() => {
		shownKindRef.current = kind;
	}, [kind]);

	return (
		onCommit &&
		((doc, saveNonce, commitInfo) => {
			if (shownKindRef.current === kind) {
				onCommit(doc, saveNonce, commitInfo);
			}
		})
	);
};
