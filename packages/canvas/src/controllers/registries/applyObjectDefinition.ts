import { supportsAutoHeight } from "@jiscribe/doc";
import { builtinObjectDocDefinitions } from "@jiscribe/doc/definitions/builtin/builtinObjectDocDefinitions";
import { calcEllipseTextRegion } from "@jiscribe/doc/definitions/builtin/ellipse/calcEllipseTextRegion";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";
import type { TextSlotStyle } from "@jiscribe/doc/model/objects/types/text/TextSlot";
import { BODY_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/types/text/TextSlot";
import type { TextType } from "@jiscribe/doc/model/objects/types/text/TextType";
import {
	hasRootTextField,
	isCaptionText,
} from "@jiscribe/doc/model/objects/types/text/TextType";
import { collectStyleKeys } from "@jiscribe/doc/rules/style/collectStyleKeys";
import { resolveAutoHeightPaddingEm } from "@jiscribe/doc/rules/text/block/autoHeightComfortPadding";
import {
	calcLabelTextRegion,
	calcLabelTextVisualBounds,
} from "@jiscribe/doc/rules/text/label/calcLabelTextRegion";
import type { Dimensions } from "@jiscribe/geometry";

import type { CanvasRegistries } from "./CanvasRegistries";
import { offersAutoHeightSwitch } from "./offersAutoHeightSwitch";
import { defineObject } from "../../plugin/ObjectTypeDefinition";
import type {
	AnyObjectTypeDefinition,
	ObjectTypeDefinition,
} from "../../plugin/ObjectTypeDefinition";
import { Connector } from "../../rendering/objects/connector/Connector";
import { Ellipse } from "../../rendering/objects/primitives/Ellipse";
import { Figure } from "../../rendering/objects/primitives/Figure";
import { Flow } from "../../rendering/objects/primitives/Flow";
import { Image } from "../../rendering/objects/primitives/Image";
import { Polygon } from "../../rendering/objects/primitives/Polygon";
import { Polyline } from "../../rendering/objects/primitives/Polyline";
import { Rect } from "../../rendering/objects/primitives/Rect";
import { Svg } from "../../rendering/objects/primitives/Svg";
import { Text } from "../../rendering/objects/primitives/Text";
import { TEXT_SLOT_PART_KIND } from "../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectPartKindDefinition } from "../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectVisualBoundsCalculator } from "../../rendering/objects/registry/ObjectVisualBoundsRegistry";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { TextStyleState } from "../../states/objects/base/TextStyleState";
import {
	connectorToDoc,
	connectorToState,
} from "../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../states/objects/connector/ConnectorState";
import { isValidConnectorState } from "../../states/objects/connector/validateConnectorState";
import {
	ellipseToDoc,
	ellipseToState,
} from "../../states/objects/primitives/ellipse/EllipseMapper";
import type { EllipseState } from "../../states/objects/primitives/ellipse/EllipseState";
import { isValidEllipseState } from "../../states/objects/primitives/ellipse/validateEllipseState";
import {
	figureToDoc,
	figureToState,
} from "../../states/objects/primitives/figure/FigureMapper";
import type { FigureState } from "../../states/objects/primitives/figure/FigureState";
import { isValidFigureState } from "../../states/objects/primitives/figure/validateFigureState";
import {
	flowToDoc,
	flowToState,
} from "../../states/objects/primitives/flow/FlowMapper";
import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import { isValidFlowState } from "../../states/objects/primitives/flow/validateFlowState";
import {
	groupToDoc,
	groupToState,
} from "../../states/objects/primitives/group/GroupMapper";
import type { GroupState } from "../../states/objects/primitives/group/GroupState";
import { isValidGroupState } from "../../states/objects/primitives/group/validateGroupState";
import {
	imageToDoc,
	imageToState,
} from "../../states/objects/primitives/image/ImageMapper";
import type { ImageState } from "../../states/objects/primitives/image/ImageState";
import { isValidImageState } from "../../states/objects/primitives/image/validateImageState";
import {
	polygonToDoc,
	polygonToState,
} from "../../states/objects/primitives/polygon/PolygonMapper";
import type { PolygonState } from "../../states/objects/primitives/polygon/PolygonState";
import { isValidPolygonState } from "../../states/objects/primitives/polygon/validatePolygonState";
import {
	polylineToDoc,
	polylineToState,
} from "../../states/objects/primitives/polyline/PolylineMapper";
import type { PolylineState } from "../../states/objects/primitives/polyline/PolylineState";
import { isValidPolylineState } from "../../states/objects/primitives/polyline/validatePolylineState";
import {
	rectToDoc,
	rectToState,
} from "../../states/objects/primitives/rect/RectMapper";
import type { RectState } from "../../states/objects/primitives/rect/RectState";
import { isValidRectState } from "../../states/objects/primitives/rect/validateRectState";
import {
	svgToDoc,
	svgToState,
} from "../../states/objects/primitives/svg/SvgMapper";
import type { SvgState } from "../../states/objects/primitives/svg/SvgState";
import { isValidSvgState } from "../../states/objects/primitives/svg/validateSvgState";
import { resizeTextStateToContent } from "../../states/objects/primitives/text/resizeTextStateToContent";
import {
	textToDoc,
	textToState,
} from "../../states/objects/primitives/text/TextMapper";
import type { TextState } from "../../states/objects/primitives/text/TextState";
import { isValidTextState } from "../../states/objects/primitives/text/validateTextState";
import { resizeAutoHeightStateToContent } from "../../states/objects/utils/resizeAutoHeightStateToContent";
import { createFrameBehavior } from "../behaviors/base/FrameController";
import { createPolyBehavior } from "../behaviors/base/PolyController";
import {
	moveByDelta as connectorMoveByDelta,
	rotateByGroup as connectorRotateByGroup,
	transformByGroup as connectorTransformByGroup,
} from "../behaviors/connector/ConnectorController";
import {
	moveByDelta as textMoveByDelta,
	rotateByGroup as textRotateByGroup,
	transformByGroup as textTransformByGroup,
} from "../behaviors/primitives/TextController";
import { createConnectorLabelTextSlotPartKind } from "../selection/partKinds/connectorLabelTextSlotPartKind";
import {
	createTextSlotPartKindDefinition,
	placeTextSlotRegions,
} from "../selection/partKinds/textSlotPartKind";
import { createVertexPartKindDefinition } from "../selection/partKinds/vertexPartKind";
import { connectorVerticesSettleStep } from "../settle/steps/connectorVerticesSettleStep";
import { flowPlacementSettleStep } from "../settle/steps/flowPlacementSettleStep";
import { groupFrameSettleStep } from "../settle/steps/groupFrameSettleStep";
import { groupStructureSettleStep } from "../settle/steps/groupStructureSettleStep";
import { CONNECTOR_STYLE_TABLE } from "../style/tables/connectorStyleTable";
import { coreStyleTable } from "../style/tables/coreStyleTable";
import type { ObjectTransformHandles } from "../ui/controls/ObjectTransformHandlesRegistry";
import {
	ConnectorLabelBackgroundColorMenu,
	LabelBorderColorMenu,
	LabelBorderStyleMenu,
} from "../ui/menu/ObjectMenu/items/LabelStyleMenu";
import { RoutingMenu } from "../ui/menu/ObjectMenu/items/RoutingMenu";
import { createDefaultMenu } from "../ui/menu/ObjectMenu/utils/createDefaultMenu";
import {
	ConnectorLabelBorderColorItem,
	ConnectorLabelBorderTypeItem,
	ConnectorLabelBorderWidthItem,
} from "../ui/menu/PropertyPanel/items/ConnectorLabelItems";
import { ConnectorResetRouteItem } from "../ui/menu/PropertyPanel/items/ConnectorResetRouteItem";
import { ConnectorRoutingItem } from "../ui/menu/PropertyPanel/items/ConnectorRoutingItem";
import { ConnectorLabelBackgroundItem } from "../ui/menu/PropertyPanel/items/LabelBackgroundItems";
import { PROPERTY_PANEL_SECTIONS } from "../ui/menu/PropertyPanel/propertyPanelSections";
import { appendPropertyPanelItems } from "../ui/menu/PropertyPanel/utils/appendPropertyPanelItems";
import { createDefaultPropertyPanel } from "../ui/menu/PropertyPanel/utils/createDefaultPropertyPanel";
import { derivePropertyPanel } from "../ui/menu/PropertyPanel/utils/derivePropertyPanel";
import { EllipseStencils } from "../ui/objects/primitives/EllipseStencils";
import { PolygonStencils } from "../ui/objects/primitives/PolygonStencils";
import { PolylineStencils } from "../ui/objects/primitives/PolylineStencils";
import { RectStencils } from "../ui/objects/primitives/RectStencils";
import { TextStencils } from "../ui/objects/primitives/TextStencils";
import { hasSelectedConnectorLabelToStyle } from "../utils/hasSelectedConnectorLabelToStyle";

