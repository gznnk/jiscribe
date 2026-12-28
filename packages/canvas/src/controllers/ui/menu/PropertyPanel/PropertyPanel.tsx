import { memo, useState } from "react";

import { SelectionStyleReaderContext } from "../SelectionStyleReaderContext";
import { usePropertyPanelSections } from "./hooks/usePropertyPanelSections";
import { AlignItem } from "./items/AlignItem";
import { ArrowHeadsItem } from "./items/ArrowHeadsItem";
import { AutoLayoutItem } from "./items/AutoLayoutItem";
import type { BuiltinItemProps } from "./items/BuiltinItemProps";
import {
	BackgroundItem,
	DocumentDescriptionItem,
	DocumentNameItem,
	ViewOpenItem,
	ViewPaddingItem,
	ViewScrollItem,
} from "./items/CanvasItems";
import { GroupingItem } from "./items/GroupingItem";
import { LabelFillItem } from "./items/LabelBackgroundItems";
import {
	AutoHeightItem,
	LockAspectRatioItem,
	PositionItem,
	RotationItem,
	SizeItem,
} from "./items/LayoutItems";
import {
	MetaDescriptionItem,
	MetaNameItem,
	MetaOpenReferenceItem,
} from "./items/MetaItems";
import { RouteConnectorsItem } from "./items/RouteConnectorsItem";
import {
	FillItem,
	FillOpacityItem,
	RadiusItem,
	StrokeColorItem,
	StrokeDashTypeItem,
	StrokeOpacityItem,
	StrokeWidthItem,
} from "./items/ShapeStyleItems";
import { StackOrderItem } from "./items/StackOrderItem";
import {
	FontColorItem,
	FontFamilyItem,
	FontSizeItem,
	TextAlignItem,
	TextFormatItem,
	TextLayoutItem,
	TextVerticalBasisItem,
	VerticalAlignItem,
} from "./items/TextItems";
import { PropertyPanelOverlayHostContext } from "./PropertyPanelOverlayHostContext";
import {
	PropertyPanelBody,
	PropertyPanelCloseButton,
	PropertyPanelContainer,
	PropertyPanelHeader,
	PropertyPanelSectionBody,
	PropertyPanelSectionChevron,
	PropertyPanelSectionHeader,
	PropertyPanelSectionLabel,
	PropertyPanelTitle,
} from "./PropertyPanelStyled";
import type {
	PropertyPanelBuiltinItemKey,
	PropertyPanelDocumentUpdater,
	PropertyPanelMetaUpdater,
	PropertyPanelTransformUpdater,
} from "./PropertyPanelTypes";
import { isArrangeSectionShown } from "./utils/isArrangeSectionShown";
import { isCanvasSectionShown } from "./utils/isCanvasSectionShown";
import { isGroupingItemShown } from "./utils/isGroupingItemShown";
import { isMetaSectionShown } from "./utils/isMetaSectionShown";
import { isTidyUpSectionShown } from "./utils/isTidyUpSectionShown";
import { resolvePropertyPanelSectionLabel } from "./utils/resolvePropertyPanelSectionLabel";
import { useCanvasLocale } from "../../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasControllerState } from "../../../CanvasTypes";
import {
	commandAction,
	toggleAction,
} from "../../../gestures/handlers/menu/utils/menuActions";
import { useSelectionStyleReader } from "../../../hooks/useSelectionStyleReader";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import { TEXT_EDITOR_FOCUS_SCOPE_PROPS } from "../../editors/TextEditor/TextEditorFocusScope";
import { ChevronRightIcon } from "../../icons/ChevronRightIcon";
import { CloseIcon } from "../../icons/CloseIcon";
import type {
	OpenReferenceHandler,
	StyleIntentUpdater,
} from "../ObjectMenu/ObjectMenuTypes";

type PropertyPanelProps = {
	/** The state the rows read: the draft-grafted objects, so a keystroke mid-edit shows here too. */
	canvasState: CanvasControllerState;
	/** Applies a style change; the same callback the ObjectMenu's own inputs are given. */
	onStyleIntent: StyleIntentUpdater;
	/** States one number of the selection's transform frame. */
	onTransformUpdate: PropertyPanelTransformUpdater;
	/** States one of the document's own settings, for the Canvas section. */
	onDocumentUpdate: PropertyPanelDocumentUpdater;
	/** States one field of the selected object's note, for the Meta section. */
	onMetaUpdate: PropertyPanelMetaUpdater;
	/** The link field has taken the focus `linkFieldFocusRequest` asked for (LINK_FIELD_FOCUSED). Must be stable: the field's effect keys on it. */
	onLinkFieldFocus: () => void;
	/** The host's "open reference" handler; omitted, the Meta section offers no such button. */
	onOpenReference?: OpenReferenceHandler;
};

