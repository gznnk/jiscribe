import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

import { HelpFocusTarget } from "./PageControlsStyled";
import { buildPageShortcutGroups } from "./utils/buildPageShortcutGroups";
import { ignoreRestOfPress } from "./utils/ignoreRestOfPress";
import { useCanvasLocale } from "../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../foundation/i18n/CanvasMessagesContext";
import { ShortcutHelpModal } from "../../ui/modal/ShortcutHelp/ShortcutHelpModal";

type PageShortcutHelpProps = { onClose: () => void };

/**
 * The shortcut help of a page. It holds the focus while it is open: left in the text, the
 * keys meant for the help would act on what is selected there.
 */
export const PageShortcutHelp: React.FC<PageShortcutHelpProps> = ({
	onClose,
}) => {
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const groups = useMemo(
		() => buildPageShortcutGroups(messages, locale),
		[messages, locale],
	);
	const focusTargetRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		focusTargetRef.current?.focus({ preventScroll: true });
	}, []);

	const handleClose = useCallback(() => {
		ignoreRestOfPress();
		onClose();
	}, [onClose]);

	return (
		<HelpFocusTarget ref={focusTargetRef} tabIndex={-1}>
			<ShortcutHelpModal groups={groups} onClose={handleClose} />
		</HelpFocusTarget>
	);
};