/**
 * The handles a label text puts on its transform frame: none that resize it. Its
 * box is measured from the text in both directions, so a resize handle could
 * only contradict the measurement. Rotation stays — it is stored in the doc.
 */
const TEXT_LABEL_TRANSFORM_HANDLES: ObjectTransformHandles = { resize: false };

/**
 * The handles a block text puts on its frame: the two that change the width it
 * wraps in. The height stays the wrapped lines' to decide, so the anchors that
 * move a horizontal edge stay off.
 *
 * A module constant rather than a fresh object per call, since the frame is
 * memoized on the declaration it is handed (ObjectTransformHandlesRegistry).
 */
const TEXT_BLOCK_TRANSFORM_HANDLES: ObjectTransformHandles = {
	resize: "width",
};

/**
 * Data-only description of every built-in object type. `createCanvasRegistries`
 * applies a chosen subset of these to a fresh bundle, ahead of the plugins'.
 *
 * Each entry spreads its headless definition, so a built-in's doc `textRegion`
 * comes from `builtinObjectDocDefinitions`. Where the canvas draws the text is
 * the `"textSlot"` part kind's: the ellipse declares its inscribed rect there
 * (the same calculator as its doc one), and rect and text take the whole box,
 * which is what an undeclared kind gives.
 */
export const BUILTIN_OBJECT_DEFINITIONS: Record<
	ObjectType,
	ObjectTypeDefinition
