// PROTOTYPE (word mode): the floating menu over a stretch of a paragraph's text.
// Built from the ObjectMenu's own parts (container, section rows, buttons,
// dropdown panel, colour swatches), so it reads as the same menu a shape's
// text gets; only the items and the anchor (the DOM selection, not the
// object's box) are word-mode's own.
import { readRichTextRangeStyle } from "@jiscribe/doc/rules/text/rich/richText";
import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";

import { WordCodeIcon, WordHighlightIcon, WordLinkIcon } from "./wordIcons";
import { theme } from "../../../foundation/theme/themeTokens";
import type { CanvasControllerState } from "../../CanvasTypes";
import { useCanvasViewportElementRef } from "../../CanvasViewportElementRefContext";
import { toggleAction } from "../../gestures/handlers/menu/utils/menuActions";
import { TEXT_EDITOR_FOCUS_SCOPE_PROPS } from "../../ui/editors/TextEditor/TextEditorFocusScope";
import { BoldIcon } from "../../ui/icons/BoldIcon";
import { FontColorIcon } from "../../ui/icons/FontColorIcon";
import { ItalicIcon } from "../../ui/icons/ItalicIcon";
import { StrikethroughIcon } from "../../ui/icons/StrikethroughIcon";
import { TOOLBAR_PILL_BOTTOM } from "../../ui/menu/floatingBarLayout";
import { useTextFormatToggles } from "../../ui/menu/hooks/useTextFormatToggles";
import {
	AutoButton,
	ColorGrid,
	ColorInputRow,
	ColorPickerContainer,
	ColorSwatch,
	ColorTextInput,
} from "../../ui/menu/ObjectMenu/common/ObjectMenuColorPickerGrid/ObjectMenuColorPickerGridStyled";
import { ObjectMenuDropdownPanel } from "../../ui/menu/ObjectMenu/common/ObjectMenuDropdownPanel";
import { useSubmenuPosition } from "../../ui/menu/ObjectMenu/hooks/useSubmenuPosition";
import {
	ObjectMenuButton,
	ObjectMenuContainer,
	ObjectMenuItemPositioner,
	ObjectMenuSectionRow,
	ObjectMenuWrapper,
} from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import {
	getWordBridge,
	isWordParagraph,
	type WordInlineMark,
} from "../wordMode";

/** The two text colours and the one highlight the document offers. */
const WORD_TEXT_COLORS = [
	{ value: "#c0392b", name: "赤" },
	{ value: "#1f6fd1", name: "青" },
] as const;
const WORD_HIGHLIGHT_COLOR = "#fff3a3";

const COLOR_SECTION_ID = "word-font-color";
const HIGHLIGHT_SECTION_ID = "word-highlight";
const LINK_SECTION_ID = "word-link";

/** Gap in px between the selected text and the menu. */
const GAP_FROM_SELECTION = 10;
/** Margin in px kept from the canvas viewport's sides. */
const VIEWPORT_MARGIN = 8;

const applyMark = (mark: WordInlineMark) =>
	getWordBridge()?.dispatch({ type: "WORD", op: { kind: "inline", mark } });

/** Swatches and buttons that skip the gesture system and run their onClick. */
const CLICK_ONLY = { "data-gesture": "none" } as const;

type DropdownItemProps = {
	sectionId: string;
	openSectionId: string | null;
	title: string;
	isActive: boolean;
	testId: string;
	icon: React.ReactNode;
	children: React.ReactNode;
};

/** A button opening an ObjectMenu dropdown panel, as FontColorMenu does. */
const DropdownItem: React.FC<DropdownItemProps> = ({
	sectionId,
	openSectionId,
	title,
	isActive,
	testId,
	icon,
	children,
}) => {
	const menuItemRef = useRef<HTMLDivElement>(null);
	const isOpen = openSectionId === sectionId;
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		menuItemRef,
		isOpen,
	);
	return (
		<ObjectMenuItemPositioner ref={menuItemRef}>
			<ObjectMenuButton
				isActive={isOpen || isActive}
				data-action={toggleAction(sectionId)}
				data-testid={testId}
				title={title}
				aria-pressed={isActive}
			>
				{icon}
			</ObjectMenuButton>
			{isOpen && (
				<ObjectMenuDropdownPanel
					ref={submenuRef}
					placement={placement}
					offsetX={offsetX}
				>
					{children}
				</ObjectMenuDropdownPanel>
			)}
		</ObjectMenuItemPositioner>
	);
};

