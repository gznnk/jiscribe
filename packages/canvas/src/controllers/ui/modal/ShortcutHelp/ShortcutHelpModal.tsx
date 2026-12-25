import { Fragment } from "react";

import {
	Body,
	CategoryTitle,
	KeyCap,
	KeyGroup,
	RowLabel,
} from "./ShortcutHelpStyled";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import { ModalShell } from "../ModalShell";

/** One row: what a shortcut does, and its keys, each drawn as a cap. */
export type ShortcutEntry = {
	id: string;
	label: string;
	tokens: readonly string[];
};

/** Rows under one heading. */
export type ShortcutGroup = {
	/** Unique among the groups shown together. */
	title: string;
	entries: readonly ShortcutEntry[];
};

type ShortcutHelpModalProps = {
	groups: readonly ShortcutGroup[];
	onClose: () => void;
};

/**
 * Modal that lists keyboard shortcuts in groups.
 * Closes on backdrop click or the close button.
 */
export const ShortcutHelpModal: React.FC<ShortcutHelpModalProps> = ({
	groups,
	onClose,
}) => {
	const messages = useCanvasMessages();

	return (
		<ModalShell
			title={messages.shortcutHelpTitle}
			closeLabel={messages.shortcutHelpClose}
			onClose={onClose}
			testId="shortcut-help"
			panelWidth={400}
			// Fix the height so the size does not change with the number of rows
			panelHeight={560}
		>
			{/* native-wheel: when scrollable, natively scroll itself rather than the canvas */}
			<Body data-gesture="native-wheel">
				{groups.map((group) => (
					<Fragment key={group.title}>
						<CategoryTitle>{group.title}</CategoryTitle>
						{group.entries.map((entry) => (
							<Fragment key={entry.id}>
								<RowLabel data-testid={`shortcut-help:${entry.id}`}>
									{entry.label}
								</RowLabel>
								<KeyGroup>
									{entry.tokens.map((token, index) => (
										<KeyCap key={`${entry.id}-${index}`}>{token}</KeyCap>
									))}
								</KeyGroup>
							</Fragment>
						))}
					</Fragment>
				))}
			</Body>
		</ModalShell>
	);
};
