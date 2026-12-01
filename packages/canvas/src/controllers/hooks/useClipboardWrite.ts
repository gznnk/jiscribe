import { useEffect } from "react";

import type { NotifyError } from "./useErrorNotification";
import type { InternalClipboard } from "../commands/selection/InternalClipboard";

/**
 * Custom hook that writes changes to the internal clipboard (Copy / Cut) to the OS clipboard:
 * copied objects as their JSON, copied parts as the text their kind's `copy` gave.
 *
 * Keeping this side effect outside Command.execute preserves the pure-function contract of commands.
 *
 * @param internalClipboard - current value of the Canvas internal clipboard; a new value is written once, null writes nothing
 * @param notifyError - error-toast notifier, called on each write failure
 */
export const useClipboardWrite = (
	internalClipboard: InternalClipboard | null,
	notifyError: NotifyError,
): void => {
	useEffect(() => {
		if (!internalClipboard) {
			return;
		}
		const text =
			internalClipboard.kind === "objects"
				? JSON.stringify(internalClipboard.data)
				: internalClipboard.content.text;
		navigator.clipboard.writeText(text).catch(() => {
			notifyError("clipboardWriteError");
		});
	}, [internalClipboard, notifyError]);
};