> = {
	rect: defineObject({
		...builtinObjectDocDefinitions.rect,
		mapper: { toDoc: rectToDoc, toState: rectToState },
		stateValidator: isValidRectState,
		component: Rect,
		behavior: createFrameBehavior<RectState>(),
		stencils: RectStencils,
	}),

	ellipse: defineObject({
		...builtinObjectDocDefinitions.ellipse,
		mapper: { toDoc: ellipseToDoc, toState: ellipseToState },
		stateValidator: isValidEllipseState,
		component: Ellipse,
		behavior: createFrameBehavior<EllipseState>(),
		partKinds: [
			createTextSlotPartKindDefinition<EllipseState>({
				region: calcEllipseTextRegion,
			}),
		],
		stencils: EllipseStencils,
	}),

	text: defineObject({
		...builtinObjectDocDefinitions.text,
		mapper: { toDoc: textToDoc, toState: textToState },
		stateValidator: isValidTextState,
		contentResizer: (state, context) =>
			resizeTextStateToContent(state, context.textStyleDefaults),
		component: Text,
		behavior: {
			moveByDelta: textMoveByDelta,
			transformByGroup: textTransformByGroup,
			rotateByGroup: textRotateByGroup,
		},
		transformHandles: (state: TextState) =>
			state.textLayout === "block"
				? TEXT_BLOCK_TRANSFORM_HANDLES
				: TEXT_LABEL_TRANSFORM_HANDLES,
		stencils: TextStencils,
		// The layout switch is the one row text adds to what its features
		// imply, and it lives in the sidebar alone: the merge that keeps only
		// what every selected type offers works row by row there, so a plain
		// box in the selection drops the switch without taking the font
		// controls with it.
		propertyPanel: appendPropertyPanelItems(
			createDefaultPropertyPanel(builtinObjectDocDefinitions.text.features),
			PROPERTY_PANEL_SECTIONS.text,
			{ type: "textLayout" },
		),
	}),

	group: defineObject({
		...builtinObjectDocDefinitions.group,
		mapper: { toDoc: groupToDoc, toState: groupToState },
		stateValidator: isValidGroupState,
		component: () => null,
		behavior: createFrameBehavior<GroupState>(),
		settleSteps: [groupStructureSettleStep, groupFrameSettleStep],
	}),

	// A column stacking its children. Its factory comes with the doc definition, but
	// no stencil offers it, so on the canvas a flow comes from a document.
	flow: defineObject({
		...builtinObjectDocDefinitions.flow,
		mapper: { toDoc: flowToDoc, toState: flowToState },
		stateValidator: isValidFlowState,
		component: Flow,
		behavior: createFrameBehavior<FlowState>(),
		// Only the two handles that change its width: its height is laid out from
		// what it holds.
		transformHandles: { resize: "width" },
		settleSteps: [flowPlacementSettleStep],
	}),

	// A region of a flow holding freely placed shapes. Its factory comes with the doc
	// definition, but no stencil offers it, so on the canvas a figure comes from a
	// document. One landing anywhere but in a flow is dissolved by the group type's
	// structure step (groupStructureSettleStep).
	figure: defineObject({
		...builtinObjectDocDefinitions.figure,
		mapper: { toDoc: figureToDoc, toState: figureToState },
		stateValidator: isValidFigureState,
		component: Figure,
		behavior: createFrameBehavior<FigureState>(),
		// Only the bottom handle: the flow decides its top, its left and its width.
		transformHandles: { resize: "bottom" },
		// The size row a point type goes without: a figure's height is its own, typed
		// there, while its width reads as the flow's (isTransformPropertyFree).
		propertyPanel: appendPropertyPanelItems(
			createDefaultPropertyPanel(builtinObjectDocDefinitions.figure.features),
			PROPERTY_PANEL_SECTIONS.layout,
			{ type: "size" },
		),
	}),

	polygon: defineObject({
		...builtinObjectDocDefinitions.polygon,
		mapper: { toDoc: polygonToDoc, toState: polygonToState },
		stateValidator: isValidPolygonState,
		component: Polygon,
		behavior: createPolyBehavior<PolygonState>(),
		// A closed outline needs three corners; the third-to-last vertex is where
		// deletion stops.
		partKinds: [createVertexPartKindDefinition<PolygonState>(3)],
		stencils: PolygonStencils,
	}),

	polyline: defineObject({
		...builtinObjectDocDefinitions.polyline,
		mapper: { toDoc: polylineToDoc, toState: polylineToState },
		stateValidator: isValidPolylineState,
		component: Polyline,
		behavior: createPolyBehavior<PolylineState>(),
		// An open line needs the two ends it runs between.
		partKinds: [createVertexPartKindDefinition<PolylineState>(2)],
		stencils: PolylineStencils,
	}),

	connector: defineObject({
		...builtinObjectDocDefinitions.connector,
		mapper: { toDoc: connectorToDoc, toState: connectorToState },
		stateValidator: isValidConnectorState,
		component: Connector,
		behavior: {
			moveByDelta: connectorMoveByDelta,
			transformByGroup: connectorTransformByGroup,
			rotateByGroup: connectorRotateByGroup,
		},
		// `points` holds the waypoints between the two endpoints, not the whole
		// route: the endpoints are not among them, so there is no floor — a
		// connector with no waypoint left is the straight route it started as.
		// Its label's text slot kind comes with its `features.text: "pathLabel"`
		// (applyObjectDefinition), which has the registries the label's box is
		// routed through.
		partKinds: [createVertexPartKindDefinition<ConnectorState>(0)],
		settleSteps: [connectorVerticesSettleStep],
		styleEntries: CONNECTOR_STYLE_TABLE,
		menu: [
			{
				id: "arrowHead",
				items: [{ type: "arrowHead" }],
			},
			// Self-loops are orthogonal-only, so RoutingMenu renders null.
			// The resulting empty section is collapsed via ObjectMenuSection's `:empty`.
			{
				id: "routing",
				items: [
					{ type: "custom", id: "connector-routing", component: RoutingMenu },
				],
			},
			{
				id: "line",
				items: [{ type: "lineColor" }, { type: "lineStyle" }],
			},
			// The label's box. Each item renders null while the connector has no
			// label to style (hasSelectedConnectorLabelToStyle), so the section
			// collapses via ObjectMenuSection's `:empty`.
			// Following the shapes, its background and border sit apart from its
			// text, which takes the core text items. Each names the text slot kind
			// the label is picked as, so they are what stays while the label is picked.
			{
				id: "label-style",
				items: [
					{
						type: "custom",
						id: "label-bg-color",
						component: ConnectorLabelBackgroundColorMenu,
						pickedPartKinds: [TEXT_SLOT_PART_KIND],
					},
					{
						type: "custom",
						id: "label-border-color",
						component: LabelBorderColorMenu,
						pickedPartKinds: [TEXT_SLOT_PART_KIND],
					},
					{
						type: "custom",
						id: "label-border-style",
						component: LabelBorderStyleMenu,
						pickedPartKinds: [TEXT_SLOT_PART_KIND],
					},
				],
			},
			// The label's text: the horizontal alignment alone, a `"pathLabel"`
			// text taking no `verticalAlign` (textStyleKeysOf). Offered only while
			// there is a label to style: one holding text, or one open for editing.
			{
				id: "text",
				isShown: hasSelectedConnectorLabelToStyle,
				items: [
					{ type: "font" },
					{ type: "textFormat" },
					{ type: "textAlignment", vertical: false },
				],
			},
		],
		// The connector states its own sidebar because its features do not say
		// all of it: the routing row is a shape of the line rather than a style
		// of it, and the label's box is no feature's. The label's text is the
		// section its `features.text` derives, offered only while there is label
		// text to style. The box takes two sections, its face apart from its
		// border, the way a shape's Fill and Border are apart: under one heading
		// "Width" and "Color" would not say which of the two they state. Its rows
		// name the text slot kind the label is picked as, as the menu's label
		// items do.
		propertyPanel: [
			...appendPropertyPanelItems(
				createDefaultPropertyPanel(
					builtinObjectDocDefinitions.connector.features,
				),
				PROPERTY_PANEL_SECTIONS.line,
				{
					type: "custom",
					id: "connector-routing",
					component: ConnectorRoutingItem,
				},
				{
					type: "custom",
					id: "connector-reset-route",
					component: ConnectorResetRouteItem,
				},
			).map((section) =>
				section.id === PROPERTY_PANEL_SECTIONS.text.id
					? { ...section, isShown: hasSelectedConnectorLabelToStyle }
					: section,
			),
			{
				id: "label",
				label: "Label",
				isShown: hasSelectedConnectorLabelToStyle,
				items: [
					{
						type: "custom",
						id: "label-background",
						component: ConnectorLabelBackgroundItem,
						pickedPartKinds: [TEXT_SLOT_PART_KIND],
					},
				],
			},
			{
				id: "label-border",
				label: "Label border",
				isShown: hasSelectedConnectorLabelToStyle,
				items: [
					{
						type: "custom",
						id: "label-border-color",
						component: ConnectorLabelBorderColorItem,
						pickedPartKinds: [TEXT_SLOT_PART_KIND],
					},
					{
						type: "custom",
						id: "label-border-width",
						component: ConnectorLabelBorderWidthItem,
						pickedPartKinds: [TEXT_SLOT_PART_KIND],
					},
					{
						type: "custom",
						id: "label-border-type",
						component: ConnectorLabelBorderTypeItem,
						pickedPartKinds: [TEXT_SLOT_PART_KIND],
					},
				],
			},
		],
	}),

	// SVG is not created from the StencilLibrary (only added via AI / direct .jis authoring).
	// Therefore factory / stencils are not registered.
	svg: defineObject({
		...builtinObjectDocDefinitions.svg,
		mapper: { toDoc: svgToDoc, toState: svgToState },
		stateValidator: isValidSvgState,
		component: Svg,
		behavior: createFrameBehavior<SvgState>(),
	}),

	// An image names a file the canvas cannot make, so it is placed the same way
	// as svg (AI / direct .jis authoring) and registers no factory / stencils.
	image: defineObject({
		...builtinObjectDocDefinitions.image,
		mapper: { toDoc: imageToDoc, toState: imageToState },
		stateValidator: isValidImageState,
		component: Image,
		behavior: createFrameBehavior<ImageState>(),
	}),
};

