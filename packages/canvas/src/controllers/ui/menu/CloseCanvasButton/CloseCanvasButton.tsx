import { memo } from "react";

import { CloseCanvasButtonRoot } from "./CloseCanvasButtonStyled";
import { useCanvasLocale } from "../../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import { resolveCommandLabel } from "../../../commands/CommandUtils";
import { CloseCanvasCommand } from "../../../commands/view/CloseCanvasCommand";
import { commandAction } from "../../../gestures/handlers/menu/utils/menuActions";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import { CloseCanvasIcon } from "../../icons/CloseCanvasIcon";

/**
 * The way back from an opened `canvas` object on a canvas whose host hides the
 * toolbar, where Escape would be the only one and a touch screen would have none.
 * Shown in preview as well. Draws nothing while the host left the command out.
 */
const CloseCanvasButtonComponent: React.FC = () => {
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const command = useCanvasRegistries().command.get(CloseCanvasCommand.id);
	if (command === undefined) {
		return null;
	}
	const label = resolveCommandLabel(command, messages, locale);
	return (
		<CloseCanvasButtonRoot
			type="button"
			data-kind="menu"
			data-id="close-canvas"
			data-action={commandAction(command.id)}
			aria-label={label}
			title={label}
		>
			<CloseCanvasIcon />
		</CloseCanvasButtonRoot>
	);
};

export const CloseCanvasButton = memo(CloseCanvasButtonComponent);
