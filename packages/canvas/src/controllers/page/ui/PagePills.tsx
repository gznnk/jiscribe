import type { ParagraphKind } from "@jiscribe/doc";
import { Fragment, memo, useMemo } from "react";

import { TOGGLE_HEADING_NUMBERS_ID } from "./pageMenuActions";
import { ParagraphKindPicker } from "./ParagraphKindPicker";
import { filterPageToolbar } from "./utils/filterPageToolbar";
import { useCanvasMessages } from "../../../foundation/i18n/CanvasMessagesContext";
import type { ExecutableCommand } from "../../commands/CommandTypes";
import { RedoCommand } from "../../commands/history/RedoCommand";
import { UndoCommand } from "../../commands/history/UndoCommand";
import { ShortcutHelpCommand } from "../../commands/view/ShortcutHelpCommand";
import type { SelectionValue } from "../../style/SelectionValue";
import { HeadingNumbersIcon } from "../../ui/icons/HeadingNumbersIcon";
import { ToolbarCommandButton } from "../../ui/menu/Toolbar/ToolbarCommandButton";
import {
	ToolbarCommandStateContext,
	type ToolbarCommandStateResolver,
} from "../../ui/menu/Toolbar/ToolbarCommandStateContext";
import type { ToolbarSection } from "../../ui/menu/Toolbar/toolbarSections";
import {
	ToolbarDivider,
	ToolbarGroup,
	ToolbarHostSlot,
	ToolbarPill,
	ToolbarToggleButton,
} from "../../ui/menu/Toolbar/ToolbarStyled";
import type { ResolvedToolbarItem } from "../../ui/menu/Toolbar/utils/resolveToolbarSections";
import { commandAction } from "../../utils/menuActions";
import { PAGE_CONTROL_ATTRIBUTE } from "../pageDomAttributes";

const PILL_PROPS = { [PAGE_CONTROL_ATTRIBUTE]: "pill" };

const renderItem = (item: ResolvedToolbarItem): React.ReactNode => {
	switch (item.type) {
		case "command":
			return <ToolbarCommandButton {...item} />;
		case "slot":
			return <ToolbarHostSlot data-gesture="none">{item.node}</ToolbarHostSlot>;
		default:
			return <ToolbarDivider />;
	}
};

type PagePillsProps = {
	/** The host's `toolbar.sections`. */
	sections: ToolbarSection[] | undefined;
	paragraphKind: SelectionValue<ParagraphKind>;
	hasHeadingNumbers: boolean;
	isKindMenuOpen: boolean;
	isUndoOffered: boolean;
	isRedoOffered: boolean;
};

/**
 * The two pills over the top corners of a page: what is left of the host's toolbar
 * (filterPageToolbar), and on the left the kind of the paragraphs and the numbers of the
 * headings after it. What a button does is read off its `data-action` (createPagePresses).
 */
const PagePillsComponent: React.FC<PagePillsProps> = ({
	sections,
	paragraphKind,
	hasHeadingNumbers,
	isKindMenuOpen,
	isUndoOffered,
	isRedoOffered,
}) => {
	const messages = useCanvasMessages();
	const pills = useMemo(() => filterPageToolbar(sections), [sections]);
	const resolveCommand = useMemo<ToolbarCommandStateResolver>(() => {
		const commandStates = new Map(
			(
				[
					[UndoCommand, isUndoOffered],
					[RedoCommand, isRedoOffered],
					[ShortcutHelpCommand, true],
				] as [ExecutableCommand, boolean][]
			).map(([command, enabled]) => [command.id, { command, enabled }]),
		);
		return (commandId) => commandStates.get(commandId) ?? null;
	}, [isUndoOffered, isRedoOffered]);

	const renderSections = (side: "start" | "end"): React.ReactNode[] =>
		pills[side].map(({ id, items }) => (
			<ToolbarGroup key={id}>
				{items.map((item, index) => (
					<Fragment key={item.type === "slot" ? `slot:${item.id}` : index}>
						{renderItem(item)}
					</Fragment>
				))}
			</ToolbarGroup>
		));

	return (
		<ToolbarCommandStateContext value={resolveCommand}>
			<ToolbarPill
				edge="start"
				data-testid="toolbar-pill:start"
				{...PILL_PROPS}
			>
				{renderSections("start")}
				<ToolbarGroup>
					{pills.start.length > 0 && <ToolbarDivider />}
					<ParagraphKindPicker
						paragraphKind={paragraphKind}
						isOpen={isKindMenuOpen}
					/>
					<ToolbarToggleButton
						type="button"
						aria-label={messages.pageHeadingNumbers}
						title={messages.pageHeadingNumbers}
						aria-pressed={hasHeadingNumbers}
						data-action={commandAction(TOGGLE_HEADING_NUMBERS_ID)}
						isOpen={hasHeadingNumbers}
					>
						<HeadingNumbersIcon />
					</ToolbarToggleButton>
				</ToolbarGroup>
			</ToolbarPill>
			{pills.end.length > 0 && (
				<ToolbarPill edge="end" data-testid="toolbar-pill:end" {...PILL_PROPS}>
					{renderSections("end")}
				</ToolbarPill>
			)}
		</ToolbarCommandStateContext>
	);
};

export const PagePills = memo(PagePillsComponent);