const CLOSE_ICON_SIZE = 14;
const CHEVRON_SIZE = 12;

/** Identity of the Canvas section: what it collapses under and reads its heading by. */
const CANVAS_SECTION_ID = "canvas";

/**
 * English wording of the Canvas heading, carried here the way a registered
 * section carries its own label — displayed only if a host drops the message.
 */
const CANVAS_SECTION_LABEL = "Canvas";

/**
 * Identity and English wording of the Arrange section: the stacking-order, align
 * and distribute, and grouping commands, which belong to the selection rather
 * than to any type, so the panel adds the section itself after the per-type ones.
 */
const ARRANGE_SECTION_ID = "arrange";
const ARRANGE_SECTION_LABEL = "Arrange";

/**
 * Identity and English wording of the Tidy up section: the automatic layout and
 * line-redrawing commands, which the panel adds itself after the Canvas section
 * with nothing selected and after the Arrange one for a selection. One id for
 * both, so collapsing it in one place collapses it in the other.
 */
const TIDY_UP_SECTION_ID = "tidy-up";
const TIDY_UP_SECTION_LABEL = "Tidy up";

/**
 * Identity and English wording of the Meta section: the note the selected object
 * carries in the document, and the way to the file its `meta.reference` names,
 * which belong to the object rather than to its type, so the panel adds it itself
 * after the per-type sections and the Arrange and Tidy up ones.
 */
const META_SECTION_ID = "meta";
const META_SECTION_LABEL = "Meta";

/**
 * The built-in rows that read nothing but the selection's style, which they get
 * through the reader context. They are not handed the controller state (see
 * {@link BuiltinItemProps}).
 */
const STYLE_ITEM_COMPONENTS = {
	fill: FillItem,
	fillOpacity: FillOpacityItem,
	strokeColor: StrokeColorItem,
	strokeWidth: StrokeWidthItem,
	strokeDashType: StrokeDashTypeItem,
	strokeOpacity: StrokeOpacityItem,
	radius: RadiusItem,
	arrowHeads: ArrowHeadsItem,
	fontFamily: FontFamilyItem,
	fontSize: FontSizeItem,
	fontColor: FontColorItem,
	textAlign: TextAlignItem,
	verticalAlign: VerticalAlignItem,
	textVerticalBasis: TextVerticalBasisItem,
} satisfies Partial<
	Record<
		PropertyPanelBuiltinItemKey,
		React.ComponentType<Pick<BuiltinItemProps, "onStyleIntent">>
	>
>;

type StyleItemKey = keyof typeof STYLE_ITEM_COMPONENTS;

const isStyleItemKey = (
	value: PropertyPanelBuiltinItemKey,
): value is StyleItemKey => value in STYLE_ITEM_COMPONENTS;

/**
 * The rest of the built-in rows, which read the controller state. Between them
 * the two tables hold every {@link PropertyPanelBuiltinItemKey} exactly once, but
 * `textFormat`, whose row takes props of its own (renderBuiltinItem).
 */
const CANVAS_STATE_ITEM_COMPONENTS: Record<
	Exclude<PropertyPanelBuiltinItemKey, StyleItemKey | "textFormat">,
	React.ComponentType<BuiltinItemProps>
> = {
	position: PositionItem,
	size: SizeItem,
	rotation: RotationItem,
	lockAspectRatio: LockAspectRatioItem,
	autoHeight: AutoHeightItem,
	textLayout: TextLayoutItem,
	labelBackgroundColor: LabelFillItem,
};

const renderBuiltinItem = (
	itemKey: PropertyPanelBuiltinItemKey,
	{
		canvasState,
		onStyleIntent,
		onTransformUpdate,
		onLinkFieldFocus,
	}: BuiltinItemProps & Pick<PropertyPanelProps, "onLinkFieldFocus">,
): React.ReactNode => {
	if (itemKey === "textFormat") {
		return (
			<TextFormatItem
				key={itemKey}
				selection={canvasState.selection}
				isLinkFieldFocusRequested={canvasState.linkFieldFocusRequest !== null}
				onStyleIntent={onStyleIntent}
				onLinkFieldFocus={onLinkFieldFocus}
			/>
		);
	}
	if (isStyleItemKey(itemKey)) {
		const StyleItem = STYLE_ITEM_COMPONENTS[itemKey];
		return <StyleItem key={itemKey} onStyleIntent={onStyleIntent} />;
	}
	const CanvasStateItem = CANVAS_STATE_ITEM_COMPONENTS[itemKey];
	return (
		<CanvasStateItem
			key={itemKey}
			canvasState={canvasState}
			onStyleIntent={onStyleIntent}
			onTransformUpdate={onTransformUpdate}
		/>
	);
};

