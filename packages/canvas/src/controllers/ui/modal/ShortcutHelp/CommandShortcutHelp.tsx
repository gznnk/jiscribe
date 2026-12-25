import { useMemo } from "react";

import { buildCommandShortcutGroups } from "./buildCommandShortcutGroups";
import { ShortcutHelpModal } from "./ShortcutHelpModal";
import { useCanvasLocale } from "../../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";

type CommandShortcutHelpProps = {
	onClose: () => void;
};

/** The shortcut help of a canvas: the registered commands that have a shortcut. */
export const CommandShortcutHelp: React.FC<CommandShortcutHelpProps> = ({
	onClose,
}) => {
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const { command: commandRegistry } = useCanvasRegistries();
	const groups = useMemo(
		() => buildCommandShortcutGroups(messages, locale, commandRegistry),
		[messages, locale, commandRegistry],
	);

	return <ShortcutHelpModal groups={groups} onClose={onClose} />;
};
