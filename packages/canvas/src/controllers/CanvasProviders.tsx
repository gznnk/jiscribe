import type { ReactNode, RefObject } from "react";

import { CanvasViewportElementRefContext } from "./CanvasViewportElementRefContext";
import type { CanvasRegistries } from "./registries";
import { CanvasRegistriesContext } from "./registries/CanvasRegistriesContext";
import { CanvasLocaleContext } from "../foundation/i18n/CanvasLocaleContext";
import { CanvasMessagesContext } from "../foundation/i18n/CanvasMessagesContext";
import type { CanvasMessages } from "../foundation/i18n/CanvasMessagesTypes";
import type { CanvasTheme } from "../foundation/theme/CanvasTheme";
import { CanvasThemeContext } from "../foundation/theme/CanvasThemeContext";
import type { CanvasZoomStore } from "../rendering/objects/CanvasZoomStoreContext";
import { CanvasZoomStoreContext } from "../rendering/objects/CanvasZoomStoreContext";
import { DocumentSurfaceContext } from "../rendering/objects/DocumentSurfaceContext";
import type { EmbeddedCanvasContentReader } from "../rendering/objects/EmbeddedCanvasContentReaderContext";
import { EmbeddedCanvasContentReaderContext } from "../rendering/objects/EmbeddedCanvasContentReaderContext";
import { FontsLoadedNonceContext } from "../rendering/objects/FontsLoadedNonceContext";
import type { LabelBackdropStore } from "../rendering/objects/LabelBackdropStoreContext";
import { LabelBackdropStoreContext } from "../rendering/objects/LabelBackdropStoreContext";
import { RenderingRegistriesProvider } from "../rendering/objects/registry/RenderingRegistriesProvider";
import type { ResolvedImageLookup } from "../rendering/objects/ResolvedImagesContext";
import { ResolvedImagesContext } from "../rendering/objects/ResolvedImagesContext";

type CanvasProvidersProps = {
	theme: CanvasTheme;
	locale: string;
	messages: CanvasMessages;
	registries: CanvasRegistries;
	/** The counter from `useDocFonts`, handed to the render-time measurement sites. */
	fontsNonce: number;
	/** The store from `useCanvasZoomStore`, handed to the text overlays. */
	zoomStore: CanvasZoomStore;
	/** The store from `useLabelBackdropStore`, handed to the `"auto"` labels. */
	labelBackdropStore: LabelBackdropStore;
	/** The lookup from `useDocImages`, handed to the image shapes. */
	lookupResolvedImage: ResolvedImageLookup;
	/** The color from `resolveDocumentSurface`, handed to the default connector label knockout. */
	documentSurface: string;
	/** The reader from `createEmbeddedCanvasContentReader`, handed to the embedded canvases. */
	embeddedCanvasContentReader: EmbeddedCanvasContentReader;
	viewportElementRef: RefObject<HTMLDivElement | null>;
	children: ReactNode;
};

/**
 * Aggregates the context providers a live `<Canvas>` needs (theme, locale,
 * messages, the registry bundle, its rendering registries, the
 * fonts-loaded counter, the zoom store, the label backdrop store, the resolved images, the document surface, the embedded canvas content reader, and the viewport element ref) into one node, so
 * CanvasScreen.tsx renders its tree without the deep provider nesting.
 */
export function CanvasProviders({
	theme,
	locale,
	messages,
	registries,
	fontsNonce,
	zoomStore,
	labelBackdropStore,
	lookupResolvedImage,
	documentSurface,
	embeddedCanvasContentReader,
	viewportElementRef,
	children,
}: CanvasProvidersProps) {
	return (
		<CanvasThemeContext value={theme}>
			<CanvasLocaleContext value={locale}>
				<CanvasMessagesContext value={messages}>
					<CanvasRegistriesContext value={registries}>
						<RenderingRegistriesProvider
							objectComponent={registries.objectComponent}
							objectPartKind={registries.objectPartKind}
							objectTextStyleDefaults={registries.objectTextStyleDefaults}
							objectShapeStyleDefaults={registries.objectShapeStyleDefaults}
							objectOutline={registries.objectOutline}
							objectAnchorRegion={registries.objectAnchorRegion}
							objectExtraConnectPoints={registries.objectExtraConnectPoints}
							objectConnectionAnchors={registries.objectConnectionAnchors}
							objectGeometryKey={registries.objectGeometryKey}
							objectSvgDefs={registries.objectSvgDefs}
						>
							<FontsLoadedNonceContext value={fontsNonce}>
								<CanvasZoomStoreContext value={zoomStore}>
									<LabelBackdropStoreContext value={labelBackdropStore}>
										<ResolvedImagesContext value={lookupResolvedImage}>
											<DocumentSurfaceContext value={documentSurface}>
												<EmbeddedCanvasContentReaderContext
													value={embeddedCanvasContentReader}
												>
													<CanvasViewportElementRefContext
														value={viewportElementRef}
													>
														{children}
													</CanvasViewportElementRefContext>
												</EmbeddedCanvasContentReaderContext>
											</DocumentSurfaceContext>
										</ResolvedImagesContext>
									</LabelBackdropStoreContext>
								</CanvasZoomStoreContext>
							</FontsLoadedNonceContext>
						</RenderingRegistriesProvider>
					</CanvasRegistriesContext>
				</CanvasMessagesContext>
			</CanvasLocaleContext>
		</CanvasThemeContext>
	);
}
