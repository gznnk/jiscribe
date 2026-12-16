import { memo } from "react";

import type { BuiltinItemProps } from "./BuiltinItemProps";
import { useCanvasLocale } from "../../../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesTypes";
import { ALIGN_COMMAND_IDS } from "../../../../commands/arrange/align/AlignCommands";
import { DISTRIBUTE_COMMAND_IDS } from "../../../../commands/arrange/align/DistributeCommands";
import { resolveCommandLabel } from "../../../../commands/CommandUtils";
import { commandAction } from "../../../../gestures/handlers/menu/utils/menuActions";
import { useCommandState } from "../../../../hooks/useCommandState";
import { AlignObjectsBottomIcon } from "../../../icons/AlignObjectsBottomIcon";
import { AlignObjectsHorizontalCenterIcon } from "../../../icons/AlignObjectsHorizontalCenterIcon";
import { AlignObjectsLeftIcon } from "../../../icons/AlignObjectsLeftIcon";
import { AlignObjectsRightIcon } from "../../../icons/AlignObjectsRightIcon";
import { AlignObjectsTopIcon } from "../../../icons/AlignObjectsTopIcon";
import { AlignObjectsVerticalCenterIcon } from "../../../icons/AlignObjectsVerticalCenterIcon";
import { DistributeHorizontallyIcon } from "../../../icons/DistributeHorizontallyIcon";
import { DistributeVerticallyIcon } from "../../../icons/DistributeVerticallyIcon";
import {
	PropertyIconCommandButton,
	PropertyIconCommandGrid,
} from "../common/PropertyControlsStyled";
import { PropertyRow } from "../common/PropertyRow";

/**
 * Edge in px of each button's icon. The icons are drawn on a grid of this many
 * units, so any other size scales them off the pixels.
 */
const ALIGN_ICON_SIZE = 16;

type IconCommandButton = {
	commandId: string;
	Icon: React.ComponentType<{ width?: number; height?: number }>;
};

type IconCommandRow = {
	rowKey: string;
	readLabel: (messages: CanvasMessages) => string;
	buttons: readonly IconCommandButton[];
};

const ALIGN_ROWS: readonly IconCommandRow[] = [
	{
		rowKey: "align",
		readLabel: (messages) => messages.propertyPanelAlign,
		buttons: [
			{ commandId: ALIGN_COMMAND_IDS.left, Icon: AlignObjectsLeftIcon },
			{
				commandId: ALIGN_COMMAND_IDS.horizontalCenter,
				Icon: AlignObjectsHorizontalCenterIcon,
			},
			{ commandId: ALIGN_COMMAND_IDS.right, Icon: AlignObjectsRightIcon },
			{ commandId: ALIGN_COMMAND_IDS.top, Icon: AlignObjectsTopIcon },
			{
				commandId: ALIGN_COMMAND_IDS.verticalCenter,
				Icon: AlignObjectsVerticalCenterIcon,
			},
			{ commandId: ALIGN_COMMAND_IDS.bottom, Icon: AlignObjectsBottomIcon },
		],
	},
	{
		rowKey: "distribute",
		readLabel: (messages) => messages.propertyPanelDistribute,
		buttons: [
			{
				commandId: DISTRIBUTE_COMMAND_IDS.horizontal,
				Icon: DistributeHorizontallyIcon,
			},
			{
				commandId: DISTRIBUTE_COMMAND_IDS.vertical,
				Icon: DistributeVerticallyIcon,
			},
		],
	},
];

/** Columns of both rows, so the distribute buttons line up under the first align ones. */
const ALIGN_GRID_COLUMN_COUNT = Math.max(
	...ALIGN_ROWS.map(({ buttons }) => buttons.length),
);

/**
 * The align and distribute commands as icon buttons, a row each, named by the
 * command's label in the tooltip. Each is disabled while its command cannot run
 * on the selection rather than hidden; a command the canvas's `commands` leave
 * out gets no button, and a row left with none is not drawn.
 */
const AlignItemComponent: React.FC<Pick<BuiltinItemProps, "canvasState">> = ({
	canvasState,
}) => {
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const resolveCommand = useCommandState(canvasState);

	return ALIGN_ROWS.map((row) => {
		const buttons = row.buttons.flatMap((button) => {
			const resolved = resolveCommand(button.commandId);
			return resolved ? [{ ...button, resolved }] : [];
		});
		if (buttons.length === 0) {
			return null;
		}
		return (
			<PropertyRow key={row.rowKey} label={row.readLabel(messages)}>
				<PropertyIconCommandGrid columnCount={ALIGN_GRID_COLUMN_COUNT}>
					{buttons.map(({ commandId, Icon, resolved }) => {
						const commandLabel = resolveCommandLabel(
							resolved.command,
							messages,
							locale,
						);
						return (
							<PropertyIconCommandButton
								key={commandId}
								type="button"
								disabled={!resolved.enabled}
								title={commandLabel}
								aria-label={commandLabel}
								data-action={commandAction(commandId)}
							>
								<Icon width={ALIGN_ICON_SIZE} height={ALIGN_ICON_SIZE} />
							</PropertyIconCommandButton>
						);
					})}
				</PropertyIconCommandGrid>
			</PropertyRow>
		);
	});
};

export const AlignItem = memo(AlignItemComponent);