/**
 * Refuses a declared style entry (`ObjectTypeDefinition.styleEntries`) that writes a
 * field the type's doc cannot hold: the mapper passes exactly the fields
 * `features` and `extraKeys` name between doc and state (FrameMapper), so such
 * an entry would write state the next save drops.
 *
 * A declared entry must state what it writes (DeclaredStyleEntry), so one
 * stating nothing is refused rather than let through unchecked.
 *
 * @param type - The type being registered; named in the error
 * @param definition - Its whole definition: the fields its `features` imply (collectStyleKeys, plus the text group) and its `extraKeys` are what an entry may write
 * @throws When an entry states no `fields`, naming the type and the kind; or when it writes a field that is neither, naming the type, the kind and the field
 */
const checkDeclaredStyleFields = (
	type: ObjectType,
	definition: AnyObjectTypeDefinition,
): void => {
	if (definition.styleEntries === undefined) {
		return;
	}
	const docFields = new Set<string>([
		...collectStyleKeys(definition.features),
		// The text group's own field, which collectStyleKeys leaves out because Doc
		// and State disagree on where its styling sits (mapTextDocToState). A
		// "pathLabel" type holds its text in a field it declares (extraKeys).
		...(hasRootTextField(definition.features.text) ? ["text"] : []),
		...(definition.extraKeys ?? []),
	]);
	for (const [kind, entry] of Object.entries(definition.styleEntries)) {
		if (entry === undefined) {
			continue;
		}
		// Typed as required, but a definition from JavaScript or cast past the
		// type can still leave it out.
		const fields = entry.fields as readonly string[] | undefined;
		if (fields === undefined) {
			throw new Error(
				`ObjectTypeDefinition "${type}": the style entry "${kind}" does not state the fields it writes (fields); state [] when it writes nothing the document stores`,
			);
		}
		for (const field of fields) {
			if (!docFields.has(field)) {
				throw new Error(
					`ObjectTypeDefinition "${type}": the style entry "${kind}" writes "${field}", which the type's doc does not hold (declare it in extraKeys)`,
				);
			}
		}
	}
};

