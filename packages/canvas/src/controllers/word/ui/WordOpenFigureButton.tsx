// PROTOTYPE (word mode): the ObjectMenu item that opens the selected figure on a
// canvas of its own. The page does the opening: it registers
// `__jiscribeWordOpenFigure` on the window.
import styled from "@emotion/styled";
import { memo } from "react";

import { theme } from "../../../foundation/theme/themeTokens";
import { OpenReferenceIcon } from "../../ui/icons/OpenReferenceIcon";
import { ObjectMenuButton } from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import type { ObjectMenuItemProps } from "../../ui/menu/ObjectMenu/ObjectMenuTypes";
import { findEnclosingFigureId, openWordFigure } from "../wordFigureEdit";

/** The menu's icon button widened to carry its label. */
const LabeledButton = styled(ObjectMenuButton)`
	width: auto;
	padding: 0 10px 0 6px;
	gap: 6px;
	font-size: 13px;
	color: ${theme.foreground};
	white-space: nowrap;
`;

const WordOpenFigureButtonComponent: React.FC<ObjectMenuItemProps> = ({
	objects,
	selection,
}) => {
	const figureId = findEnclosingFigureId(objects, selection.objectIds[0]);
	return (
		<LabeledButton
			type="button"
			data-gesture="none"
			data-testid="word-open-figure"
			title="この図を canvas で開いて編集する"
			onClick={() => figureId !== null && openWordFigure(figureId)}
		>
			<OpenReferenceIcon width={20} height={20} title="canvas で開く" />
			canvas で開く
		</LabeledButton>
	);
};

export const WordOpenFigureButton = memo(WordOpenFigureButtonComponent);
