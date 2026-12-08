import { isOrthogonalRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";

import type { CanvasMessageStrings } from "../../../../../../foundation/i18n/CanvasMessagesTypes";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { isSelectedConnectorSelfLoop } from "../../../../../utils/isSelectedConnectorSelfLoop";
import { CurvedConnectorIcon } from "../../../../icons/CurvedConnectorIcon";
import { OrthogonalConnectorIcon } from "../../../../icons/OrthogonalConnectorIcon";
import { OrthogonalRoundedConnectorIcon } from "../../../../icons/OrthogonalRoundedConnectorIcon";
import { StraightConnectorIcon } from "../../../../icons/StraightConnectorIcon";
import { StraightRoundedConnectorIcon } from "../../../../icons/StraightRoundedConnectorIcon";

type RoutingIconComponent = React.FC<{
	width?: number;
	height?: number;
	fill?: string;
	title?: string;
}>;

/** One line shape the routing UI (RoutingMenu, ConnectorRoutingItem) offers. */
export type RoutingOption = {
	routing: ConnectorRouting;
	/** The registered id of the SetConnectorRoutingCommand that writes `routing`. */
	commandId: string;
	messageKey: keyof CanvasMessageStrings;
	Icon: RoutingIconComponent;
};

/**
 * What the UI shows for each line shape, keyed by the shape so that a routing value added to the
 * model without an entry here fails to compile. The key order is the order shown; orthogonal comes
 * first, being the default when routing is omitted.
 */
export const ROUTING_OPTION_DETAILS: Record<
	ConnectorRouting,
	Omit<RoutingOption, "routing">
> = {
	orthogonal: {
		commandId: "setRoutingOrthogonal",
		messageKey: "menuRoutingOrthogonal",
		Icon: OrthogonalConnectorIcon,
	},
	orthogonalRounded: {
		commandId: "setRoutingOrthogonalRounded",
		messageKey: "menuRoutingOrthogonalRounded",
		Icon: OrthogonalRoundedConnectorIcon,
	},
	straight: {
		commandId: "setRoutingStraight",
		messageKey: "menuRoutingStraight",
		Icon: StraightConnectorIcon,
	},
	straightRounded: {
		commandId: "setRoutingStraightRounded",
		messageKey: "menuRoutingStraightRounded",
		Icon: StraightRoundedConnectorIcon,
	},
	curved: {
		commandId: "setRoutingCurved",
		messageKey: "menuRoutingCurved",
		Icon: CurvedConnectorIcon,
	},
};

/** Every line shape, in the order shown. */
const ROUTING_OPTIONS: readonly RoutingOption[] = (
	Object.keys(ROUTING_OPTION_DETAILS) as ConnectorRouting[]
).map((routing) => ({ routing, ...ROUTING_OPTION_DETAILS[routing] }));

const RIGHT_ANGLED_ROUTING_OPTIONS = ROUTING_OPTIONS.filter(({ routing }) =>
	isOrthogonalRouting(routing),
);

/**
 * The line shapes to offer for the selection: a self-loop, which breaks down as a straight line,
 * gets only the right-angled ones.
 *
 * @param selection - The selection and the objects it names
 */
export const listRoutingOptions = (
	selection: Pick<CanvasControllerState, "selection" | "objects">,
): readonly RoutingOption[] =>
	isSelectedConnectorSelfLoop(selection)
		? RIGHT_ANGLED_ROUTING_OPTIONS
		: ROUTING_OPTIONS;
