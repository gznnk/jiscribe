import { memo } from "react";

import {
	PreviewExitButtonFace,
	PreviewExitButtonRoot,
} from "./PreviewExitButtonStyled";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import { TogglePreviewCommand } from "../../../commands/view/TogglePreviewCommand";
import { commandAction } from "../../../gestures/handlers/menu/utils/menuActions";
import { PreviewIcon } from "../../icons/PreviewIcon";

/**
 * The way out of the preview the toolbar's toggle entered: the same
 * `togglePreview` command as the toggle, as the only control on screen. It is
 * labelled after what a press does, so it carries no `aria-pressed`. Canvas
 * mounts it only while the toggle holds the canvas in preview and the host's
 * bar offers the toggle (see isPreviewToggleInBar); the host's `viewOnly`
 * preview has no exit.
 *
 * The button is its own `preview-exit` menu target, so a press on it is taken
 * by ToolbarHandler rather than panning, as on the toolbar. Like the toolbar's
 * buttons it answers the pointer only; Escape is the keyboard's way out
 * (useExitPreviewOnEscape).
 */
const PreviewExitButtonComponent: React.FC = () => {
	const messages = useCanvasMessages();
	return (
		<PreviewExitButtonRoot
			type="button"
			data-kind="menu"
			data-id="preview-exit"
			data-action={commandAction(TogglePreviewCommand.id)}
			aria-label={messages.previewExit}
			title={messages.previewExit}
		>
			<PreviewExitButtonFace>
				<PreviewIcon />
			</PreviewExitButtonFace>
		</PreviewExitButtonRoot>
	);
};

export const PreviewExitButton = memo(PreviewExitButtonComponent);
