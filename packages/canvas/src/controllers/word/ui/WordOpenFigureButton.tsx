// PROTOTYPE (word mode): the ObjectMenu item that opens the selected figure on a
// canvas of its own. The page does the opening: it registers
// `__jiscribeWordOpenFigure` on the window.
import { memo } from "react";

import { OpenReferenceIcon } from "../../ui/icons/OpenReferenceIcon";
import {
	ObjectMenuButton,
	ObjectMenuItemPositioner,
} from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import type { ObjectMenuItemProps } from "../../ui/menu/ObjectMenu/ObjectMenuTypes";
import { findEnclosingFigureId, openWordFigure } from "../wordFigureEdit";

const WordOpenFigureButtonComponent: React.FC<ObjectMenuItemProps> = ({
	objects,
	selection,
}) => {
	const figureId = findEnclosingFigureId(objects, selection.objectIds[0]);
	return (
		<ObjectMenuItemPositioner>
			<ObjectMenuButton
				type="button"
				data-gesture="none"
				data-testid="word-open-figure"
				aria-label="canvas で開く"
				title="canvas で開く"
				onClick={() => figureId !== null && openWordFigure(figureId)}
			>
				<OpenReferenceIcon title="canvas で開く" />
			</ObjectMenuButton>
		</ObjectMenuItemPositioner>
	);
};

export const WordOpenFigureButton = memo(WordOpenFigureButtonComponent);
