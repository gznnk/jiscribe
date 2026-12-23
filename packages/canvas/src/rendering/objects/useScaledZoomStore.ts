import { useLayoutEffect, useMemo } from "react";

import type { CanvasZoomStore } from "./CanvasZoomStoreContext";
import { useCanvasZoomStoreContext } from "./CanvasZoomStoreContext";

/** A zoom store whose zoom is scaled by a factor that can change after it is made. */
type ScaledZoomStore = CanvasZoomStore & {
	/** Sets the factor, notifying the subscribers when it changes. */
	setScale: (scale: number) => void;
};

const isNeverSnapshotRendering = (): boolean => false;

/**
 * `baseZoomStore` with its zoom times a factor, which is otherwise followed as
 * it is.
 *
 * @param initialScale - The factor when the store is made; later ones arrive
 *   through `setScale`
 * @param isExported - See {@link useScaledZoomStore}
 */
const createScaledZoomStore = (
	baseZoomStore: CanvasZoomStore,
	initialScale: number,
	isExported: boolean,
): ScaledZoomStore => {
	let scale = initialScale;
	const listeners = new Set<() => void>();
	return {
		subscribe: (listener) => {
			listeners.add(listener);
			const unsubscribeBase = baseZoomStore.subscribe(listener);
			return () => {
				listeners.delete(listener);
				unsubscribeBase();
			};
		},
		getZoom: () => baseZoomStore.getZoom() * scale,
		isSnapshotRendering: isExported
			? baseZoomStore.isSnapshotRendering
			: isNeverSnapshotRendering,
		setScale: (nextScale) => {
			if (nextScale === scale) {
				return;
			}
			scale = nextScale;
			for (const listener of [...listeners]) {
				listener();
			}
		},
	};
};

type UseScaledZoomStoreParams = {
	/**
	 * Screen size of a unit of the drawn document over that of a unit of the
	 * surrounding one; above 0.
	 */
	scale: number;
	/**
	 * Whether an image export draws this document. When false, a running export
	 * leaves its texts as they are on screen, instead of bringing in the ones too
	 * small to read.
	 */
	isExported: boolean;
};

/**
 * The zoom store for a document drawn at another scale than the one around it:
 * the surrounding store's zoom times `scale`, so a text too small to read is
 * dropped by the size it is seen at (useIsTextLegible).
 *
 * @returns One store for the caller's lifetime, so a scale change re-renders only
 *   the texts whose legibility flips; null outside a `<Canvas>`
 */
export const useScaledZoomStore = ({
	scale,
	isExported,
}: UseScaledZoomStoreParams): CanvasZoomStore | null => {
	const baseZoomStore = useCanvasZoomStoreContext();
	const zoomStore = useMemo(
		() =>
			baseZoomStore === null
				? null
				: createScaledZoomStore(baseZoomStore, scale, isExported),
		// The scale at creation only: later ones go through setScale, keeping the
		// store, and so the context value the caller publishes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[baseZoomStore, isExported],
	);
	useLayoutEffect(() => {
		zoomStore?.setScale(scale);
	}, [zoomStore, scale]);
	return zoomStore;
};