type PropertyPanelAccordionProps = {
	/** Section id; the collapse route (`toggle:{id}`) is built from it. */
	sectionId: string;
	/** Heading text, already resolved against the messages and the locale. */
	label: string;
	isExpanded: boolean;
	children: React.ReactNode;
};

/** One accordion of the sidebar, drawn the same for a selection's sections and for the document's. */
const PropertyPanelAccordion: React.FC<PropertyPanelAccordionProps> = ({
	sectionId,
	label,
	isExpanded,
	children,
}) => (
	<div>
		<PropertyPanelSectionHeader
			type="button"
			aria-expanded={isExpanded}
			data-action={toggleAction(sectionId)}
		>
			<PropertyPanelSectionChevron isExpanded={isExpanded}>
				<ChevronRightIcon width={CHEVRON_SIZE} height={CHEVRON_SIZE} />
			</PropertyPanelSectionChevron>
			<PropertyPanelSectionLabel>{label}</PropertyPanelSectionLabel>
		</PropertyPanelSectionHeader>
		{isExpanded && (
			<PropertyPanelSectionBody>{children}</PropertyPanelSectionBody>
		)}
	</div>
);

/**
 * The properties sidebar: the settings of the current selection, on the opposite
 * edge from the shape library. With nothing selected it holds the Canvas section
 * instead — the document's own settings, which is the panel's empty state. The
 * per-type sections are followed by the Arrange section whenever the selection
 * can be reordered or grouped, and by the Meta section whenever it names a single
 * object — both of which belong to the selection rather than to any of its types.
 * The Tidy up section follows the Canvas section, and the Arrange one when that is
 * shown, unless the canvas registers none of its commands (isTidyUpSectionShown).
 *
 * The panel is one gesture target (`data-kind="menu" data-id="property-panel"`)
 * handled by PropertyPanelHandler: everything inside it — its chrome, the
 * controls of every section, and the dropdowns portalled into it — carries only
 * a data-action. The close button routes through the command system like the
 * toolbar's own toggle; a selection's controls write through the same `set:` /
 * `slider:` / `command:` grammar the floating menu uses and land one history
 * entry; the Canvas section's buttons write the document through `doc:` actions.
 * The fields that take typing opt out of gestures entirely, and so does the
 * "open reference" button, which calls the host rather than the reducer.
 *
 * Open and collapse state are reducer state, so this component is render-only.
 */
