import { formatDetailLine } from "@jiscribe/doc";
import {
	type Dispatch,
	useCallback,
	useEffect,
	useReducer,
	useRef,
} from "react";

import { resolveDrawnState } from "../../rendering/layers/content/MovePreview";
import type { MovePreview } from "../../rendering/layers/content/MovePreview";
import type { ReportDrawFailure } from "../../rendering/layers/content/ObjectRenderBoundary";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { NoticesAction } from "../notices/noticesReducer";

/** Id of the canvas's own notice about objects that could not be drawn. */
const UNDRAWN_OBJECTS_NOTICE_ID = "undrawnObjects";

/** A failure as the notice needs it. */
type HeldFailure = {
	/** The state that threw. */
	objectState: object;
	/** The failure's line in the details. */
	detailLine: string;
};

type UseDrawFailureNoticeParams = {
	/** The objects as drawn, the open text edit's draft grafted in. */
	objects: Record<string, ObjectState>;
	movePreview: MovePreview | undefined;
	/** The object the text editor is open on, or null for none. */
	textEditObjectId: string | null;
	/** Whether another screen of the canvas covers this one, which then says nothing. */
	isHidden: boolean;
	dispatchNotices: Dispatch<NoticesAction>;
};

/**
 * Keeps a notice up for as long as there are objects that could not be drawn,
 * saying how many and why.
 *
 * A failure counts while its object is still drawn from the very state that threw,
 * which is how long ObjectRenderBoundary holds it too. So one scrolled off screen,
 * where nothing draws it, goes on counting, and one that is edited, undone or
 * deleted is forgotten.
 *
 * The canvas has one such notice for all its screens, about the screen in sight: a
 * screen going out of sight or unmounted takes its own down, and one back in sight
 * puts it up again, no longer minimized.
 *
 * @returns Takes in a throw (ObjectsRenderer's `onDrawFailure`). Referentially stable
 */
export const useDrawFailureNotice = ({
	objects,
	movePreview,
	textEditObjectId,
	isHidden,
	dispatchNotices,
}: UseDrawFailureNoticeParams): ReportDrawFailure => {
	// By object id. A ref, not state: a throw is reported from inside the commit, so
	// the effect below finds it here in the same commit that replaced the failing
	// state. Were it to wait for a render, the effect would first take the notice
	// down, and with it the user's having minimized it.
	const failuresRef = useRef(new Map<string, HeldFailure>());
	// Whether the notice is yet to say the failures as they stand. The effect runs on
	// every frame of a drag, and mostly has nothing new to say.
	const isNoticeStaleRef = useRef(false);
	// Another screen's notice has the same address, so only one put up here is
	// taken down from here.
	const isNoticeUpRef = useRef(false);
	const wasHiddenRef = useRef(isHidden);
	const [reportCount, countReport] = useReducer(
		(count: number) => count + 1,
		0,
	);

	const reportDrawFailure = useCallback<ReportDrawFailure>(
		({ objectId, objectType, objectState, reason }) => {
			const failures = failuresRef.current;
			const isFirstReport = !failures.has(objectId);
			failures.set(objectId, {
				objectState,
				detailLine: formatDetailLine(`${objectType} ${objectId}: ${reason}`),
			});
			isNoticeStaleRef.current = true;
			// A held object throws again only in a commit that replaced its state, where
			// the effect runs without this, or when mounted anew from the same one, which
			// changes nothing. Counting it would render the canvas once more on every
			// frame of its resize.
			if (isFirstReport) {
				countReport();
			}
		},
		[],
	);

	const takeNoticeDown = useCallback(() => {
		if (!isNoticeUpRef.current) {
			return;
		}
		isNoticeUpRef.current = false;
		dispatchNotices({
			type: "CLEAR",
			address: { source: "engine", id: UNDRAWN_OBJECTS_NOTICE_ID },
		});
	}, [dispatchNotices]);

	useEffect(() => {
		const failures = failuresRef.current;
		for (const [objectId, { objectState }] of failures) {
			const currentState = objects[objectId];
			if (
				currentState === undefined ||
				resolveDrawnState(currentState, movePreview, textEditObjectId) !==
					objectState
			) {
				failures.delete(objectId);
				isNoticeStaleRef.current = true;
			}
		}
		if (wasHiddenRef.current !== isHidden) {
			wasHiddenRef.current = isHidden;
			isNoticeStaleRef.current ||= failures.size > 0;
		}
		if (!isNoticeStaleRef.current) {
			return;
		}
		isNoticeStaleRef.current = false;
		if (failures.size === 0 || isHidden) {
			takeNoticeDown();
			return;
		}
		isNoticeUpRef.current = true;
		dispatchNotices({
			type: "SHOW",
			notice: {
				source: "engine",
				id: UNDRAWN_OBJECTS_NOTICE_ID,
				messageKey: "noticeUndrawnObjects",
				count: failures.size,
				lifetime: "untilCleared",
				details: Array.from(failures.values(), ({ detailLine }) => detailLine),
			},
		});
	}, [
		objects,
		movePreview,
		textEditObjectId,
		isHidden,
		dispatchNotices,
		takeNoticeDown,
		reportCount,
	]);

	useEffect(
		() => () => {
			// For the effect above, which StrictMode runs once more after this.
			isNoticeStaleRef.current ||= isNoticeUpRef.current;
			takeNoticeDown();
		},
		[takeNoticeDown],
	);

	return reportDrawFailure;
};
