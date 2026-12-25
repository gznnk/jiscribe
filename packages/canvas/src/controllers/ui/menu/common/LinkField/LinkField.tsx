import { isTextLinkUrl } from "@jiscribe/doc";
import { memo, useId, useLayoutEffect, useRef, useState } from "react";

import { completeTextLinkUrl } from "./completeTextLinkUrl";
import {
	LinkFieldControls,
	LinkFieldInputBox,
	LinkFieldOpenAnchor,
	LinkFieldRefusal,
	LinkFieldRoot,
} from "./LinkFieldStyled";
import { useNativeKeyDown } from "./useNativeKeyDown";
import { useCanvasMessages } from "../../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasSelection } from "../../../../selection/CanvasSelection";
import { readSelectionKey } from "../../../../selection/readers/readSelectionKey";
import {
	isMixedSelectionValue,
	selectionMixedValues,
	selectionValueOr,
} from "../../../../style/SelectionValue";
import { OpenReferenceIcon } from "../../../icons/OpenReferenceIcon";
import { RemoveLinkIcon } from "../../../icons/RemoveLinkIcon";
import type { StyleIntentUpdater } from "../../ObjectMenu/ObjectMenuTypes";
import {
	PropertyIconButton,
	PropertyTextFieldInput,
} from "../../PropertyPanel/common/PropertyControlsStyled";
import { useCommitOnOutsidePointerDown } from "../../PropertyPanel/common/useCommitOnOutsidePointerDown";
import { useSelectionStyle } from "../../SelectionStyleReaderContext";

const BUTTON_ICON_SIZE = 16;

type LinkFieldControlProps = {
	/** Whether the field is to take the focus (`linkFieldFocusRequest`); being mounted is no reason to. */
	isFocusRequested: boolean;
	/** The field has taken the focus it was asked to, so the request is spent. */
	onFocused: () => void;
	onStyleIntent: StyleIntentUpdater;
	/**
	 * Closes the panel the field opens in, once it is done with: Enter that was not
	 * refused, Escape, Remove. Omitted for a field that is always there (the
	 * sidebar's), which also scrolls into view as it is asked to take the focus.
	 */
	onClose?: () => void;
};

/**
 * Leaves the focus where it is under a press on a button: taking it off the input
 * would write what is typed there first, as an edit of its own. Both events are
 * prevented (see PropertyNumberField's keepFocus for why).
 */
const keepFocus = (event: React.MouseEvent): void => {
	event.preventDefault();
};