/**
 * Refuses a caption type (`features.text: "label"` / `"innerLabel"`,
 * isCaptionText) whose own placement would disagree with what is drawn. The
 * core places a `"label"` caption under the box
 * ({@link createLabelTextSlotPartKind}, {@link createLabelTextVisualBounds})
 * unless the type declares both a `"textSlot"` part kind and `visualBounds`;
 * one without the other leaves the caption and its extent in different places.
 * An `"innerLabel"` caption has no such default, so it must declare both. A kind
 * with no `region` / `regions` would spread the caption over the whole box. A doc
 * `textRegion` is refused outright, the doc side holding no place for a caption.
 * It is compared against undefined rather than tested for presence:
 * `createFrameObjectDoc` writes the key whether or not the type gave one, and
 * the UI definition inherits it.
 *
 * @param type - The type being registered; named in the error
 * @param definition - Its whole definition
 * @throws When a caption type declares a doc `textRegion`, or a `"textSlot"` kind placing nothing; when a `"label"` type declares only one of a `"textSlot"` part kind and `visualBounds`; when an `"innerLabel"` type lacks either. Names the type and what it declares
 */
const checkLabelTextDefinition = (
	type: ObjectType,
	definition: AnyObjectTypeDefinition,
): void => {
	const textType = definition.features.text;
	if (!isCaptionText(textType)) {
		return;
	}
	if (definition.textRegion !== undefined) {
		throw new Error(
			`ObjectTypeDefinition "${type}": features.text "${textType}" has its caption placed on the canvas side (${textType === "label" ? "under the box by the core, calcLabelTextRegion, or " : ""}by a declared "${TEXT_SLOT_PART_KIND}" part kind); remove its doc textRegion`,
		);
	}
	const textSlotKinds = (definition.partKinds ?? []).filter(
		(part) => part.kind === TEXT_SLOT_PART_KIND,
	);
	const declaresTextSlotKind = textSlotKinds.length > 0;
	const declaresVisualBounds = definition.visualBounds !== undefined;
	if (
		textType === "innerLabel" &&
		(!declaresTextSlotKind || !declaresVisualBounds)
	) {
		const missing = [
			...(declaresTextSlotKind ? [] : [`a "${TEXT_SLOT_PART_KIND}" part kind`]),
			...(declaresVisualBounds ? [] : ["visualBounds"]),
		].join(" and ");
		throw new Error(
			`ObjectTypeDefinition "${type}": features.text "innerLabel" has no default place for its caption, so it declares both a "${TEXT_SLOT_PART_KIND}" part kind and visualBounds; declares no ${missing}`,
		);
	}
	if (declaresTextSlotKind !== declaresVisualBounds) {
		const [declared, missing] = declaresTextSlotKind
			? [`a "${TEXT_SLOT_PART_KIND}" part kind`, "visualBounds"]
			: ["visualBounds", `a "${TEXT_SLOT_PART_KIND}" part kind`];
		throw new Error(
			`ObjectTypeDefinition "${type}": features.text "label" places its caption itself only by declaring both a "${TEXT_SLOT_PART_KIND}" part kind and visualBounds; declares ${declared} but no ${missing}`,
		);
	}
	if (
		textSlotKinds.some(
			(part) => part.region === undefined && part.regions === undefined,
		)
	) {
		throw new Error(
			`ObjectTypeDefinition "${type}": features.text "${textType}" declares a "${TEXT_SLOT_PART_KIND}" part kind with no region or regions, which would place the caption over the whole box`,
		);
	}
};

