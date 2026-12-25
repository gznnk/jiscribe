import type { ParagraphKind } from "@jiscribe/doc";
import { ParagraphKinds } from "@jiscribe/doc";
import { useRef } from "react";

import { KindList, KindOption, KindPickerButton } from "./PageControlsStyled";
import {
	PARAGRAPH_KIND_MENU_ID,
	PARAGRAPH_KIND_PROPERTY,
} from "./pageMenuActions";
import { PARAGRAPH_KIND_MESSAGE_KEYS } from "./paragraphKindMessageKeys";
import { useCanvasMessages } from "../../../foundation/i18n/CanvasMessagesContext";
import type { SelectionValue } from "../../style/SelectionValue";
import { ChevronDownIcon } from "../../ui/icons/ChevronDownIcon";
import { ObjectMenuDropdownPanel } from "../../ui/menu/ObjectMenu/common/ObjectMenuDropdownPanel";
import { useSubmenuPosition } from "../../ui/menu/ObjectMenu/hooks/useSubmenuPosition";
import { ObjectMenuItemPositioner } from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import { setAction, toggleAction } from "../../utils/menuActions";

const CHEVRON_SIZE = 12;

type ParagraphKindPickerProps = {
	/** The kinds of the paragraphs a pick would change; `none` leaves nothing to pick for. */
	paragraphKind: SelectionValue<ParagraphKind>;
	isOpen: boolean;
};

/** The kind of the paragraphs the caret or the selected text is in, and the list to pick another from. */
export const ParagraphKindPicker: React.FC<ParagraphKindPickerProps> = ({
	paragraphKind,
	isOpen,
}) => {
	const messages = useCanvasMessages();
	const positionerRef = useRef<HTMLDivElement>(null);
	const { submenuRef, placement, offsetX } = useSubmenuPosition(
		positionerRef,
		isOpen,
	);
	const readKindName = (kind: ParagraphKind): string =>
		messages[PARAGRAPH_KIND_MESSAGE_KEYS[kind]];
	const hasParagraph = paragraphKind.kind !== "none";
	const shownNames = {
		none: messages.pageParagraphKind,
		mixed: messages.propertyPanelMixed,
	};
	const shownName =
		paragraphKind.kind === "single"
			? readKindName(paragraphKind.value)
			: shownNames[paragraphKind.kind];
	return (
		<ObjectMenuItemPositioner ref={positionerRef}>
			<KindPickerButton
				type="button"
				disabled={!hasParagraph}
				aria-label={
					hasParagraph
						? `${messages.pageParagraphKind}: ${shownName}`
						: shownName
				}
				aria-expanded={isOpen}
				title={messages.pageParagraphKind}
				data-testid="page-kind-picker"
				data-action={toggleAction(PARAGRAPH_KIND_MENU_ID)}
			>
				{shownName}
				<ChevronDownIcon width={CHEVRON_SIZE} height={CHEVRON_SIZE} />
			</KindPickerButton>
			{isOpen && (
				<ObjectMenuDropdownPanel
					ref={submenuRef}
					placement={placement}
					offsetX={offsetX}
				>
					<KindList>
						{ParagraphKinds.map((kind) => {
							const isCurrent =
								paragraphKind.kind === "single" && paragraphKind.value === kind;
							return (
								<KindOption
									key={kind}
									type="button"
									isCurrent={isCurrent}
									aria-current={isCurrent}
									data-action={setAction(PARAGRAPH_KIND_PROPERTY, kind)}
								>
									{readKindName(kind)}
								</KindOption>
							);
						})}
					</KindList>
				</ObjectMenuDropdownPanel>
			)}
		</ObjectMenuItemPositioner>
	);
};
