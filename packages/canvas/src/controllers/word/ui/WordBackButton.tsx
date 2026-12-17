// PROTOTYPE (word mode): the way back to the page from a figure's own canvas, an
// icon button of the toolbar's look, for a `slot` item beside undo / redo.
import { memo } from "react";

import { ChevronLeftIcon } from "../../ui/icons/ChevronLeftIcon";
import { ToolbarIconButton } from "../../ui/menu/Toolbar/ToolbarStyled";

type WordBackButtonProps = {
	onBack: () => void;
};

const WordBackButtonComponent = ({ onBack }: WordBackButtonProps) => (
	<ToolbarIconButton
		type="button"
		title="文書に戻る"
		aria-label="文書に戻る"
		data-testid="word-back"
		onClick={onBack}
	>
		<ChevronLeftIcon />
	</ToolbarIconButton>
);

/** PROTOTYPE (word mode): back to the page, for a `slot` item of the canvas toolbar. */
export const WordBackButton = memo(WordBackButtonComponent);