/**
 * Refuses a `features.text: "pathLabel"` type that is not the connector: the
 * label's part kind (createConnectorLabelTextSlotPartKind) places it along the
 * path routed between the connector's source and target, which no other type
 * holds.
 *
 * @param type - The type being registered; named in the error
 * @param definition - Its whole definition; `features.text` is read
 * @throws When a type other than `"connector"` declares `"pathLabel"`
 */
const checkPathLabelTextDefinition = (
	type: ObjectType,
	definition: AnyObjectTypeDefinition,
): void => {
	if (definition.features.text === "pathLabel" && type !== "connector") {
		throw new Error(
			`ObjectTypeDefinition "${type}": features.text "pathLabel" is the connector's alone, its label being placed along the connector's routed path`,
		);
	}
};

/** What the caption placement reads off a `"label"` type's state: its box and its body slot. */
type LabelTextState = ObjectState & Dimensions & Pick<TextStyleState, "text">;

/**
 * The `"textSlot"` part kind of a `features.text: "label"` type that declares
 * none: the caption placed by the doc layer (calcLabelTextRegion).
 *
 * @param typeDefaults - The type's own body defaults, the ones its overlay is drawn with (ObjectTextStyleDefaultsRegistry), so the caption is measured in the font it is drawn in
 */
const createLabelTextSlotPartKind = (
	typeDefaults: TextSlotStyle | undefined,
): ObjectPartKindDefinition<LabelTextState> =>
	createTextSlotPartKindDefinition<LabelTextState>({
		region: (state, slotId) =>
			calcLabelTextRegion(state, state.text?.[slotId], typeDefaults),
	});

