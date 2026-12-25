import React, { memo, useCallback, useRef, useState } from "react";

import { SelectionStyleReaderContext } from "../SelectionStyleReaderContext";
import { useMenuSections } from "./hooks/useMenuSections";
import { useObjectMenuPosition } from "./hooks/useObjectMenuPosition";
import { AlignmentMenu } from "./items/AlignmentMenu";
import { ArrowHeadMenu } from "./items/ArrowHeadMenu";
import { BackgroundColorMenu } from "./items/BackgroundColorMenu";
import { BorderStyleMenu } from "./items/BorderStyleMenu";
import { FontColorMenu } from "./items/FontColorMenu";
import { FontFamilyMenu } from "./items/FontFamilyMenu";
import { FontSizeMenu } from "./items/FontSizeMenu";
import { GroupMenu } from "./items/GroupMenu";
import { LabelFillMenu } from "./items/LabelStyleMenu";
import { LineColorMenu } from "./items/LineColorMenu";
import { LineStyleMenu } from "./items/LineStyleMenu";
import { OpenCanvasMenu } from "./items/OpenCanvasMenu";
import { OpenReferenceMenu } from "./items/OpenReferenceMenu";
import { StrokeColorMenu } from "./items/StrokeColorMenu";
import { TextFormatMenu } from "./items/TextFormatMenu";
import {
	ObjectMenuContainer,
	ObjectMenuSectionRow,
	ObjectMenuWrapper,
} from "./ObjectMenuStyled";
import type {
	ObjectMenuItem,
	StyleIntentUpdater,
	ObjectMenuSection,
	OpenReferenceHandler,
} from "./ObjectMenuTypes";
import { resolveOpenReference } from "./utils/resolveOpenReference";
import { isNestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { OpenCanvasCommand } from "../../../commands/view/OpenCanvasCommand";
import { useSelectionStyleReader } from "../../../hooks/useSelectionStyleReader";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import { readPickedPartStyleIntentKinds } from "../../../selection/readers/readPickedPartStyleIntentKinds";
import { TEXT_EDITOR_FOCUS_SCOPE_PROPS } from "../../editors/TextEditor/TextEditorFocusScope";
import { isGroupingOffered } from "../utils/isGroupingOffered";

type ObjectMenuProps = {
	canvasState: CanvasControllerState;
	onStyleIntent: StyleIntentUpdater;
	/** Closes the open section (CLOSE_OBJECT_MENU_SECTION). Must be stable: the effect closing a section without text keys on it (useCloseSectionWithoutText). */
	onSectionClose: () => void;
	/** The link field has taken the focus `linkFieldFocusRequest` asked for (LINK_FIELD_FOCUSED). Must be stable: the field's effect taking the focus keys on it. */
	onLinkFieldFocus: () => void;
	onOpenReference?: OpenReferenceHandler;
};

const renderItem = (
	item: ObjectMenuItem,
	{
		canvasState,
		onStyleIntent,
		onSectionClose,
		onLinkFieldFocus,
		onOpenReference,
	}: ObjectMenuProps,
): React.ReactNode => {
	switch (item.type) {
		case "arrowHead":
			return (
				<ArrowHeadMenu
					key="arrowHead"
					openSectionId={canvasState.objectMenuOpenId}
				/>
			);
		case "lineColor":
			return (
				<LineColorMenu
					key="lineColor"
					openSectionId={canvasState.objectMenuOpenId}
					onStyleIntent={onStyleIntent}
				/>
			);
		case "lineStyle":
			return (
				<LineStyleMenu
					key="lineStyle"
					openSectionId={canvasState.objectMenuOpenId}
					onStyleIntent={onStyleIntent}
				/>
			);
		case "backgroundColor":
			return (
				<BackgroundColorMenu
					key="backgroundColor"
					openSectionId={canvasState.objectMenuOpenId}
					onStyleIntent={onStyleIntent}
				/>
			);
		case "labelBackgroundColor":
			return (
				<LabelFillMenu
					key="labelBackgroundColor"
					canvasState={canvasState}
					onStyleIntent={onStyleIntent}
				/>
			);
		case "borderColor":
			return (
				<StrokeColorMenu
					key="borderColor"
					openSectionId={canvasState.objectMenuOpenId}
					onStyleIntent={onStyleIntent}
				/>
			);
		case "borderStyle":
			return (
				<BorderStyleMenu
					key="borderStyle"
					openSectionId={canvasState.objectMenuOpenId}
					showRadius={item.radius}
					onStyleIntent={onStyleIntent}
				/>
			);
		case "font":
			return (
				<React.Fragment key="font">
					<FontFamilyMenu openSectionId={canvasState.objectMenuOpenId} />
					<FontSizeMenu
						openSectionId={canvasState.objectMenuOpenId}
						onStyleIntent={onStyleIntent}
					/>
					<FontColorMenu
						openSectionId={canvasState.objectMenuOpenId}
						onStyleIntent={onStyleIntent}
					/>
				</React.Fragment>
			);
		case "textFormat":
			return (
				<TextFormatMenu
					key="textFormat"
					selection={canvasState.selection}
					openSectionId={canvasState.objectMenuOpenId}
					isLinkFieldFocusRequested={canvasState.linkFieldFocusRequest !== null}
					onStyleIntent={onStyleIntent}
					onSectionClose={onSectionClose}
					onLinkFieldFocus={onLinkFieldFocus}
				/>
			);
		case "textAlignment":
			return (
				<AlignmentMenu
					key="textAlignment"
					openSectionId={canvasState.objectMenuOpenId}
					vertical={item.vertical}
				/>
			);
		case "group":
			return <GroupMenu key="group" canvasState={canvasState} />;
		case "openCanvas":
			return <OpenCanvasMenu key="openCanvas" canvasState={canvasState} />;
		case "openReference":
			// The section is only built when the host supplies a handler, but a custom
			// menu definition can name the item without one.
			if (!onOpenReference) {
				return null;
			}
			return (
				<OpenReferenceMenu
					key="openReference"
					canvasState={canvasState}
					onOpenReference={onOpenReference}
				/>
			);
		case "custom":
			return (
				<item.component
					key={item.id}
					objects={canvasState.objects}
					selection={canvasState.selection}
					openSectionId={canvasState.objectMenuOpenId}
					onStyleIntent={onStyleIntent}
				/>
			);
	}
};

const buildSystemSections = (
	canvasState: CanvasControllerState,
	onOpenReference: OpenReferenceHandler | undefined,
	hasOpenCanvasCommand: boolean,
): ObjectMenuSection[] => {
	const systemSections: ObjectMenuSection[] = [];

	if (isGroupingOffered(canvasState)) {
		systemSections.push({
			id: "system-group",
			items: [{ type: "group" }],
		});
	}

	const { objectIds } = canvasState.selection;
	if (
		hasOpenCanvasCommand &&
		objectIds.length === 1 &&
		isNestedCanvasState(canvasState.objects[objectIds[0]])
	) {
		systemSections.push({
			id: "system-open-canvas",
			items: [{ type: "openCanvas" }],
		});
	}

	if (onOpenReference && resolveOpenReference(canvasState) !== null) {
		systemSections.push({
			id: "system-reference",
			items: [{ type: "openReference" }],
		});
	}

	return systemSections;
};

/**
 * Floating menu displayed below the selected object.
 * Placed inside ScrollSyncedOverlay and follows canvas scrolling.
 */
const ObjectMenuComponent: React.FC<ObjectMenuProps> = (props) => {
	const { canvasState, onOpenReference } = props;
	const menuRef = useRef<HTMLDivElement>(null);
	const readStyle = useSelectionStyleReader(canvasState);
	const { objectPartKind, command } = useCanvasRegistries();
	// Reported to the positioning hook, which holds the menu still while it is
	// under the pointer — the Bold toggle resizes an auto-sized text on every
	// press, and the menu must not walk away between two presses.
	// The dropdown panels are DOM children of the container, so moving onto one
	// is not a leave.
	const [isPointerOverMenu, setIsPointerOverMenu] = useState(false);
	const handlePointerEnter = useCallback(() => setIsPointerOverMenu(true), []);
	const handlePointerLeave = useCallback(() => setIsPointerOverMenu(false), []);
	const { shouldRender, x, y } = useObjectMenuPosition(
		canvasState,
		menuRef,
		isPointerOverMenu,
		readStyle,
	);
	// Skip the section computations while the menu is hidden (e.g. during a drag, where
	// canvasState.objects churns every frame) — the result would not be shown anyway.
	const objectSections = useMenuSections(canvasState, shouldRender);
	// None of the system sections acts on a picked part, so they all go while one
	// narrows the menu (readPickedPartStyleIntentKinds) — and likewise while an editor is
	// open, where the menu is there to style the text being edited.
	const showSystemSections =
		shouldRender &&
		readPickedPartStyleIntentKinds(canvasState, objectPartKind) === null;
	const systemSections = showSystemSections
		? buildSystemSections(
				canvasState,
				onOpenReference,
				command.get(OpenCanvasCommand.id) !== undefined,
			)
		: [];
	const allSections = [...objectSections, ...systemSections];

	if (!shouldRender || allSections.length === 0) {
		return null;
	}

	// Since both objectSections and systemSections may contain the same item type,
	// prefer the first occurrence and prevent duplicate rendering
	const renderedItemKeys = new Set<string>();

	// Wrap each section in an ObjectMenuSectionRow. Dividers are drawn in CSS (::before), and
	// empty sections (custom returns null / all items skipped as duplicates) are
	// automatically collapsed along with their divider via `:empty`.
	const sections = allSections.map((section) => {
		const sectionItems: React.ReactNode[] = [];
		section.items.forEach((item) => {
			const key = item.type === "custom" ? item.id : item.type;
			if (renderedItemKeys.has(key)) {
				return;
			}
			renderedItemKeys.add(key);
			sectionItems.push(renderItem(item, props));
		});
		return (
			<ObjectMenuSectionRow key={section.id}>
				{sectionItems}
			</ObjectMenuSectionRow>
		);
	});

	return (
		<ObjectMenuWrapper style={{ left: x, top: y }}>
			<ObjectMenuContainer
				ref={menuRef}
				data-kind="menu"
				data-id="object-menu"
				{...TEXT_EDITOR_FOCUS_SCOPE_PROPS}
				onPointerEnter={handlePointerEnter}
				onPointerLeave={handlePointerLeave}
			>
				<SelectionStyleReaderContext.Provider value={readStyle}>
					{sections}
				</SelectionStyleReaderContext.Provider>
			</ObjectMenuContainer>
		</ObjectMenuWrapper>
	);
};

export const ObjectMenu = memo(ObjectMenuComponent);