const PropertyPanelComponent: React.FC<PropertyPanelProps> = ({
	canvasState,
	onStyleIntent,
	onTransformUpdate,
	onDocumentUpdate,
	onMetaUpdate,
	onLinkFieldFocus,
	onOpenReference,
}) => {
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const readStyle = useSelectionStyleReader(canvasState);
	const sections = usePropertyPanelSections(canvasState);
	const { objectPartKind, command } = useCanvasRegistries();
	const { collapsedSectionIds } = canvasState.propertyPanel;
	const showsCanvasSection = isCanvasSectionShown(canvasState);
	const showsArrangeSection =
		!showsCanvasSection && isArrangeSectionShown(canvasState, objectPartKind);
	const showsTidyUpSection =
		(showsCanvasSection || showsArrangeSection) &&
		isTidyUpSectionShown(command);
	const showsGroupingItem = isGroupingItemShown(canvasState, objectPartKind);
	const showsMetaSection =
		!showsCanvasSection && isMetaSectionShown(canvasState, objectPartKind);
	// State rather than a ref, so the fields re-render once the host element exists.
	const [overlayHost, setOverlayHost] = useState<HTMLElement | null>(null);

	return (
		<PropertyPanelContainer
			ref={setOverlayHost}
			aria-label={messages.propertyPanelTitle}
			data-kind="menu"
			data-id="property-panel"
			{...TEXT_EDITOR_FOCUS_SCOPE_PROPS}
		>
			<PropertyPanelHeader>
				<PropertyPanelTitle>{messages.propertyPanelTitle}</PropertyPanelTitle>
				<PropertyPanelCloseButton
					type="button"
					aria-label={messages.propertyPanelClose}
					title={messages.propertyPanelClose}
					data-action={commandAction("togglePropertyPanel")}
				>
					<CloseIcon width={CLOSE_ICON_SIZE} height={CLOSE_ICON_SIZE} />
				</PropertyPanelCloseButton>
			</PropertyPanelHeader>

			<PropertyPanelBody>
				<SelectionStyleReaderContext.Provider value={readStyle}>
					<PropertyPanelOverlayHostContext.Provider value={overlayHost}>
						{showsCanvasSection && (
							<PropertyPanelAccordion
								sectionId={CANVAS_SECTION_ID}
								label={resolvePropertyPanelSectionLabel(
									CANVAS_SECTION_ID,
									CANVAS_SECTION_LABEL,
									messages,
									locale,
								)}
								isExpanded={!collapsedSectionIds.includes(CANVAS_SECTION_ID)}
							>
								<DocumentNameItem
									meta={canvasState.meta}
									onDocumentUpdate={onDocumentUpdate}
								/>
								<DocumentDescriptionItem
									meta={canvasState.meta}
									onDocumentUpdate={onDocumentUpdate}
								/>
								<BackgroundItem
									background={canvasState.background}
									onDocumentUpdate={onDocumentUpdate}
								/>
								<ViewPaddingItem
									view={canvasState.view}
									onDocumentUpdate={onDocumentUpdate}
								/>
								<ViewOpenItem view={canvasState.view} />
								<ViewScrollItem view={canvasState.view} />
							</PropertyPanelAccordion>
						)}
						{!showsCanvasSection &&
							sections.map((section) => {
								const isExpanded = !collapsedSectionIds.includes(section.id);
								return (
									<PropertyPanelAccordion
										key={section.id}
										sectionId={section.id}
										label={resolvePropertyPanelSectionLabel(
											section.id,
											section.label,
											messages,
											locale,
										)}
										isExpanded={isExpanded}
									>
										{section.items.map((item) => {
											// A plugin row is handed the narrowed props, never the
											// controller state itself.
											if (item.type === "custom") {
												return (
													<item.component
														key={item.id}
														objects={canvasState.objects}
														selection={canvasState.selection}
														multiSelectGroup={canvasState.multiSelectGroup}
														onStyleIntent={onStyleIntent}
														onTransformUpdate={onTransformUpdate}
													/>
												);
											}
											return renderBuiltinItem(item.type, {
												canvasState,
												onStyleIntent,
												onTransformUpdate,
												onLinkFieldFocus,
											});
										})}
									</PropertyPanelAccordion>
								);
							})}
						{showsArrangeSection && (
							<PropertyPanelAccordion
								sectionId={ARRANGE_SECTION_ID}
								label={resolvePropertyPanelSectionLabel(
									ARRANGE_SECTION_ID,
									ARRANGE_SECTION_LABEL,
									messages,
									locale,
								)}
								isExpanded={!collapsedSectionIds.includes(ARRANGE_SECTION_ID)}
							>
								<StackOrderItem canvasState={canvasState} />
								<AlignItem canvasState={canvasState} />
								{showsGroupingItem && (
									<GroupingItem canvasState={canvasState} />
								)}
							</PropertyPanelAccordion>
						)}
						{showsTidyUpSection && (
							<PropertyPanelAccordion
								sectionId={TIDY_UP_SECTION_ID}
								label={resolvePropertyPanelSectionLabel(
									TIDY_UP_SECTION_ID,
									TIDY_UP_SECTION_LABEL,
									messages,
									locale,
								)}
								isExpanded={!collapsedSectionIds.includes(TIDY_UP_SECTION_ID)}
							>
								<AutoLayoutItem canvasState={canvasState} />
								<RouteConnectorsItem canvasState={canvasState} />
							</PropertyPanelAccordion>
						)}
						{showsMetaSection && (
							<PropertyPanelAccordion
								sectionId={META_SECTION_ID}
								label={resolvePropertyPanelSectionLabel(
									META_SECTION_ID,
									META_SECTION_LABEL,
									messages,
									locale,
								)}
								isExpanded={!collapsedSectionIds.includes(META_SECTION_ID)}
							>
								<MetaNameItem
									canvasState={canvasState}
									onMetaUpdate={onMetaUpdate}
								/>
								<MetaDescriptionItem
									canvasState={canvasState}
									onMetaUpdate={onMetaUpdate}
								/>
								{onOpenReference && (
									<MetaOpenReferenceItem
										canvasState={canvasState}
										onOpenReference={onOpenReference}
									/>
								)}
							</PropertyPanelAccordion>
						)}
					</PropertyPanelOverlayHostContext.Provider>
				</SelectionStyleReaderContext.Provider>
			</PropertyPanelBody>
		</PropertyPanelContainer>
	);
};

export const PropertyPanel = memo(PropertyPanelComponent);