/**
 * The visual bounds of a `features.text: "label"` type that declares none: its
 * box widened by the caption (calcLabelTextVisualBounds).
 *
 * @param typeDefaults - As {@link createLabelTextSlotPartKind} takes them
 */
const createLabelTextVisualBounds =
	(
		typeDefaults: TextSlotStyle | undefined,
	): ObjectVisualBoundsCalculator<LabelTextState> =>
	(state) =>
		calcLabelTextVisualBounds(
			state,
			state.text?.[BODY_TEXT_SLOT_ID],
			typeDefaults,
		);

/** A part kind as a definition declares it, in `ObjectTypeDefinition.partKinds`. */
type DeclaredPartKind = NonNullable<
	AnyObjectTypeDefinition["partKinds"]
>[number];

/**
 * The `"textSlot"` part kind of a type holding text that declares none: a
 * `"label"` caption's placement under the box, a `"pathLabel"` label's place
 * along the routed path (closing over the registries that path is routed
 * through), and for every other text type its slots over the whole box. The
 * box-placed ones come wrapped (placeTextSlotRegions).
 */
const createDerivedTextSlotPartKind = (
	type: ObjectType,
	textType: TextType,
	bodyTextStyleDefaults: TextSlotStyle | undefined,
	registries: CanvasRegistries,
): DeclaredPartKind => {
	if (textType === "label") {
		return placeTextSlotRegions(
			type,
			createLabelTextSlotPartKind(bodyTextStyleDefaults),
		);
	}
	if (textType === "pathLabel") {
		return createConnectorLabelTextSlotPartKind(registries);
	}
	return placeTextSlotRegions(type, createTextSlotPartKindDefinition());
};

/**
 * Registers a single object type described by `definition` across all registries
 * in the given bundle (mapper, component, part kinds, behavior, state validator,
 * menu, property panel), and optionally its settle steps and factory / stencils.
 */
