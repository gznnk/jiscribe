import type { NoticeAddress, SourcedNotice } from "./CanvasNotice";

/** How many `"timed"` notices are up at once, whoever shows them. */
export const MAX_TIMED_NOTICES = 5;

/** One notice the canvas holds, drawn or not. */
export type NoticeEntry = {
	notice: SourcedNotice;
	/**
	 * Tells one showing from the next: a new number for a new notice and for every
	 * repeat of a `"timed"` one, kept while the other two are replaced in place.
	 */
	serial: number;
	/**
	 * What the user did with it: `"minimized"` (an `"untilCleared"` one) or
	 * `"dismissed"` (an `"untilDismissed"` one). Either is remembered, by the entry
	 * staying here undrawn, until the id is cleared or shown with another lifetime.
	 */
	visibility: "shown" | "minimized" | "dismissed";
	/** Whether the user has the details open. */
	isDetailsOpen: boolean;
};

export type NoticesState = {
	/** In the order they were first shown; a repeat keeps its place. */
	entries: readonly NoticeEntry[];
	/** The serial the next showing takes. */
	nextSerial: number;
};

export const EMPTY_NOTICES_STATE: NoticesState = { entries: [], nextSerial: 0 };

export type NoticesAction =
	/** Shows a notice, or replaces the one the same source has up under its id. */
	| { type: "SHOW"; notice: SourcedNotice }
	/** Takes a notice down and forgets that it was minimized or dismissed. */
	| { type: "CLEAR"; address: NoticeAddress }
	/** The user's ×: minimizes an `"untilCleared"` notice, dismisses an `"untilDismissed"` one. */
	| { type: "CLOSE"; address: NoticeAddress }
	/** Brings every minimized notice back. */
	| { type: "RESTORE_MINIMIZED" }
	| { type: "TOGGLE_DETAILS"; address: NoticeAddress }
	/** A `"timed"` notice's time is up; ignored when it has been repeated since `serial`. */
	| { type: "EXPIRE"; address: NoticeAddress; serial: number };

const findEntry = (
	state: NoticesState,
	address: NoticeAddress,
): NoticeEntry | undefined =>
	state.entries.find(
		({ notice }) =>
			notice.source === address.source && notice.id === address.id,
	);

const isSameText = (left: SourcedNotice, right: SourcedNotice): boolean =>
	left.source === "host"
		? right.source === "host" && left.message === right.message
		: right.source === "engine" &&
			left.messageKey === right.messageKey &&
			left.count === right.count;

/** Omitted and empty draw the same, so they count as the same. */
const isSameDetails = (
	left: readonly string[] = [],
	right: readonly string[] = [],
): boolean =>
	left === right ||
	(left.length === right.length &&
		left.every((line, index) => line === right[index]));

const replaceEntry = (
	state: NoticesState,
	entry: NoticeEntry,
	nextEntry: NoticeEntry,
): NoticesState => ({
	...state,
	entries: state.entries.map((candidate) =>
		candidate === entry ? nextEntry : candidate,
	),
});

const removeEntry = (
	state: NoticesState,
	entry: NoticeEntry,
): NoticesState => ({
	...state,
	entries: state.entries.filter((candidate) => candidate !== entry),
});

/** Takes down the `"timed"` notice said longest ago once there is one too many. */
const limitTimedNotices = (state: NoticesState): NoticesState => {
	const timedEntries = state.entries.filter(
		(entry) => entry.notice.lifetime === "timed",
	);
	if (timedEntries.length <= MAX_TIMED_NOTICES) {
		return state;
	}
	return removeEntry(
		state,
		timedEntries.reduce((oldest, entry) =>
			entry.serial < oldest.serial ? entry : oldest,
		),
	);
};

const showNotice = (
	state: NoticesState,
	notice: SourcedNotice,
): NoticesState => {
	const current = findEntry(state, notice);
	const newEntry: NoticeEntry = {
		notice,
		serial: state.nextSerial,
		visibility: "shown",
		isDetailsOpen: false,
	};
	const nextSerial = state.nextSerial + 1;

	if (current === undefined) {
		return limitTimedNotices({
			entries: [...state.entries, newEntry],
			nextSerial,
		});
	}
	// Another lifetime makes it another notice, dismissal forgotten included.
	if (current.notice.lifetime !== notice.lifetime) {
		return limitTimedNotices({
			entries: [...removeEntry(state, current).entries, newEntry],
			nextSerial,
		});
	}
	if (notice.lifetime === "timed" || current.notice.lifetime === "timed") {
		return { ...replaceEntry(state, current, newEntry), nextSerial };
	}
	if (
		current.visibility === "dismissed" ||
		(isSameText(current.notice, notice) &&
			isSameDetails(current.notice.details, notice.details))
	) {
		return state;
	}
	return replaceEntry(state, current, { ...current, notice });
};

const closeNotice = (
	state: NoticesState,
	address: NoticeAddress,
): NoticesState => {
	const entry = findEntry(state, address);
	if (
		entry === undefined ||
		entry.visibility !== "shown" ||
		entry.notice.lifetime === "timed"
	) {
		return state;
	}
	return replaceEntry(state, entry, {
		...entry,
		visibility:
			entry.notice.lifetime === "untilCleared" ? "minimized" : "dismissed",
	});
};

const restoreMinimizedNotices = (state: NoticesState): NoticesState =>
	state.entries.some((entry) => entry.visibility === "minimized")
		? {
				...state,
				entries: state.entries.map((entry) =>
					entry.visibility === "minimized"
						? { ...entry, visibility: "shown" }
						: entry,
				),
			}
		: state;

/**
 * The transitions of the notices a canvas holds. An action that changes nothing
 * returns `state` itself, which is what keeps the canvas from rendering for it
 * (useCanvasNotices).
 */
export const noticesReducer = (
	state: NoticesState,
	action: NoticesAction,
): NoticesState => {
	switch (action.type) {
		case "SHOW":
			return showNotice(state, action.notice);
		case "CLEAR": {
			const entry = findEntry(state, action.address);
			return entry === undefined ? state : removeEntry(state, entry);
		}
		case "CLOSE":
			return closeNotice(state, action.address);
		case "RESTORE_MINIMIZED":
			return restoreMinimizedNotices(state);
		case "TOGGLE_DETAILS": {
			const entry = findEntry(state, action.address);
			return entry === undefined
				? state
				: replaceEntry(state, entry, {
						...entry,
						isDetailsOpen: !entry.isDetailsOpen,
					});
		}
		case "EXPIRE": {
			const entry = findEntry(state, action.address);
			return entry === undefined || entry.serial !== action.serial
				? state
				: removeEntry(state, entry);
		}
	}
};
