import { memo, useRef } from "react";

import { RoutingMenuRow } from "./RoutingMenuStyled";
import { listRoutingOptions, ROUTING_OPTION_DETAILS } from "./routingOptions";
import { useCanvasMessages } from "../../../../../../foundation/i18n/CanvasMessagesContext";
import {
	commandAction,
	toggleAction,
} from "../../../../../gestures/handlers/menu/utils/menuActions";
import { getSelectedDrawnRouting } from "../../../../../selection/readers/getSelectedDrawnRouting";
import { ObjectMenuDropdownPanel } from "../../common/ObjectMenuDropdownPanel";
import { useSubmenuPosition } from "../../hooks/useSubmenuPosition";
import {
	ObjectMenuItemPositioner,
	ObjectMenuButton,
} from "../../ObjectMenuStyled";
import type { ObjectMenuItemProps } from "../../ObjectMenuTypes";

const SECTION_ID = "connector-routing";

/**
 * Menu item for a connector's line shape (the options in routingOptions).
 * The button on the bar shows the drawn shape's icon, and clicking it expands the options in a
 * horizontal row. Each option fires `command:setRouting*`, delegating to SetConnectorRoutingCommand.
 *
 * Only the shape lives here. Dropping the vertices a segment drag left behind is an action rather
 * than a mode, so it sits in the context menu and the properties sidebar
 * (ResetConnectorRouteCommand) instead of alongside buttons that show which shape is active.
 *
 * A self-loop is offered only the right-angled shapes (listRoutingOptions), and the one lit is the
 * shape it is drawn with (getSelectedDrawnRouting).
 */
const RoutingMenuComponent: React.FC<ObjectMenuItemProps> = ({
	objects,
	selection,
	openSectionId,
}) => {
	const messages = useCanvasMessages();
	const menuItemRef = useRef<HTMLDivElement>(null);
	const isOpen = openSectionId === SECTION_ID;
	const currentRouting = getSelectedDrawnRouting({ objects, selection });
	const options = listRoutingOptions({ objects, selection });
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		menuItemRef,
		isOpen,
	);

	const CurrentIcon = ROUTING_OPTION_DETAILS[currentRouting].Icon;

	return (
		<ObjectMenuItemPositioner ref={menuItemRef}>
			<ObjectMenuButton
				isActive={isOpen}
				data-action={toggleAction(SECTION_ID)}
				title={messages.menuConnectorRouting}
			>
				<CurrentIcon title={messages.menuConnectorRouting} />
			</ObjectMenuButton>
			{isOpen && (
				<ObjectMenuDropdownPanel
					ref={submenuRef}
					placement={placement}
					offsetX={offsetX}
				>
					<RoutingMenuRow>
						{options.map(({ routing, commandId, messageKey, Icon }) => (
							<ObjectMenuButton
								key={routing}
								isActive={routing === currentRouting}
								data-action={commandAction(commandId)}
								title={messages[messageKey]}
							>
								<Icon title={messages[messageKey]} />
							</ObjectMenuButton>
						))}
					</RoutingMenuRow>
				</ObjectMenuDropdownPanel>
			)}
		</ObjectMenuItemPositioner>
	);
};

export const RoutingMenu = memo(RoutingMenuComponent);
