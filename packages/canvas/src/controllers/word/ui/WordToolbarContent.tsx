// PROTOTYPE (word mode): what the page puts in the canvas toolbar's pill (a
// `slot` item): the paragraph kind of the paragraph at the caret, and the
// blocks to insert. Drawn with the toolbar's and the ObjectMenu's own parts, so
// the pill looks like the canvas's own.
import styled from "@emotion/styled";
import { memo, useEffect, useRef, useState } from "react";

import { WordImageIcon, WordTableIcon } from "./wordIcons";
import { theme } from "../../../foundation/theme/themeTokens";
import { TEXT_EDITOR_FOCUS_SCOPE_PROPS } from "../../ui/editors/TextEditor/TextEditorFocusScope";
import { ChevronDownIcon } from "../../ui/icons/ChevronDownIcon";
import { ShapesIcon } from "../../ui/icons/ShapesIcon";
import { ObjectMenuDropdownPanel } from "../../ui/menu/ObjectMenu/common/ObjectMenuDropdownPanel";
import {
	FontFamilyList,
	FontFamilyListOption,
} from "../../ui/menu/ObjectMenu/common/ObjectMenuFontFamilyList/ObjectMenuFontFamilyListStyled";
import { useSubmenuPosition } from "../../ui/menu/ObjectMenu/hooks/useSubmenuPosition";
import { ObjectMenuItemPositioner } from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import { useToolbarCommandState } from "../../ui/menu/Toolbar/ToolbarCommandStateContext";
import {
	ToolbarDivider,
	ToolbarIconButton,
} from "../../ui/menu/Toolbar/ToolbarStyled";
import { WORD_KINDS, type WordKind } from "../wordLayout";
import {
	getWordBridge,
	isWordParagraph,
	readWordParagraphKind,
	type WordOp,
} from "../wordMode";

/** The names the kinds are shown under. */
const WORD_KIND_LABELS: Record<WordKind, string> = {
	title: "表題",
	h1: "見出し 1",
	h2: "見出し 2",
	h3: "見出し 3",
	body: "本文",
	bullet: "箇条書き",
	numbered: "番号付きリスト",
	quote: "引用",
	code: "コードブロック",
	figCaption: "図の説明文",
	tableCaption: "表の説明文",
};

/** The toolbar's icon button widened to carry the current kind's name. */
const KindButton = styled(ToolbarIconButton)<{ isOpen: boolean }>`
	width: auto;
	min-width: 136px;
	padding: 0 6px 0 10px;
	gap: 6px;
	justify-content: space-between;
	font-size: 13px;
	color: ${theme.foreground};
	border-color: ${(props) => (props.isOpen ? theme.accent : "transparent")};
	background: ${(props) =>
		props.isOpen ? theme.surfaceActive : "transparent"};
`;

const word = (op: WordOp) => getWordBridge()?.dispatch({ type: "WORD", op });

/** The paragraph the kind applies to: the one selected or being edited. */
const readCurrentKind = (): WordKind | null => {
	const state = getWordBridge()?.getState();
	const id = state?.selection.objectIds[0];
	if (
		!state ||
		state.selection.objectIds.length !== 1 ||
		id === undefined ||
		!isWordParagraph(id, state.objects)
	) {
		return null;
	}
	return readWordParagraphKind(id, state.objects);
};

type WordToolbarContentProps = {
	/** Opens the host's file picker; the host inserts the image it reads. */
	onInsertImage: () => void;
};

const WordToolbarContentComponent: React.FC<WordToolbarContentProps> = ({
	onInsertImage,
}) => {
	// Subscribed only to re-render with the canvas: the context is rebuilt on
	// every Canvas render, and the kind is read off the bridge's live state.
	useToolbarCommandState();
	const kind = readCurrentKind();
	const [isOpen, setIsOpen] = useState(false);
	const positionerRef = useRef<HTMLDivElement>(null);
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		positionerRef,
		isOpen,
	);

	useEffect(() => {
		if (!isOpen) {
			return;
		}
		const closeOutside = (event: PointerEvent) => {
			if (!positionerRef.current?.contains(event.target as Node)) {
				setIsOpen(false);
			}
		};
		document.addEventListener("pointerdown", closeOutside, true);
		return () =>
			document.removeEventListener("pointerdown", closeOutside, true);
	}, [isOpen]);

	return (
		<div
			style={{ display: "flex", alignItems: "center", gap: 4 }}
			{...TEXT_EDITOR_FOCUS_SCOPE_PROPS}
			data-testid="word-toolbar"
		>
			<ObjectMenuItemPositioner ref={positionerRef}>
				<KindButton
					type="button"
					isOpen={isOpen}
					disabled={kind === null}
					title="段落の種類"
					data-testid="word-kind"
					data-kind-value={kind ?? ""}
					onClick={() => setIsOpen((open) => !open)}
				>
					<span>{kind === null ? "段落の種類" : WORD_KIND_LABELS[kind]}</span>
					<ChevronDownIcon width={14} height={14} />
				</KindButton>
				{isOpen && kind !== null && (
					<ObjectMenuDropdownPanel
						ref={submenuRef}
						placement={placement}
						offsetX={offsetX}
						data-testid="word-kind-panel"
					>
						<FontFamilyList>
							{WORD_KINDS.map((option) => (
								<FontFamilyListOption
									key={option}
									type="button"
									isActive={option === kind}
									data-testid={`word-kind-option-${option}`}
									onClick={() => {
										setIsOpen(false);
										word({ kind: "setKind", wordKind: option });
									}}
								>
									{WORD_KIND_LABELS[option]}
								</FontFamilyListOption>
							))}
						</FontFamilyList>
					</ObjectMenuDropdownPanel>
				)}
			</ObjectMenuItemPositioner>
			<ToolbarDivider />
			<ToolbarIconButton
				type="button"
				title="図を挿入"
				aria-label="図を挿入"
				data-testid="word-insert-diagram"
				onClick={() => word({ kind: "insertFigure" })}
			>
				<ShapesIcon />
			</ToolbarIconButton>
			<ToolbarIconButton
				type="button"
				title="表を挿入（3×3）"
				aria-label="表を挿入"
				data-testid="word-insert-table"
				onClick={() => word({ kind: "insertTable" })}
			>
				<WordTableIcon />
			</ToolbarIconButton>
			<ToolbarIconButton
				type="button"
				title="画像を挿入"
				aria-label="画像を挿入"
				data-testid="word-insert-image"
				onClick={onInsertImage}
			>
				<WordImageIcon />
			</ToolbarIconButton>
		</div>
	);
};

/** PROTOTYPE (word mode): the page's tools, for a `slot` item of the canvas toolbar. */
export const WordToolbarContent = memo(WordToolbarContentComponent);
