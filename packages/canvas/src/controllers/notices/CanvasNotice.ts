import type { CanvasMessageStrings } from "../../foundation/i18n/CanvasMessagesTypes";

/**
 * Most lines of a notice's details drawn; the canvas tells the rest as a number. A
 * host that ends a long list with a line of its own keeps to it, or that line is
 * among those left out.
 */
export const MAX_NOTICE_DETAIL_LINES = 100;

/** What a `"timed"` notice says: that all is well, or that something was lost or could not be done. */
export type TimedNoticeSeverity = "info" | "warning";

/** What a notice staying up until someone takes it down has beside its message. */
type NoticeDetailsProps = {
	/**
	 * Lines the notice's "Show details" button opens, one line per entry; omitted
	 * or empty, there is no such button. Past {@link MAX_NOTICE_DETAIL_LINES} the
	 * list is cut short, with the number of the lines left out under it.
	 */
	details?: readonly string[];
};

/** How long a notice stays up and what only a notice staying that long has. */
type NoticeLifetimeProps =
	| ({
			/**
			 * A state that is still going on: the notice stays until
			 * {@link CanvasNoticesHandle.clear}. The user can only minimize it, to a
			 * small mark at the bottom centre that brings it back.
			 */
			lifetime: "untilCleared";
	  } & NoticeDetailsProps)
	| ({
			/**
			 * A loss that can still be prevented: the notice stays until the user
			 * closes it, or until {@link CanvasNoticesHandle.clear}.
			 */
			lifetime: "untilDismissed";
	  } & NoticeDetailsProps)
	| {
			/**
			 * Something that has already happened: the notice goes away on its own,
			 * and the user cannot close it before that. At most 5 are up at once, the
			 * canvas's own included; one more takes down the one said longest ago.
			 * Showing its id again starts its time over.
			 */
			lifetime: "timed";
			/**
			 * `"info"` says nothing is wrong and stays 2 seconds; `"warning"` says
			 * something was lost or could not be done and stays 6.
			 */
			severity: TimedNoticeSeverity;
	  };

/**
 * A notice a host shows over the canvas through `ref.current.notices`: a short
 * text at the bottom centre of the canvas area. The pointer passes through it to
 * the drawing, except over its buttons and its opened details.
 */
export type CanvasNotice = {
	/**
	 * Identifies the notice among the host's own. Showing an id that is already up
	 * replaces that notice in place instead of stacking another. The canvas's own
	 * notices are kept apart, so no id of the host's collides with one of theirs.
	 */
	id: string;
	/**
	 * The text, in the user's language: what happened and what to do next, in a
	 * sentence or two. Line breaks are kept. Anything longer (a list of findings)
	 * belongs in `details`.
	 */
	message: string;
} & NoticeLifetimeProps;

/**
 * A notice the canvas shows itself. Named by message key rather than text, so one
 * already up follows a change of `locale`.
 */
export type EngineNotice = {
	/** Identifies the notice among the canvas's own. */
	id: string;
	/** The message drawn, looked up in the current dictionary each time it is drawn. */
	messageKey: keyof CanvasMessageStrings;
	/** Number put in place of the message's `{count}` (fillNoticeMessageCount). */
	count?: number;
} & NoticeLifetimeProps;

/** Who shows a notice. Ids are told apart per source. */
export type NoticeSource = "host" | "engine";

/** A notice together with who shows it, which also decides how its text is read. */
export type SourcedNotice =
	(CanvasNotice & { source: "host" }) | (EngineNotice & { source: "engine" });

/** What names one notice: an id alone may be both the host's and the canvas's. */
export type NoticeAddress = Pick<SourcedNotice, "source" | "id">;
