import type { PageDoc } from "@jiscribe/doc";
import { type RefObject, useLayoutEffect, useRef } from "react";

import { useLatestRef } from "../../../foundation/hooks/useLatestRef";
import { useSelfSaveNonceTracker } from "../../hooks/useSelfSaveNonceTracker";
import { classifyHostDoc } from "../../hooks/utils/classifyHostDoc";
import type { PageEditor } from "../editor/createPageEditor";
import { createPageEditor } from "../editor/createPageEditor";

type UsePageEditorParams = {
	/** The element the page is put in; React renders nothing else into it. */
	containerRef: RefObject<HTMLElement | null>;
	/** The page of the document the host passes. */
	page: PageDoc;
	/** The host's `docLoadId`. */
	docLoadId: string | undefined;
	/** The host's `syncNonce`. */
	syncNonce: string | undefined;
	/** Called once another document has taken the place of the one on screen. */
	onLoad: () => void;
};

/**
 * Keeps the page on screen in step with the one the host passes, for as long as the
 * screen is mounted. The page's own state is ProseMirror's, not React's: a render brings
 * a document in, and draws none of it.
 *
 * Documents are taken in ahead of the paint and of the person's next key, in a layout
 * effect, where a canvas takes them in a passive one (useSyncExternalDoc).
 *
 * @returns The page on screen; null before the first layout effects have run and once
 *   the screen is gone
 */
export const usePageEditor = ({
	containerRef,
	page,
	docLoadId,
	syncNonce,
	onLoad,
}: UsePageEditorParams): RefObject<PageEditor | null> => {
	const editorRef = useRef<PageEditor | null>(null);
	const previousLoadRef = useRef<{ docLoadId: string | undefined } | null>(
		null,
	);
	const selfSaveNonceTracker = useSelfSaveNonceTracker();
	const pageRef = useLatestRef(page);

	useLayoutEffect(() => {
		const container = containerRef.current;
		if (container === null) {
			return;
		}
		const editor = createPageEditor(container, pageRef.current);
		editorRef.current = editor;
		return () => {
			editorRef.current = null;
			editor.destroy();
		};
	}, [containerRef, pageRef]);

	useLayoutEffect(() => {
		const hostDocKind = classifyHostDoc({
			previousLoad: previousLoadRef.current,
			docLoadId,
			syncNonce,
			selfSaveNonceTracker,
		});
		previousLoadRef.current = { docLoadId };
		if (hostDocKind === "load") {
			editorRef.current?.load(page);
			onLoad();
		} else if (hostDocKind === "externalEdit") {
			editorRef.current?.update(page);
		}
	}, [page, docLoadId, syncNonce, selfSaveNonceTracker, onLoad]);

	return editorRef;
};
