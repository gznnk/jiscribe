import { memo } from "react";

import { LeaveCanvasButtonRoot } from "./LeaveCanvasButtonStyled";
import { useCanvasLocale } from "../../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import { resolveCommandLabel } from "../../../commands/CommandUtils";
import { LeaveCanvasCommand } from "../../../commands/view/LeaveCanvasCommand";
import { commandAction } from "../../../gestures/handlers/menu/utils/menuActions";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import { LeaveCanvasIcon } from "../../icons/LeaveCanvasIcon";

/**
 * The way back from an opened `canvas` object on a canvas whose host hides the
 * toolbar, where Escape would be the only one and a touch screen would have none.
 * Shown in preview as well. Draws nothing while the host left the command out.
 */
const LeaveCanvasButtonComponent: React.FC = () => {
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const command = useCanvasRegistries().command.get(LeaveCanvasCommand.id);
	if (command === undefined) {
		return null;
	}
	const label = resolveCommandLabel(command, messages, locale);
	return (
		<LeaveCanvasButtonRoot
			type="button"
			data-kind="menu"
			data-id="leave-canvas"
			data-action={commandAction(command.id)}
			aria-label={label}
			title={label}
		>
			<LeaveCanvasIcon />
		</LeaveCanvasButtonRoot>
	);
};

export const LeaveCanvasButton = memo(LeaveCanvasButtonComponent);