/** The URL field of the link dropdown. */
const LinkPanel: React.FC<{ currentUrl: string | undefined }> = ({
	currentUrl,
}) => {
	const [url, setUrl] = useState(currentUrl ?? "https://");
	const isValid = url.trim() !== "";
	const submit = () => {
		if (isValid) {
			applyMark({ mark: "link", url: url.trim() });
		}
	};
	return (
		<ColorPickerContainer>
			<ColorInputRow style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
				<ColorTextInput
					isValid={isValid}
					value={url}
					style={{ width: 240, textAlign: "left" }}
					onChange={(event) => setUrl(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							submit();
						}
					}}
					data-testid="word-link-url"
					autoFocus
				/>
				<AutoButton
					type="button"
					selected
					{...CLICK_ONLY}
					onClick={submit}
					data-testid="word-link-apply"
				>
					適用
				</AutoButton>
				{currentUrl !== undefined && (
					<AutoButton
						type="button"
						selected={false}
						{...CLICK_ONLY}
						onClick={() => applyMark({ mark: "link", url: "" })}
						data-testid="word-link-remove"
					>
						解除
					</AutoButton>
				)}
			</ColorInputRow>
		</ColorPickerContainer>
	);
};

type WordTextMenuProps = {
	canvasState: CanvasControllerState;
};

/**
 * The menu a paragraph's selected text gets: Bold / Italic / Strikethrough (the
 * canvas's own format commands), inline code and link, and the document's
 * colours. Drawn only while the editor holds a non-empty range; placed above
 * the range, below it when there is no room above.
 */
