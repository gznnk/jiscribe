import { isFreeEndpointRef } from "@jiscribe/doc/model/objects/types/EndpointRef";
import { isConnectorDrawnOrthogonal } from "@jiscribe/doc/rules/connector/isConnectorDrawnOrthogonal";
import { isConnectorDrawnRounded } from "@jiscribe/doc/rules/connector/isConnectorDrawnRounded";
import { memo, useMemo } from "react";

import { useResolvedConnectorPoints } from "./hooks/useResolvedConnectorPoints";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import {
	hasConnectorLabelText,
	readConnectorLabel,
	type ConnectorState,
} from "../../../states/objects/connector/ConnectorState";
import {
	Connector,
	ConnectorSegmentMoveHitAreas,
	ConnectorSegmentSlideHitAreas,
} from "../../objects/connector/Connector";
import { ConnectorLabel } from "../../objects/connector/ConnectorLabel";
import { calcConnectorLabelAnchor } from "../../objects/connector/geometry/label/calcConnectorLabelAnchor";

/** Renders a connector along with its optional static label. */
type ConnectorRendererProps = {
	connectorState: ConnectorState;
	/** Owner shape of the source endpoint. null if unreferenced (free endpoint) or not found. */
	sourceObj: ObjectState | null;
	/** Owner shape of the target endpoint. null if unreferenced (free endpoint) or not found. */
	targetObj: ObjectState | null;
	disablePointerEvents?: boolean;
	/**
	 * Whether this connector's label is open in the editor: its box is then
	 * drawn under the editor even while its text is empty, `connectorState`
	 * carrying the draft text and placement (graftTextEditDraft). Default false.
	 */
	isLabelEditing?: boolean;
};

const ConnectorRendererComponent: React.FC<ConnectorRendererProps> = ({
	connectorState,
	sourceObj,
	targetObj,
	disablePointerEvents = false,
	isLabelEditing = false,
}) => {
	const resolved = useResolvedConnectorPoints(
		connectorState,
		sourceObj,
		targetObj,
	);

	const label = readConnectorLabel(connectorState);
	const { position: labelPosition, offset: labelOffset } = label;
	const hasLabelText = hasConnectorLabelText(connectorState);
	// Memoized so the anchor Point keeps its identity across unrelated re-renders
	// and does not break ConnectorLabel's memo. Keyed on the placement values,
	// the slot being rebuilt on every keystroke.
	const labelAnchor = useMemo(
		() =>
			resolved && (hasLabelText || isLabelEditing)
				? calcConnectorLabelAnchor(
						resolved.drawnPoints,
						labelPosition,
						labelOffset,
					)
				: null,
		[resolved, hasLabelText, labelPosition, labelOffset, isLabelEditing],
	);

	// Skip rendering if endpoints cannot be resolved
	if (!resolved) {
		return null;
	}

	return (
		<>
			<Connector
				id={connectorState.id}
				points={resolved.drawnPoints}
				stroke={connectorState.stroke}
				strokeWidth={connectorState.strokeWidth}
				strokeDashType={connectorState.strokeDashType}
				strokeOpacity={connectorState.strokeOpacity}
				startArrow={connectorState.startArrow}
				endArrow={connectorState.endArrow}
				arrowScale={connectorState.arrowScale}
				roundedCorners={isConnectorDrawnRounded(connectorState)}
				curveSpans={resolved.curve?.spans}
				disablePointerEvents={disablePointerEvents}
			/>
			{/* Drawn between the line and the label, so the label keeps the pointer over itself. */}
			{isConnectorDrawnOrthogonal(connectorState) ? (
				<ConnectorSegmentSlideHitAreas
					id={connectorState.id}
					points={resolved.points}
					disablePointerEvents={disablePointerEvents}
				/>
			) : (
				<ConnectorSegmentMoveHitAreas
					id={connectorState.id}
					points={resolved.points}
					spanPoints={resolved.curve?.spanPoints}
					sourceIsFree={isFreeEndpointRef(connectorState.source)}
					targetIsFree={isFreeEndpointRef(connectorState.target)}
					disablePointerEvents={disablePointerEvents}
				/>
			)}
			{labelAnchor && (
				<ConnectorLabel
					id={connectorState.id}
					anchor={labelAnchor}
					text={label.text}
					fontColor={label.fontColor}
					fontFamily={label.fontFamily}
					fontSize={label.fontSize}
					fontWeight={label.fontWeight}
					fontStyle={label.fontStyle}
					textDecoration={label.textDecoration}
					textAlign={label.textAlign}
					fill={label.fill}
					stroke={label.stroke}
					strokeWidth={label.strokeWidth}
					strokeDashType={label.strokeDashType}
					disablePointerEvents={disablePointerEvents}
					isEditing={isLabelEditing}
				/>
			)}
		</>
	);
};

/**
 * Memoized with narrow props (connectorState / sourceObj / targetObj instead of the
 * whole objects map) so commits that touch unrelated objects skip this subtree entirely.
 */
export const ConnectorRenderer = memo(ConnectorRendererComponent);
