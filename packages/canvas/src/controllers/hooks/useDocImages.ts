import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
	collectStateImageSources,
	holdsSameImageSources,
} from "./utils/collectStateImageSources";
import { decodeImageSize } from "./utils/decodeImageSize";
import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { ResolveImageBlob } from "../../rendering/export";
import type { EmbeddedCanvasContentReader } from "../../rendering/objects/EmbeddedCanvasContentReaderContext";
import type {
	ResolvedImage,
	ResolvedImageLookup,
} from "../../rendering/objects/ResolvedImagesContext";
import { UNRESOLVED_IMAGE } from "../../rendering/objects/ResolvedImagesContext";
import type { ObjectState } from "../../states/objects/base/ObjectState";

/**
 * Host implementation that turns an image object's `src` into its bytes.
 *
 * The canvas neither resolves nor validates the string: reading a file is the
 * host's business, the way opening a `meta.reference` is (`onOpenReference`).
 *
 * @param src - The `src` exactly as the document stores it — a path relative to the directory the `.jis` lives in (`splitDocRelativePath` is the shared reading of it)
 * @returns The file's bytes; reject (with anything) for a file that is missing, unreadable or outside the document's directory, and the image draws as a placeholder — throwing synchronously is read the same way as rejecting, and bytes the browser cannot decode as an image draw the placeholder too
 */
export type ResolveImage = (src: string) => Promise<Blob>;

type DocImages = {
	/** What the image shapes draw from, keyed by `src`. */
	lookupResolvedImage: ResolvedImageLookup;
	/** The bytes behind a `src`, or undefined until it is `ready` (and for good once it has failed). */
	resolveImageBlob: ResolveImageBlob;
	/**
	 * Takes `blob` as what `src` resolves to, in place of whatever is held for it,
	 * so every object naming the file draws these bytes and the host is not asked.
	 * For bytes known to be the file's and to decode; held from here on, ahead of
	 * the edit that puts such an object in the document. Referentially stable.
	 */
	adoptImage: (src: string, blob: Blob) => void;
};

/**
 * The image side of a canvas: the files a document names, fetched once each and
 * handed to the rendering layer as one lookup.
 *
 * An object component is a synchronous `FC`, so a shape cannot await its own
 * file. This is where the awaiting happens instead: every `src` the document
 * draws is asked of the host once, its bytes are decoded before they count as
 * `ready`, and a new lookup identity published on every arrival is what pierces
 * the memo of the shapes drawing it.
 *
 * The resolver is read through a ref, so a host passing a new arrow each render
 * re-fetches nothing — the resolutions are keyed by `src` alone. Which means a
 * host that has to re-resolve the same `src` (the file changed on disk) has to
 * say so by changing the `src`, not the function.
 *
 * @param objects - The state's object map, re-read on every change so an image added or removed after mount is picked up
 * @param resolveImage - The host's resolver, or undefined to resolve nothing at all — every image then stays `loading`, i.e. draws its placeholder
 * @param readEmbeddedCanvasContent - The canvas's reader of embedded documents, through which the images an embedded canvas draws are listed too; a new one lists the sources again, so pass one whose identity holds (`<Canvas>` keeps its own for its lifetime)
 * @returns `lookupResolvedImage`, the lookup to publish through `ResolvedImagesContext`, and `resolveImageBlob`, the same lookup reduced to the bytes an export carries; both change identity on every resolution, and only then. `adoptImage` puts bytes in without asking the host
 */