const LinkFieldControl: React.FC<LinkFieldControlProps> = ({
	isFocusRequested,
	onFocused,
	onStyleIntent,
	onClose,
}) => {
	const messages = useCanvasMessages();
	const refusalId = useId();
	const rootRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	const link = useSelectionStyle("link");
	const selectedUrl = selectionValueOr(link, "");
	const linkedUrls = (
		selectionMixedValues(link) ?? [selectionValueOr(link, undefined)]
	).filter((url) => url !== undefined);

	// What is typed and not committed yet; null shows the selection's own link. The
	// ref is what a commit reads: Enter commits and then gives up the focus, whose
	// blur commits again before a render.
	const [typed, setTyped] = useState<string | null>(null);
	const typedRef = useRef(typed);
	const [isRefused, setIsRefused] = useState(false);
	const changeTyped = (nextTyped: string | null): void => {
		typedRef.current = nextTyped;
		setTyped(nextTyped);
		setIsRefused(false);
	};

	const isFloating = onClose !== undefined;
	useLayoutEffect(() => {
		const input = inputRef.current;
		if (!isFocusRequested || input === null) {
			return;
		}
		input.focus({ preventScroll: isFloating });
		input.select();
		onFocused();
	}, [isFocusRequested, isFloating, onFocused]);

	/**
	 * Writes what is typed where it changes the link, and shows the selection's link
	 * again.
	 *
	 * @returns False when what is typed makes no URL: nothing is written and it
	 *   stays typed
	 */
	const commitTyped = (): boolean => {
		const address = typedRef.current?.trim() ?? selectedUrl;
		// The empty field a selection with no one link starts from is among the
		// unchanged ones, so emptying it again takes nothing off.
		const url =
			address === selectedUrl || address === ""
				? address
				: completeTextLinkUrl(address);
		if (url === null) {
			return false;
		}
		changeTyped(null);
		// The history records an edit even where it changes nothing, dropping the redo
		// stack with it.
		if (url !== selectedUrl) {
			onStyleIntent({ kind: "link", url: url === "" ? undefined : url }, true);
		}
		return true;
	};

	const commitOrDiscardTyped = (): void => {
		if (!commitTyped()) {
			changeTyped(null);
		}
	};
	useCommitOnOutsidePointerDown(rootRef, commitOrDiscardTyped);

	/** Gives up the focus before the field goes, so the open text editor takes it back (TextEditor). */
	const leave = (): void => {
		const focused = document.activeElement;
		if (focused instanceof HTMLElement && rootRef.current?.contains(focused)) {
			focused.blur();
		}
		onClose?.();
	};

	const handleKeyDown = (event: KeyboardEvent): void => {
		// Mid composition every key belongs to the IME.
		if (event.isComposing) {
			return;
		}
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			changeTyped(null);
			leave();
			return;
		}
		if (event.target !== inputRef.current) {
			// The browser's own, to press the button or move on to the next; the canvas
			// would open the text editor, or step to the next text slot. A chord stays
			// the canvas's: Ctrl/Cmd+Enter commits the text being edited.
			if (
				(event.key === "Enter" || event.key === "Tab") &&
				!event.ctrlKey &&
				!event.metaKey
			) {
				event.stopPropagation();
			}
			return;
		}
		if (event.key !== "Enter") {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		if (commitTyped()) {
			leave();
		} else {
			setIsRefused(true);
		}
	};
	useNativeKeyDown(rootRef, handleKeyDown);

	const handleRemove = (): void => {
		changeTyped(null);
		onStyleIntent({ kind: "link", url: undefined }, true);
		if (isFloating) {
			leave();
		}
	};

	return (
		<LinkFieldRoot ref={rootRef} data-gesture="none">
			<LinkFieldControls>
				<LinkFieldInputBox isRefused={isRefused}>
					<PropertyTextFieldInput
						ref={inputRef}
						type="text"
						inputMode="url"
						spellCheck={false}
						autoComplete="off"
						value={typed ?? selectedUrl}
						placeholder={
							isMixedSelectionValue(link)
								? messages.propertyPanelMixed
								: undefined
						}
						aria-label={messages.menuLink}
						aria-invalid={isRefused}
						aria-describedby={isRefused ? refusalId : undefined}
						data-testid="link-field"
						onChange={(event) => changeTyped(event.target.value)}
						onBlur={commitOrDiscardTyped}
					/>
				</LinkFieldInputBox>
				{linkedUrls.length === 1 && isTextLinkUrl(linkedUrls[0]) && (
					<LinkFieldOpenAnchor
						href={linkedUrls[0]}
						target="_blank"
						rel="noopener noreferrer"
						draggable={false}
						aria-label={messages.menuOpenLink}
						title={messages.menuOpenLink}
						onPointerDown={keepFocus}
						onMouseDown={keepFocus}
					>
						<OpenReferenceIcon
							width={BUTTON_ICON_SIZE}
							height={BUTTON_ICON_SIZE}
							title={messages.menuOpenLink}
						/>
					</LinkFieldOpenAnchor>
				)}
				{linkedUrls.length > 0 && (
					<PropertyIconButton
						type="button"
						aria-label={messages.menuRemoveLink}
						title={messages.menuRemoveLink}
						onPointerDown={keepFocus}
						onMouseDown={keepFocus}
						onClick={handleRemove}
					>
						<RemoveLinkIcon
							width={BUTTON_ICON_SIZE}
							height={BUTTON_ICON_SIZE}
							title={messages.menuRemoveLink}
						/>
					</PropertyIconButton>
				)}
			</LinkFieldControls>
			{isRefused && (
				<LinkFieldRefusal id={refusalId}>
					{messages.menuLinkRefused}
				</LinkFieldRefusal>
			)}
		</LinkFieldRoot>
	);
};

type LinkFieldProps = LinkFieldControlProps & {
	/** What the field states the link of; what is typed belongs to it, and goes once the objects or the part picked change. */
	selection: CanvasSelection;
};

/**
 * The link of the selected text: its URL typed in place, with a button opening it
 * while there is one alone and a button taking it off.
 *
 * Nothing is written while typing. Enter commits what is typed, completed into a
 * URL (completeTextLinkUrl), as one edit, and so does leaving the field — a blur,
 * or a press outside it that moves no focus. Text that makes no URL is never
 * written: Enter refuses it and says why, and leaving drops it. Escape, on a button
 * too, drops it and leaves the field. Both keys hand the focus on, to the text editor
 * when one is open; on a button Enter presses it instead.
 *
 * Reads the selection's link itself (useSelectionStyle), so it is rendered inside
 * the ObjectMenu or the properties sidebar.
 */
const LinkFieldComponent: React.FC<LinkFieldProps> = ({
	selection,
	...controlProps
}) => (
	// By content, so a selection restated in new references keeps what is typed.
	<LinkFieldControl key={readSelectionKey(selection)} {...controlProps} />
);

export const LinkField = memo(LinkFieldComponent);
