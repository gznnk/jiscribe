import { type Dispatch, memo, useEffect, useId } from "react";

import {
	MinimizedNoticesButton,
	NoticeBox,
	NoticeCloseButton,
	NoticeDetails,
	NoticeDetailsToggle,
	NoticeIcon,
	NoticeMessage,
	NoticeMoreDetails,
	NoticeRow,
	NoticeStackRoot,
} from "./NoticeStackStyled";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasMessages } from "../../../../foundation/i18n/CanvasMessagesTypes";
import { formatCountMessage } from "../../../../foundation/i18n/formatCountMessage";
import { arrangeNoticeStack } from "../../../notices/arrangeNoticeStack";
import type { SourcedNotice } from "../../../notices/CanvasNotice";
import { NOTICE_DETAILS_PROPS } from "../../../notices/noticeDetailsElement";
import type {
	NoticeEntry,
	NoticesAction,
} from "../../../notices/noticesReducer";
import { TIMED_NOTICE_DURATIONS_MS } from "../../../notices/timedNoticeDurations";
import { TEXT_EDITOR_FOCUS_SCOPE_PROPS } from "../../editors/TextEditor/TextEditorFocusScope";
import { CloseIcon } from "../../icons/CloseIcon";
import { WarningIcon } from "../../icons/WarningIcon";

/** Lines of details drawn; the rest is told as a number, since it can run to tens of thousands. */
const MAX_DETAIL_LINES = 100;

const ICON_SIZE = 16;

/**
 * Leaves the focus where it is when a notice's button is pressed: on the text
 * being edited, or on the canvas root, where Space still pans.
 */
const keepFocus = (event: React.MouseEvent<HTMLButtonElement>): void => {
	event.preventDefault();
};

const resolveNoticeMessage = (
	notice: SourcedNotice,
	messages: CanvasMessages,
): string => {
	if (notice.source === "host") {
		return notice.message;
	}
	const message = messages[notice.messageKey];
	return notice.count === undefined
		? message
		: formatCountMessage(message, notice.count);
};

type NoticeProps = {
	entry: NoticeEntry;
	dispatchNotices: Dispatch<NoticesAction>;
};

