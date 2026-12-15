import { calcFlowInsertSlots } from "@jiscribe/doc/rules/flow/calcFlowInsertSlots";
import { isWordMode } from "../../../word/wordMode";
import { memo } from "react";

import { pickDrawnFlowInsertSlots } from "./pickDrawnFlowInsertSlots";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import { useCanvasTheme } from "../../../../foundation/theme/CanvasThemeContext";
import { theme } from "../../../../foundation/theme/themeTokens";
import type { Viewport } from "../../../../rendering/Viewport";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import {
	isFlowState,
	readFlowChildBox,
	readFlowStateFrame,
} from "../../../../states/objects/primitives/flow/FlowState";
import {
	FLOW_INSERT_CHILD_TYPES,
	isFlowInsertChildTypeOffered,
} from "../../../commands/flow/flowInsertChildTypes";
import { flowInsertControlAction } from "../../../gestures/handlers/controls/flow/flowInsertControlAction";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { calcVisibleWorldRect } from "../../../utils/calcVisibleWorldRect";

/** Radius of a "+", in screen px. */
const FLOW_INSERT_BUTTON_RADIUS = 8;

/**
 * Room between a "+" and the flow's left edge, in screen px: more than the radius of
 * the resize handle sitting on that edge, so the two never overlap.
 */
const FLOW_INSERT_BUTTON_CLEARANCE = 6;

/** Least room between two "+" drawn one above the other, in screen px. */
const FLOW_INSERT_BUTTON_SPACING = 4;

/** Half the length of each stroke of the "+" glyph, as a share of the radius. */
const FLOW_INSERT_GLYPH_SCALE = 0.5;

// Colors may hold var(--jiscribe-*), so they are applied via style rather than
// SVG presentation attributes.
const buttonStyle = {
	fill: theme.handleFill,
	stroke: theme.handleAccent,
	cursor: "pointer",
} as const;

const glyphStyle = {
	stroke: theme.handleAccent,
	pointerEvents: "none",
} as const;

type FlowInsertControlsLayerProps = {
	/** `state.selection`; a "+" is drawn only while it is one flow and nothing else */
	selection: CanvasSelection;
	objects: Record<string, ObjectState>;
	/** The live viewport: its zoom sizes the buttons, and the part of the world it shows decides which are drawn */
	viewport: Viewport;
	/** Whether a text edit is open (`mode.kind === "textEdit"`) */
	isTextEditing: boolean;
	/** Whether a drag of any kind is under way (`drag !== null`) */
	isDragging: boolean;
};

/**
 * Draws a flow's "+" — one at each place a child can be put in (calcFlowInsertSlots)
 * — while the flow is the sole selection and neither a text edit nor a drag is
 * under way. Each sits fully outside the flow's left edge, clear of its resize
 * handle and of the padding a drag grabs, at a size constant on screen. Zoomed out,
 * the buttons too close to the one above are left out, and only the ones in view
 * are drawn (pickDrawnFlowInsertSlots). None is drawn when its menu would list
 * nothing (isFlowInsertChildTypeOffered).
 *
 * A "+" is a control: `data-kind="control"`, the flow's id as `data-id`, and
 * `data-action="flow-insert:<index>"` (flowInsertControlAction), which
 * FlowInsertHandler routes on; a click opens the context menu of what can be put in
 * there.
 */
const FlowInsertControlsLayerComponent: React.FC<
	FlowInsertControlsLayerProps
> = ({ selection, objects, viewport, isTextEditing, isDragging }) => {
	const registries = useCanvasRegistries();
	const messages = useCanvasMessages();
	const { handleDimensions } = useCanvasTheme();

	if (
		isWordMode() ||
		isTextEditing ||
		isDragging ||
		selection.objectIds.length !== 1 ||
		!FLOW_INSERT_CHILD_TYPES.some((childType) =>
			isFlowInsertChildTypeOffered(childType, registries),
		)
	) {
		return null;
	}
	const flow = objects[selection.objectIds[0]];
	if (!isFlowState(flow)) {
		return null;
	}

	const { zoom } = viewport;
	const radius = FLOW_INSERT_BUTTON_RADIUS / zoom;
	const frame = readFlowStateFrame(flow);
	const centerX =
		frame.x - (FLOW_INSERT_BUTTON_RADIUS + FLOW_INSERT_BUTTON_CLEARANCE) / zoom;
	const visible = calcVisibleWorldRect(viewport);
	if (
		centerX + radius < visible.x ||
		centerX - radius > visible.x + visible.width
	) {
		return null;
	}

	const slots = pickDrawnFlowInsertSlots(
		calcFlowInsertSlots(
			frame,
			flow.childIds.map((childId) => readFlowChildBox(objects[childId])),
		),
		(2 * FLOW_INSERT_BUTTON_RADIUS + FLOW_INSERT_BUTTON_SPACING) / zoom,
		{ top: visible.y - radius, bottom: visible.y + visible.height + radius },
	);
	const strokeWidth = handleDimensions.anchorStrokeWidth / zoom;
	const arm = radius * FLOW_INSERT_GLYPH_SCALE;

	return (
		<>
			{slots.map(({ index, y }) => (
				<g key={index}>
					<circle
						cx={centerX}
						cy={y}
						r={radius}
						strokeWidth={strokeWidth}
						role="button"
						aria-label={messages.flowInsertHere}
						data-kind="control"
						data-id={flow.id}
						data-action={flowInsertControlAction(index)}
						style={buttonStyle}
					/>
					<path
						d={`M ${centerX - arm} ${y} H ${centerX + arm} M ${centerX} ${y - arm} V ${y + arm}`}
						strokeWidth={strokeWidth}
						style={glyphStyle}
					/>
				</g>
			))}
		</>
	);
};

export const FlowInsertControlsLayer = memo(FlowInsertControlsLayerComponent);
