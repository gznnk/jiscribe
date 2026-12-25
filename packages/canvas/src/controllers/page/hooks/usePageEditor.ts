import type { CanvasDoc } from "@jiscribe/doc";
import {
	type RefObject,
	startTransition,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import type { CanvasProps } from "../../CanvasProps";
import { useSelfSaveNonceTracker } from "../../hooks/useSelfSaveNonceTracker";
import { classifyHostDoc } from "../../hooks/utils/classifyHostDoc";
import type { PageEditor } from "../editor/createPageEditor";
import { createPageEditor } from "../editor/createPageEditor";
import type { PageSummary } from "../editor/pageSummary";
import { createPageSummary } from "../editor/pageSummary";

type UsePageEditorParams = Pick<
	CanvasProps,
	"docLoadId" | "syncNonce" | "onCommit" | "onUndo" | "onRedo"
> & {
	/** The element the page is put in; React renders nothing else into it. */
	containerRef: RefObject<HTMLElement | null>;
	/** The page document the host passes. */
	doc: CanvasDoc;
	/** The host's `viewOnly`. */
	isViewOnly: boolean;
	/** What the text is called to a screen reader. */
	label: string;
	/** See PageEditor.setTextMenuOffered. */
	isTextMenuOffered: boolean;
	/** Called once another document has taken the place of the one on screen. */
	onLoad: () => void;
	/** The last word composed was given up for a version from outside. */
	onInputLost: () => void;
	/** See createPageEditor. */
	onLinkRequest: () => void;
	/** The person asks to leave the text (Escape). */
	onLeave: () => void;
};

type UsePageEditorResult = {
	/** The page on screen; null before the first layout effects have run and once the screen is gone. */
	editorRef: RefObject<PageEditor | null>;
	/** What of the page is drawn or told outside of it. */
	summary: PageSummary;
};

/** Whether two summaries differ in nothing but the steps there are to undo and redo. */
const isSameButForHistory = (
	previousSummary: PageSummary,
	{ canUndo: _canUndo, canRedo: _canRedo, ...otherFields }: PageSummary,
): boolean =>
	Object.entries(otherFields).every(
		([field, value]) => previousSummary[field as keyof PageSummary] === value,
	);

/**
 * Keeps the page on screen in step with the one the host passes, and the host with what
 * is written there, for as long as the screen is mounted. The page's own state is
 * ProseMirror's, not React's: a render brings a document in, and draws none of it.
 *
 * Documents are taken in ahead of the paint and of the person's next key, in a layout
 * effect, where a canvas takes them in a passive one (useSyncExternalDoc). With a host
 * that hands every commit back, a letter typed before a passive effect ran would be lost
 * to the document of the letter before it.
 */
export const usePageEditor = ({
	containerRef,
	doc,
	docLoadId,
	syncNonce,
	isViewOnly,
	label,
	isTextMenuOffered,
	onCommit,
	onUndo,
	onRedo,
	onLoad,
	onInputLost,
	onLinkRequest,
	onLeave,
}: UsePageEditorParams): UsePageEditorResult => {
	const editorRef = useRef<PageEditor | null>(null);
	const [summary, setSummary] = useState(() => createPageSummary(doc));
	const reportedSummaryRef = useRef(summary);
	const previousLoadRef = useRef<{ docLoadId: string | undefined } | null>(
		null,
	);
	const selfSaveNonceTracker = useSelfSaveNonceTracker();
	const latest = {
		doc,
		isViewOnly,
		label,
		onCommit,
		onUndo,
		onRedo,
		onInputLost,
		onLinkRequest,
		onLeave,
	};
	// Written in a layout effect, and before the ones below: a letter typed ahead of the
	// passive effects useLatestRef writes in would be handed to the callback of the
	// document before this one.
	const latestRef = useRef(latest);
	useLayoutEffect(() => {
		latestRef.current = latest;
	});

	useLayoutEffect(() => {
		const container = containerRef.current;
		if (container === null) {
			return;
		}
		const editor = createPageEditor({
			container,
			file: latestRef.current.doc,
			isViewOnly: latestRef.current.isViewOnly,
			label: latestRef.current.label,
			onCommit: (file, undoStepKey) => {
				const nonce = crypto.randomUUID();
				selfSaveNonceTracker.register(nonce);
				latestRef.current.onCommit?.(file, nonce, { undoStepKey });
			},
			onSummaryChange: (nextSummary) => {
				const reportedSummary = reportedSummaryRef.current;
				reportedSummaryRef.current = nextSummary;
				if (isSameButForHistory(reportedSummary, nextSummary)) {
					// The first letter typed gives a step to undo, and is not to wait for the pills.
					startTransition(() => {
						setSummary(nextSummary);
					});
				} else {
					setSummary(nextSummary);
				}
			},
			onInputLost: () => {
				latestRef.current.onInputLost();
			},
			onHistoryRequest: (direction) => {
				const requestFromHost =
					direction === "undo"
						? latestRef.current.onUndo
						: latestRef.current.onRedo;
				requestFromHost?.();
				return requestFromHost !== undefined;
			},
			onLinkRequest: () => {
				latestRef.current.onLinkRequest();
			},
			onLeave: () => {
				latestRef.current.onLeave();
			},
		});
		editorRef.current = editor;
		return () => {
			editorRef.current = null;
			editor.destroy();
		};
	}, [containerRef, selfSaveNonceTracker]);

	useLayoutEffect(() => {
		const hostDocKind = classifyHostDoc({
			previousLoad: previousLoadRef.current,
			docLoadId,
			syncNonce,
			selfSaveNonceTracker,
		});
		previousLoadRef.current = { docLoadId };
		if (hostDocKind === "load") {
			editorRef.current?.load(doc);
			onLoad();
		} else if (hostDocKind === "externalEdit") {
			editorRef.current?.update(doc);
		} else if (hostDocKind === "selfSave") {
			editorRef.current?.acknowledge(doc);
		}
	}, [doc, docLoadId, syncNonce, selfSaveNonceTracker, onLoad]);

	useLayoutEffect(() => {
		editorRef.current?.setViewOnly(isViewOnly);
	}, [isViewOnly]);

	useLayoutEffect(() => {
		editorRef.current?.setLabel(label);
	}, [label]);

	useLayoutEffect(() => {
		editorRef.current?.setTextMenuOffered(isTextMenuOffered);
	}, [isTextMenuOffered]);

	return { editorRef, summary };
};
