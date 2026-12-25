import { createContext, useContext } from "react";

import { defaultCanvasMessages } from "./CanvasMessages";
import type { CanvasMessages } from "./CanvasMessagesTypes";

/**
 * Context that distributes the merged UI messages to descendant components.
 *
 * CanvasScreen.tsx provides the dictionary CanvasFile.tsx resolved with
 * `resolveCanvasMessages(props.locale, props.messages)`. The default value is
 * the English defaults, so components render correctly outside a Provider (e.g.
 * in unit tests).
 */
export const CanvasMessagesContext = createContext<CanvasMessages>(
	defaultCanvasMessages,
);

/** Retrieves the current UI messages. */
export function useCanvasMessages(): CanvasMessages {
	return useContext(CanvasMessagesContext);
}
