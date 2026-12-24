import { memo } from "react";

import { useCanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesContext";
import { commandAction } from "../../../../gestures/handlers/menu/utils/menuActions";
import { getSelectedDrawnRouting } from "../../../../selection/readers/getSelectedDrawnRouting";
import { listRoutingOptions } from "../../ObjectMenu/items/RoutingMenu/routingOptions";
import { PropertyRow } from "../common/PropertyRow";
import { PropertySegmentedControl } from "../common/PropertySegmentedControl";
import type { PropertyPanelItemProps } from "../PropertyPanelTypes";

/**
 * The shape of the selected connector's line. The sidebar twin of the
 * ObjectMenu's RoutingMenu, offering the same options (listRoutingOptions) and
 * writing through the same commands (SetConnectorRoutingCommand) rather than a
 * property, since the command is what redraws the route.
 *
 * A self-loop is offered only the right-angled shapes — switching it to
 * straight would collapse the loop — and the segment lit is the shape it is
 * drawn with (getSelectedDrawnRouting).
 */
const ConnectorRoutingItemComponent: React.FC<PropertyPanelItemProps> = ({
	objects,
	selection,
}) => {
	const messages = useCanvasMessages();
	const drawnRouting = getSelectedDrawnRouting({ objects, selection });

	return (
		<PropertyRow label={messages.propertyPanelRowRouting}>
			<PropertySegmentedControl
				options={listRoutingOptions({ objects, selection }).map(
					({ routing, commandId, messageKey, Icon }) => ({
						id: routing,
						action: commandAction(commandId),
						title: messages[messageKey],
						content: <Icon title={messages[messageKey]} />,
						isActive: routing === drawnRouting,
					}),
				)}
			/>
		</PropertyRow>
	);
};

export const ConnectorRoutingItem = memo(ConnectorRoutingItemComponent);