export const applyObjectDefinition = (
	registries: CanvasRegistries,
	type: ObjectType,
	definition: AnyObjectTypeDefinition,
): void => {
	registries.objectMapper.register(
		type,
		definition.mapper,
		definition.features,
	);
	registries.objectComponent.register(type, definition.component);
	registries.objectTextStyleDefaults.registerDefinition(type, definition);
	registries.objectShapeStyleDefaults.registerDefinition(type, definition);
	checkDeclaredStyleFields(type, definition);
	checkLabelTextDefinition(type, definition);
	checkPathLabelTextDefinition(type, definition);
	// What the type's single body is drawn with where the slot sets nothing: read
	// by the content resizer and a caption's placement, both measuring that body.
	const bodyTextStyleDefaults = registries.objectTextStyleDefaults.get(
		type,
		BODY_TEXT_SLOT_ID,
	);
	// The type's own table comes last on purpose: a kind it declares replaces the
	// one derived from its features, which is how a type whose storage differs
	// from the core guess says where the edit lands.
	registries.objectStyle.register(type, {
		...coreStyleTable(definition.features),
		...definition.styleEntries,
	});
	const mayLeaveHeightOut = supportsAutoHeight(definition);
	if (offersAutoHeightSwitch(definition)) {
		registries.objectAutoHeight.register(type);
	}
	if (definition.layoutContainer) {
		registries.objectLayoutContainer.register(type, definition.layoutContainer);
	}
	const autoHeightPaddingEm = resolveAutoHeightPaddingEm(definition);
	// A type whose doc may leave `height` out gets the shared derivation, which is
	// inert for every object of it that states one — the two are mutually
	// exclusive anyway, a content-resized type storing no size at all
	// (`geometry: "point"`) and an auto-height one storing a rect.
	const resizeToContent =
		definition.contentResizer ??
		(mayLeaveHeightOut
			? (state, context) =>
					resizeAutoHeightStateToContent(
						state,
						definition.textRegion,
						autoHeightPaddingEm,
						context.textStyleDefaults,
					)
			: undefined);
	if (resizeToContent) {
		// The resizer measures the text with the style it is drawn with, so the
		// type's own defaults ride in on the context rather than each resizer
		// reaching for a registry the states layer cannot see. Only the body slot's
		// are passed: a content-resized type sizes its box to one text. A type with
		// no defaults to add is registered as it is, so nothing is wrapped for nothing.
		registries.objectContentResizer.register(
			type,
			bodyTextStyleDefaults === undefined
				? resizeToContent
				: (state, context) =>
						resizeToContent(state, {
							...context,
							textStyleDefaults: bodyTextStyleDefaults,
						}),
		);
	}
	if (definition.settleSteps) {
		registries.settleStep.registerAll(definition.settleSteps);
	}
	if (definition.svgDefs) {
		registries.objectSvgDefs.register(type, definition.svgDefs);
	}
	if (definition.textEditOverflow) {
		registries.objectTextEditOverflow.register(
			type,
			definition.textEditOverflow,
		);
	}
	if (definition.textEditLineBreaks) {
		registries.objectTextEditLineBreaks.register(
			type,
			definition.textEditLineBreaks,
		);
	}
	if (definition.textMeasurer) {
		registries.objectTextMeasurer.register(type, definition.textMeasurer);
	}
	if (definition.outline) {
		registries.objectOutline.register(type, definition.outline);
	}
	if (definition.anchorRegion) {
		registries.objectAnchorRegion.register(type, definition.anchorRegion);
	}
	if (definition.extraConnectPoints) {
		registries.objectExtraConnectPoints.register(
			type,
			definition.extraConnectPoints,
		);
	}
	if (definition.connectionAnchors) {
		registries.objectConnectionAnchors.register(
			type,
			definition.connectionAnchors,
		);
	}
	if (definition.geometryKey) {
		registries.objectGeometryKey.register(type, definition.geometryKey);
	}
	if (definition.visualBounds) {
		registries.objectVisualBounds.register(type, definition.visualBounds);
	} else if (definition.features.text === "label") {
		registries.objectVisualBounds.register(
			type,
			createLabelTextVisualBounds(bodyTextStyleDefaults),
		);
	}
	if (definition.labelBackdrop) {
		registries.objectLabelBackdrop.register(type, definition.labelBackdrop);
	}
	if (definition.transformHandles) {
		registries.objectTransformHandles.register(
			type,
			definition.transformHandles,
		);
	}
	registries.objectBehavior.register(type, definition.behavior);
	registries.objectStateValidator.register(type, definition.stateValidator);
	registries.objectMenu.register(
		type,
		definition.menu ?? createDefaultMenu(definition.features),
	);
	registries.propertyPanel.register(type, derivePropertyPanel(definition));
	if (definition.selectionControls) {
		registries.selectionControl.register(type, definition.selectionControls);
	}
	// A type holding text takes part in slot selection without declaring
	// anything, one body or several: the ids are the keys of its `text`, so there
	// is nothing per type to say. Declaring `"textSlot"` itself replaces that
	// default rather than colliding with it (the rule `menu` and `propertyPanel`
	// already follow); a `"label"` type declaring none gets the caption's
	// placement under the box instead, and a `"pathLabel"` one the label's place
	// along the routed path (createDerivedTextSlotPartKind). Whichever box-placed
	// kind is registered is placed here, so every reader of a slot's box gets the
	// fallback and the vertical basis from one spot.
	const declaredPartKinds = (definition.partKinds ?? []).map((part) =>
		part.kind === TEXT_SLOT_PART_KIND ? placeTextSlotRegions(type, part) : part,
	);
	const partKinds =
		definition.features.text !== undefined &&
		!declaredPartKinds.some((part) => part.kind === TEXT_SLOT_PART_KIND)
			? [
					...declaredPartKinds,
					createDerivedTextSlotPartKind(
						type,
						definition.features.text,
						bodyTextStyleDefaults,
						registries,
					),
				]
			: declaredPartKinds;
	if (partKinds.length > 0) {
		registries.objectPartKind.register(type, partKinds);
	}
	if (definition.factory) {
		registries.objectFactory.register(type, definition.factory);
	} else if (definition.stencils) {
		throw new Error(
			`applyObjectDefinition: object type "${type}" declares stencils but no factory (click-placement and drag-drawing both require a factory)`,
		);
	}
	definition.stencils?.forEach((preset) => {
		registries.stencil.register(preset);
	});
};