const NoticeComponent: React.FC<NoticeProps> = ({ entry, dispatchNotices }) => {
	const { notice, serial, isDetailsOpen } = entry;
	const { source, id, lifetime } = notice;
	const messages = useCanvasMessages();
	const messageElementId = useId();
	const detailsElementId = useId();

	const severity = lifetime === "timed" ? notice.severity : "warning";
	const isWarning = severity === "warning";
	const durationMs =
		lifetime === "timed" ? TIMED_NOTICE_DURATIONS_MS[severity] : null;
	const details = lifetime === "timed" ? [] : (notice.details ?? []);
	const hiddenLineCount = details.length - MAX_DETAIL_LINES;

	useEffect(() => {
		if (durationMs === null) {
			return;
		}
		const timer = setTimeout(() => {
			dispatchNotices({ type: "EXPIRE", address: { source, id }, serial });
		}, durationMs);
		return () => {
			clearTimeout(timer);
		};
	}, [durationMs, dispatchNotices, source, id, serial]);

	const closeLabel =
		lifetime === "untilCleared"
			? messages.noticeMinimize
			: messages.noticeDismiss;

	return (
		<NoticeBox
			role={isWarning ? "alert" : "status"}
			isWarning={isWarning}
			isTimed={durationMs !== null}
			style={
				durationMs === null
					? undefined
					: { animationDuration: `${durationMs}ms` }
			}
			data-testid="canvas-notice"
			data-notice-source={source}
			data-notice-lifetime={lifetime}
			data-notice-id={id}
		>
			<NoticeRow>
				{isWarning && (
					<NoticeIcon>
						<WarningIcon width={ICON_SIZE} height={ICON_SIZE} />
					</NoticeIcon>
				)}
				<NoticeMessage
					id={messageElementId}
					data-testid="canvas-notice-message"
				>
					{resolveNoticeMessage(notice, messages)}
				</NoticeMessage>
				{details.length > 0 && (
					<NoticeDetailsToggle
						type="button"
						data-gesture="none"
						data-testid="canvas-notice-details-toggle"
						aria-expanded={isDetailsOpen}
						aria-controls={isDetailsOpen ? detailsElementId : undefined}
						onMouseDown={keepFocus}
						onClick={() => {
							dispatchNotices({
								type: "TOGGLE_DETAILS",
								address: { source, id },
							});
						}}
					>
						{isDetailsOpen
							? messages.noticeHideDetails
							: messages.noticeShowDetails}
					</NoticeDetailsToggle>
				)}
				{lifetime !== "timed" && (
					<NoticeCloseButton
						type="button"
						data-gesture="none"
						data-testid="canvas-notice-close"
						aria-label={closeLabel}
						title={closeLabel}
						onMouseDown={keepFocus}
						onClick={() => {
							dispatchNotices({ type: "CLOSE", address: { source, id } });
						}}
					>
						<CloseIcon width={ICON_SIZE} height={ICON_SIZE} />
					</NoticeCloseButton>
				)}
			</NoticeRow>
			{details.length > 0 && isDetailsOpen && (
				<NoticeDetails
					id={detailsElementId}
					role="group"
					aria-labelledby={messageElementId}
					tabIndex={0}
					data-gesture="none native-wheel-always"
					{...NOTICE_DETAILS_PROPS}
					data-testid="canvas-notice-details"
					{...TEXT_EDITOR_FOCUS_SCOPE_PROPS}
				>
					{details.slice(0, MAX_DETAIL_LINES).map((line, index) => (
						<div key={index}>{line}</div>
					))}
					{hiddenLineCount > 0 && (
						<NoticeMoreDetails>
							{formatCountMessage(messages.noticeMoreDetails, hiddenLineCount)}
						</NoticeMoreDetails>
					)}
				</NoticeDetails>
			)}
		</NoticeBox>
	);
};

const Notice = memo(NoticeComponent);

type NoticeStackProps = {
	/** Every notice the canvas holds, in the order they were first shown. */
	entries: readonly NoticeEntry[];
	dispatchNotices: Dispatch<NoticesAction>;
};

/**
 * The notices over the bottom centre of the canvas area, and under them one mark
 * for those the user minimized. Its elements carry no `data-id` / `data-kind`: a
 * notice is not a gesture target, and a press beside its buttons lands on the
 * drawing below.
 *
 * Counts down the `"timed"` notices itself, from the same durations the way in and
 * out is animated over.
 */
const NoticeStackComponent: React.FC<NoticeStackProps> = ({
	entries,
	dispatchNotices,
}) => {
	const messages = useCanvasMessages();
	const { shownFromTop, minimizedCount } = arrangeNoticeStack(entries);
	if (shownFromTop.length === 0 && minimizedCount === 0) {
		return null;
	}
	const restoreLabel = formatCountMessage(
		messages.noticeRestoreMinimized,
		minimizedCount,
	);
	return (
		<NoticeStackRoot>
			{shownFromTop.map((entry) => (
				<Notice
					key={entry.serial}
					entry={entry}
					dispatchNotices={dispatchNotices}
				/>
			))}
			{minimizedCount > 0 && (
				<MinimizedNoticesButton
					type="button"
					data-gesture="none"
					data-testid="canvas-notices-minimized"
					aria-label={restoreLabel}
					title={restoreLabel}
					onMouseDown={keepFocus}
					onClick={() => {
						dispatchNotices({ type: "RESTORE_MINIMIZED" });
					}}
				>
					<WarningIcon width={ICON_SIZE} height={ICON_SIZE} />
				</MinimizedNoticesButton>
			)}
		</NoticeStackRoot>
	);
};

export const NoticeStack = memo(NoticeStackComponent);
