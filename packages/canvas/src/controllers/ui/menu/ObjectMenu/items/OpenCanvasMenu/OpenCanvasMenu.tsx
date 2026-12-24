import { memo } from "react";

import { useCanvasLocale } from "../../../../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { resolveCommandLabel } from "../../../../../commands/CommandUtils";
import { OpenCanvasCommand } from "../../../../../commands/view/OpenCanvasCommand";
import { commandAction } from "../../../../../gestures/handlers/menu/utils/menuActions";
import { useCommandState } from "../../../../../hooks/useCommandState";
import { OpenCanvasIcon } from "../../../../icons/OpenCanvasIcon";
import {
	ObjectMenuButton,
	ObjectMenuItemPositioner,
} from "../../ObjectMenuStyled";

type OpenCanvasMenuProps = {
	canvasState: CanvasControllerState;
};

/**
 * Opens the selected `canvas` object, as a double-click on it does: the way in that
 * can be seen, and that a touch screen can be asked for. Draws nothing while the
 * host left the command out.
 */
const OpenCanvasMenuComponent: React.FC<OpenCanvasMenuProps> = ({
	canvasState,
}) => {
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const resolved = useCommandState(canvasState)(OpenCanvasCommand.id);
	if (!resolved) {
		return null;
	}
	return (
		<ObjectMenuItemPositioner>
			<ObjectMenuButton
				disabled={!resolved.enabled}
				data-action={commandAction(OpenCanvasCommand.id)}
			>
				<OpenCanvasIcon
					title={resolveCommandLabel(resolved.command, messages, locale)}
				/>
			</ObjectMenuButton>
		</ObjectMenuItemPositioner>
	);
};

export const OpenCanvasMenu = memo(OpenCanvasMenuComponent);