const WordTextMenuComponent: React.FC<WordTextMenuProps> = ({
	canvasState,
}) => {
	const wrapperRef = useRef<HTMLDivElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const viewportElementRef = useCanvasViewportElementRef();
	const toggles = useTextFormatToggles();
	const [position, setPosition] = useState<{ x: number; y: number } | null>(
		null,
	);
	const [isPointerOverMenu, setIsPointerOverMenu] = useState(false);
	const handlePointerEnter = useCallback(() => setIsPointerOverMenu(true), []);
	const handlePointerLeave = useCallback(() => setIsPointerOverMenu(false), []);

	const { mode, selection, objects, objectMenuOpenId, viewport } = canvasState;
	const draft = mode.kind === "textEdit" ? mode.draft : null;
	const range = draft?.selection;
	const paragraphId = selection.objectIds[0];
	const isShown =
		draft !== null &&
		range !== undefined &&
		range.start !== range.end &&
		paragraphId !== undefined &&
		isWordParagraph(paragraphId, objects) &&
		canvasState.drag === null &&
		canvasState.contextMenuPosition === null;
	// Held still while the menu is in use, as the ObjectMenu holds its anchor:
	// a mark can re-wrap the paragraph and move the range under the pointer.
	const isMenuInUse = objectMenuOpenId !== null || isPointerOverMenu;

	useLayoutEffect(() => {
		if (!isShown) {
			setPosition(null);
			return;
		}
		if (isMenuInUse && position !== null) {
			return;
		}
		const wrapper = wrapperRef.current;
		const overlay = wrapper?.parentElement;
		const menu = menuRef.current;
		const domSelection = window.getSelection();
		if (
			!wrapper ||
			!overlay ||
			!menu ||
			!domSelection ||
			domSelection.rangeCount === 0
		) {
			return;
		}
		const rangeRect = domSelection.getRangeAt(0).getBoundingClientRect();
		if (rangeRect.width === 0 && rangeRect.height === 0) {
			return;
		}
		const overlayRect = overlay.getBoundingClientRect();
		const viewportRect =
			viewportElementRef?.current?.getBoundingClientRect() ?? overlayRect;
		const menuWidth = menu.offsetWidth;
		const menuHeight = menu.offsetHeight;
		// Above the range unless that runs under the toolbar pills.
		let top = rangeRect.top - GAP_FROM_SELECTION - menuHeight;
		if (top < viewportRect.top + TOOLBAR_PILL_BOTTOM) {
			top = rangeRect.bottom + GAP_FROM_SELECTION;
		}
		const minLeft = viewportRect.left + VIEWPORT_MARGIN;
		const maxLeft = viewportRect.right - VIEWPORT_MARGIN - menuWidth;
		const left = Math.min(
			Math.max(rangeRect.left + rangeRect.width / 2 - menuWidth / 2, minLeft),
			Math.max(minLeft, maxLeft),
		);
		const next = {
			x: Math.round(left - overlayRect.left),
			y: Math.round(top - overlayRect.top),
		};
		setPosition((previous) =>
			previous?.x === next.x && previous.y === next.y ? previous : next,
		);
		// position is read only to know whether one was taken already.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		isShown,
		isMenuInUse,
		range?.start,
		range?.end,
		draft?.text,
		viewport,
		viewportElementRef,
	]);

	if (!isShown || draft === null || range === undefined) {
		return null;
	}

	const shared = readRichTextRangeStyle(draft.text, range.start, range.end, {});
	const isCode = shared.code !== undefined;
	const link = shared.link;
	const fontColor = shared.fontColor;
	const isHighlighted = shared.highlight !== undefined;
	const pickedColor = WORD_TEXT_COLORS.find(
		(color) => color.value === fontColor,
	);

	return (
		<ObjectMenuWrapper
			ref={wrapperRef}
			style={{
				left: position?.x ?? 0,
				top: position?.y ?? 0,
				visibility: position === null ? "hidden" : undefined,
			}}
		>
			<ObjectMenuContainer
				ref={menuRef}
				data-kind="menu"
				data-id="object-menu"
				data-testid="word-text-menu"
				{...TEXT_EDITOR_FOCUS_SCOPE_PROPS}
				onPointerEnter={handlePointerEnter}
				onPointerLeave={handlePointerLeave}
			>
				<ObjectMenuSectionRow>
					<ObjectMenuButton
						isActive={toggles.bold.isActive}
						aria-pressed={toggles.bold.isActive}
						data-action={toggles.bold.action}
						data-testid="word-bold"
						title="太字 (Ctrl+B)"
					>
						<BoldIcon title="太字" />
					</ObjectMenuButton>
					<ObjectMenuButton
						isActive={toggles.italic.isActive}
						aria-pressed={toggles.italic.isActive}
						data-action={toggles.italic.action}
						data-testid="word-italic"
						title="斜体 (Ctrl+I)"
					>
						<ItalicIcon title="斜体" />
					</ObjectMenuButton>
					<ObjectMenuButton
						isActive={toggles.strikethrough.isActive}
						aria-pressed={toggles.strikethrough.isActive}
						data-action={toggles.strikethrough.action}
						data-testid="word-strike"
						title="取り消し線"
					>
						<StrikethroughIcon title="取り消し線" />
					</ObjectMenuButton>
				</ObjectMenuSectionRow>
				<ObjectMenuSectionRow>
					<ObjectMenuButton
						isActive={isCode}
						aria-pressed={isCode}
						{...CLICK_ONLY}
						onClick={() => applyMark({ mark: "code" })}
						data-testid="word-code"
						title="インラインコード"
					>
						<WordCodeIcon />
					</ObjectMenuButton>
					<DropdownItem
						sectionId={LINK_SECTION_ID}
						openSectionId={objectMenuOpenId}
						title="リンク"
						isActive={link !== undefined}
						testId="word-link"
						icon={<WordLinkIcon />}
					>
						<LinkPanel currentUrl={link} />
					</DropdownItem>
				</ObjectMenuSectionRow>
				<ObjectMenuSectionRow>
					<DropdownItem
						sectionId={COLOR_SECTION_ID}
						openSectionId={objectMenuOpenId}
						title="文字色"
						isActive={false}
						testId="word-font-color"
						icon={
							<FontColorIcon
								title="文字色"
								underlineColor={fontColor ?? theme.foreground}
							/>
						}
					>
						<ColorPickerContainer style={{ minWidth: 152 }}>
							<ColorGrid
								style={{
									gridTemplateColumns: `repeat(${WORD_TEXT_COLORS.length}, 24px)`,
								}}
							>
								{WORD_TEXT_COLORS.map((color) => (
									<ColorSwatch
										key={color.value}
										swatchColor={color.value}
										selected={pickedColor === color}
										{...CLICK_ONLY}
										onClick={
											pickedColor === color
												? undefined
												: () => applyMark({ mark: "color", color: color.value })
										}
										data-testid={`word-color-${color.value}`}
										title={color.name}
									/>
								))}
							</ColorGrid>
							<ColorInputRow>
								<AutoButton
									type="button"
									selected={fontColor === undefined}
									{...CLICK_ONLY}
									onClick={() => applyMark({ mark: "color", color: "" })}
									data-testid="word-color-default"
									style={{ flex: 1, whiteSpace: "nowrap" }}
								>
									既定に戻す
								</AutoButton>
							</ColorInputRow>
						</ColorPickerContainer>
					</DropdownItem>
					<DropdownItem
						sectionId={HIGHLIGHT_SECTION_ID}
						openSectionId={objectMenuOpenId}
						title="蛍光ペン"
						isActive={false}
						testId="word-highlight"
						icon={
							<WordHighlightIcon
								barColor={
									isHighlighted ? WORD_HIGHLIGHT_COLOR : theme.borderSubtle
								}
							/>
						}
					>
						<ColorPickerContainer style={{ minWidth: 152 }}>
							<ColorGrid style={{ gridTemplateColumns: "24px" }}>
								<ColorSwatch
									swatchColor={WORD_HIGHLIGHT_COLOR}
									selected={isHighlighted}
									{...CLICK_ONLY}
									onClick={
										isHighlighted
											? undefined
											: () =>
													applyMark({
														mark: "highlight",
														color: WORD_HIGHLIGHT_COLOR,
													})
									}
									data-testid="word-highlight-yellow"
									title="黄"
								/>
							</ColorGrid>
							<ColorInputRow>
								<AutoButton
									type="button"
									selected={false}
									{...CLICK_ONLY}
									onClick={() => applyMark({ mark: "highlight", color: "" })}
									data-testid="word-highlight-clear"
									style={{ flex: 1, whiteSpace: "nowrap" }}
								>
									消す
								</AutoButton>
							</ColorInputRow>
						</ColorPickerContainer>
					</DropdownItem>
				</ObjectMenuSectionRow>
			</ObjectMenuContainer>
		</ObjectMenuWrapper>
	);
};

export const WordTextMenu = memo(WordTextMenuComponent);