export const useDocImages = (
	objects: Record<string, ObjectState>,
	resolveImage: ResolveImage | undefined,
	readEmbeddedCanvasContent: EmbeddedCanvasContentReader,
): DocImages => {
	// Read only from the effects below, so the callback does not have to hold its
	// identity across renders.
	const resolveImageRef = useLatestRef(resolveImage);

	// Mutable rather than state: the entries outlive every render and are keyed
	// by src alone, and the counter below is what announces a change to them.
	const resolvedBySrcRef = useRef(new Map<string, ResolvedImage>());
	const [resolvedNonce, setResolvedNonce] = useState(0);
	// The adopted srcs no scan has found in the document yet. A scan drops what the
	// document does not name, and one may run between the adoption and the edit that
	// names the src: the caller's effect, in a child component, runs ahead of ours.
	const awaitedSrcsRef = useRef(new Set<string>());
	// What the resolving effect last scanned, so a drag frame that wrote no image
	// src skips the O(all objects) scan.
	const lastScanRef = useRef<{
		objects: Record<string, ObjectState>;
		hasResolver: boolean;
	} | null>(null);

	// Declared before the resolving effect so that a remount (StrictMode, a
	// re-keyed canvas) has cleared the entries before the next resolution starts.
	useEffect(
		() => () => {
			for (const resolved of resolvedBySrcRef.current.values()) {
				if (resolved.status === "ready") {
					URL.revokeObjectURL(resolved.objectUrl);
				}
			}
			resolvedBySrcRef.current.clear();
			awaitedSrcsRef.current.clear();
			lastScanRef.current = null;
		},
		[],
	);

	const hasResolver = resolveImage !== undefined;
	useEffect(() => {
		const lastScan = lastScanRef.current;
		lastScanRef.current = { objects, hasResolver };
		if (
			lastScan !== null &&
			lastScan.hasResolver === hasResolver &&
			holdsSameImageSources(objects, lastScan.objects)
		) {
			return;
		}

		const resolvedBySrc = resolvedBySrcRef.current;
		const sources = collectStateImageSources(
			objects,
			readEmbeddedCanvasContent,
		);
		const wantedSources = new Set(sources);
		const awaitedSrcs = awaitedSrcsRef.current;
		for (const src of sources) {
			awaitedSrcs.delete(src);
		}

		// A src the document no longer draws takes its blob URL with it; nothing
		// can reach the bytes again without asking for them afresh.
		for (const [src, resolved] of resolvedBySrc) {
			if (!wantedSources.has(src) && !awaitedSrcs.has(src)) {
				if (resolved.status === "ready") {
					URL.revokeObjectURL(resolved.objectUrl);
				}
				resolvedBySrc.delete(src);
			}
		}

		const resolveImageNow = resolveImageRef.current;
		if (resolveImageNow === undefined) {
			return;
		}
		for (const src of sources) {
			if (resolvedBySrc.has(src)) {
				continue;
			}
			// The entry claims the slot by identity: a settlement whose claim is no
			// longer the current entry (the src was dropped, the canvas remounted)
			// is discarded rather than written, so nothing revives a revoked URL.
			const claim: ResolvedImage = { status: "loading" };
			resolvedBySrc.set(src, claim);
			const settle = (resolved: ResolvedImage): void => {
				if (resolvedBySrc.get(src) !== claim) {
					if (resolved.status === "ready") {
						URL.revokeObjectURL(resolved.objectUrl);
					}
					return;
				}
				resolvedBySrc.set(src, resolved);
				setResolvedNonce((previous) => previous + 1);
			};
			// Called from inside the promise so that a host resolver throwing
			// synchronously becomes the same error state as a rejection; thrown
			// out here it would escape the effect and unmount the canvas.
			void Promise.resolve()
				.then(async (): Promise<ResolvedImage> => {
					const blob = await resolveImageNow(src);
					const objectUrl = URL.createObjectURL(blob);
					if ((await decodeImageSize(objectUrl)) === null) {
						URL.revokeObjectURL(objectUrl);
						return { status: "error" };
					}
					// The blob is kept beside its URL because an export carries the
					// bytes themselves (inlineExportImages), not a URL of this tab's.
					return { status: "ready", objectUrl, blob };
				})
				.then(settle, () => {
					settle({ status: "error" });
				});
		}
		// A resolver arriving after the document (a host that learns the file's
		// directory late) has to start the fetches the earlier run skipped; a
		// change of function alone does not, hence the boolean rather than the function.
	}, [objects, hasResolver, resolveImageRef, readEmbeddedCanvasContent]);

	const lookupResolvedImage = useMemo<ResolvedImageLookup>(
		() => (src: string) =>
			resolvedBySrcRef.current.get(src) ?? UNRESOLVED_IMAGE,
		// The counter is an invalidation signal, not an argument: a fresh identity
		// per arrival is what re-renders the shapes reading through the context.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[resolvedNonce],
	);

	// An export cannot carry the blob URL a live <image> draws from — it names
	// nothing outside this tab — so it takes the bytes themselves.
	const resolveImageBlob = useCallback<ResolveImageBlob>(
		(src) => {
			const resolved = lookupResolvedImage(src);
			return resolved.status === "ready" ? resolved.blob : undefined;
		},
		[lookupResolvedImage],
	);

	// Replacing the entry also discards a resolution still under way for the src,
	// whose claim is then no longer the current entry.
	const adoptImage = useCallback((src: string, blob: Blob) => {
		const replaced = resolvedBySrcRef.current.get(src);
		if (replaced?.status === "ready") {
			URL.revokeObjectURL(replaced.objectUrl);
		}
		resolvedBySrcRef.current.set(src, {
			status: "ready",
			objectUrl: URL.createObjectURL(blob),
			blob,
		});
		awaitedSrcsRef.current.add(src);
		setResolvedNonce((previous) => previous + 1);
	}, []);

	return { lookupResolvedImage, resolveImageBlob, adoptImage };
};
