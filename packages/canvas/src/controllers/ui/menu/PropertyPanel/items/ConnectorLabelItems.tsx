/**
 * The rows of the connector's Label border section: the box a label is drawn
 * in, stated one property at a time under `label.*`.
 *
 * Each row states its value through the style intent of the property's own name
 * (useConnectorLabelStyle), the way the ObjectMenu's LabelStyleMenu does — so
 * the two surfaces and the writes behind them cannot disagree. A label property
 * is one the connector declares for itself, so the rows read it through that
 * declaration (CONNECTOR_STYLE_TABLE), which is what types the value.
 *
 * Every row returns null while the selected connector carries no label text —
 * there is nothing to style until a label exists — and the section's own
 * `isShown` takes its heading away with them (see applyObjectDefinition). The
 * Label section's background row is LabelBackgroundItems', shared with the
 * background of a `text: "label"` caption; the label's text takes the core
 * Text section's rows.
 */

import { AUTO_COLOR } from "@jiscribe/doc/model/objects/utils/autoColor";
import { SHAPE_STYLE_FALLBACK } from "@jiscribe/doc/model/objects/utils/shapeStyleFallback";
import { memo } from "react";

import { useCanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesContext";
import { setAction } from "../../../../gestures/handlers/menu/utils/menuActions";
import { DashedLineIcon } from "../../../icons/DashedLineIcon";
import { DottedLineIcon } from "../../../icons/DottedLineIcon";
import { SolidLineIcon } from "../../../icons/SolidLineIcon";
import { useConnectorLabelStyle } from "../../hooks/useConnectorLabelStyle";
import { PropertyColorField } from "../common/PropertyColorField";
import { PropertyNumberField } from "../common/PropertyNumberField";
import { PropertyRow } from "../common/PropertyRow";
import { PropertySegmentedControl } from "../common/PropertySegmentedControl";
import type { PropertyPanelItemProps } from "../PropertyPanelTypes";

const MIN_BORDER_WIDTH = 0;
const MAX_BORDER_WIDTH = 12;

/** What a label with no `strokeWidth` of its own is drawn with: no border. */
const UNSET_BORDER_WIDTH = 0;

/** The outline of the label's box; drawn only while its width is above 0. */
const ConnectorLabelBorderColorItemComponent: React.FC<
	PropertyPanelItemProps
> = ({ objects, selection, onStyleIntent }) => {
	const messages = useCanvasMessages();
	const { value: stroke, hasLabelText } = useConnectorLabelStyle(
		"label.stroke",
		AUTO_COLOR,
		{ objects, selection },
	);

	if (!hasLabelText) {
		return null;
	}

	return (
		<PropertyRow label={messages.propertyPanelRowColor}>
			<PropertyColorField
				value={stroke}
				property="label.stroke"
				role="ink"
				// The label of the one selected connector is the whole target.
				currentColorIsShared
				title={messages.menuLabelBorderColor}
				onStyleIntent={onStyleIntent}
			/>
		</PropertyRow>
	);
};

export const ConnectorLabelBorderColorItem = memo(
	ConnectorLabelBorderColorItemComponent,
);

/** How thick the label's outline is drawn. 0 (the default) draws none. */
const ConnectorLabelBorderWidthItemComponent: React.FC<
	PropertyPanelItemProps
> = ({ objects, selection, onStyleIntent }) => {
	const messages = useCanvasMessages();
	const { value: strokeWidth, hasLabelText } = useConnectorLabelStyle(
		"label.strokeWidth",
		UNSET_BORDER_WIDTH,
		{ objects, selection },
	);

	if (!hasLabelText) {
		return null;
	}

	return (
		<PropertyRow label={messages.propertyPanelRowWidth}>
			<PropertyNumberField
				value={strokeWidth}
				min={MIN_BORDER_WIDTH}
				max={MAX_BORDER_WIDTH}
				ariaLabel={messages.menuBorderWidth}
				testId="property-field:label.strokeWidth"
				onUpdate={(value, commit, coalesceHistory) =>
					onStyleIntent(
						{ kind: "label.strokeWidth", value },
						commit,
						coalesceHistory,
					)
				}
			/>
		</PropertyRow>
	);
};

export const ConnectorLabelBorderWidthItem = memo(
	ConnectorLabelBorderWidthItemComponent,
);

/** Solid, dashed or dotted. An unset value draws solid, so that is what reads active. */
const ConnectorLabelBorderTypeItemComponent: React.FC<
	PropertyPanelItemProps
> = ({ objects, selection }) => {
	const messages = useCanvasMessages();
	const { value: dashType, hasLabelText } = useConnectorLabelStyle(
		"label.strokeDashType",
		SHAPE_STYLE_FALLBACK.strokeDashType,
		{ objects, selection },
	);

	if (!hasLabelText) {
		return null;
	}

	return (
		<PropertyRow label={messages.propertyPanelRowType}>
			<PropertySegmentedControl
				options={[
					{
						id: "solid",
						action: setAction("label.strokeDashType", "solid"),
						title: messages.menuSolidLine,
						content: <SolidLineIcon title={messages.menuSolidLine} />,
						isActive: dashType === "solid",
					},
					{
						id: "dashed",
						action: setAction("label.strokeDashType", "dashed"),
						title: messages.menuDashedLine,
						content: <DashedLineIcon title={messages.menuDashedLine} />,
						isActive: dashType === "dashed",
					},
					{
						id: "dotted",
						action: setAction("label.strokeDashType", "dotted"),
						title: messages.menuDottedLine,
						content: <DottedLineIcon title={messages.menuDottedLine} />,
						isActive: dashType === "dotted",
					},
				]}
			/>
		</PropertyRow>
	);
};

export const ConnectorLabelBorderTypeItem = memo(
	ConnectorLabelBorderTypeItemComponent,
);
