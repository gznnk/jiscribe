import { type Dispatch, useCallback, useRef, useState } from "react";

import type { CanvasMessageStrings } from "../../foundation/i18n/CanvasMessagesTypes";
import {
	EMPTY_NOTICES_STATE,
	type NoticeEntry,
	type NoticesAction,
	noticesReducer,
} from "../notices/noticesReducer";

/** Shows the user that something they asked for failed, named by its message key. */
export type NotifyError = (messageKey: keyof CanvasMessageStrings) => void;

type UseCanvasNoticesResult = {
	/** Every notice the canvas holds, minimized and dismissed ones included. */
	noticeEntries: readonly NoticeEntry[];
	/** Referentially stable. An action that changes nothing renders nothing. */
	dispatchNotices: Dispatch<NoticesAction>;
	/** Referentially stable. Repeating a message starts its notice over. */
	notifyError: NotifyError;
};

/**
 * Owns the notices shown over the canvas, the host's (useNoticesHandle) and the
 * canvas's own alike. Kept out of the canvas reducer: a notice is neither document
 * nor interaction state, so undo, external sync and saving never see it.
 *
 * Held by the Canvas component, above the screen it mounts, so that a notice outlives a
 * change of the document from a drawing to a page of text or back. The entries reach that
 * screen as a prop rather than from a store beside it: a notice taken down may have held
 * the focus, and useCanvasFocusScope takes it back only on a render of the component
 * calling it (CanvasFile, PageScreen).
 */
export const useCanvasNotices = (): UseCanvasNoticesResult => {
	const [noticesState, setNoticesState] = useState(EMPTY_NOTICES_STATE);
	// The state the next action applies to. Reduced here rather than in useReducer,
	// which renders the component before it finds that nothing changed.
	const latestNoticesStateRef = useRef(noticesState);

	const dispatchNotices = useCallback<Dispatch<NoticesAction>>((action) => {
		const nextState = noticesReducer(latestNoticesStateRef.current, action);
		if (nextState === latestNoticesStateRef.current) {
			return;
		}
		latestNoticesStateRef.current = nextState;
		setNoticesState(nextState);
	}, []);

	const notifyError = useCallback<NotifyError>(
		(messageKey) => {
			dispatchNotices({
				type: "SHOW",
				notice: {
					source: "engine",
					id: messageKey,
					messageKey,
					lifetime: "timed",
					severity: "warning",
				},
			});
		},
		[dispatchNotices],
	);

	return {
		noticeEntries: noticesState.entries,
		dispatchNotices,
		notifyError,
	};
};
