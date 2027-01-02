import { Canvas } from "@jiscribe/canvas";
import type {
	StencilBarOptions,
	CanvasConfig,
	CanvasDoc,
	CanvasHandle,
	FindImageSrc,
	OpenReferencePayload,
	ResolveImage,
	StencilCategory,
	ToolbarSection,
} from "@jiscribe/canvas";
import {
	standardStencilBarPresetIds,
	standardStencilLibrarySections,
	standardToolbarSections,
} from "@jiscribe/standard-shapes";
import { useEffect, useMemo, useRef } from "react";
import type { CSSProperties } from "react";

import { plugins } from "./canvasPlugins";
import { FileLabel } from "./FileLabel";
import { HostMenu } from "./HostMenu";
import { viewerTheme } from "./viewerTheme";
import type {
	HostActionName,
	SessionApiResponse,
} from "../shared/hostActionsRoute";

// A module-scope constant, so that Canvas is not rebuilt on every re-render
const initialConfig: CanvasConfig = { plugins };

// The shape set owns how its stencils are arranged, over the bars and the sidebar
// alike; core's defaults know none of them, so the host passes every piece.
const stencilBar: StencilBarOptions = {
	presetIds: standardStencilBarPresetIds,
};
const stencilLibrarySections: StencilCategory[] =
	standardStencilLibrarySections;

/** The bar standing in for the toolbar's host slots while view-only */
const viewOnlyBarStyle: CSSProperties = {
	background: viewerTheme.tokens.surface,
	color: viewerTheme.tokens.foreground,
	borderBottomColor: viewerTheme.tokens.borderSubtle,
};

const viewOnlyBadgeStyle: CSSProperties = {
	color: viewerTheme.tokens.foregroundMuted,
	borderColor: viewerTheme.tokens.border,
	borderRadius: viewerTheme.tokens.radius,
};

/** What the bar says the canvas is while view-only */
const VIEW_ONLY_BADGE_TEXT = "閲覧専用";

export type CanvasSurfaceProps = {
	/** The doc to draw. Every replacement redraws it */
	doc: CanvasDoc;
	/**
	 * Workspace-relative path of the open file, shown in the toolbar (in the
	 * view-only bar while view-only)
	 */
	relPath: string | null;
	/**
	 * Identifies which file the doc was read from, so that opening another one
	 * drops the previous file's undo history instead of leaving it reachable on the
	 * new canvas. Undefined while no file is open
	 */
	docLoadId: string | undefined;
	/** Whether the socket to the host is up (drawn beside the file name) */
	isConnected: boolean;
	/**
	 * Whether the canvas is view-only (Canvas's `viewOnly`). Its toolbar is gone
	 * then, so the host menu and the file name move to a bar above the canvas
	 */
	isViewOnly: boolean;
	/**
	 * The session the host announced, null until it has: the actions its owner
	 * offers, drawn as a menu ahead of the file name, and the token asking for
	 * one has to carry. A browser viewer's host offers none, and then no menu is
	 * put up at all
	 */
	hostSession: SessionApiResponse | null;
	/**
	 * Called with the action a person chose from that menu, and the token of the
	 * session the menu was drawn from, which is what the request has to carry
	 */
	onHostAction: (action: HostActionName, sessionToken: string) => void;
	/** Called when a person commits an edit. Not called mid-drag */
	onCommit: (committedDoc: CanvasDoc) => void;
	/** A request to open an object's meta.reference. Resolving it is the host's job */
	onOpenReference: (payload: OpenReferencePayload) => void;
	/** Reads the file an image object's `src` names. Undefined while no file is open */
	resolveImage: ResolveImage | undefined;
	/**
	 * Says what `src` an image file a person dropped is to be named by. Undefined
	 * while no file is open, and then the canvas takes no dropped files
	 */
	findImageSrc: FindImageSrc | undefined;
	/**
	 * Hands the parent the Canvas handle that capture, camera, selection and
	 * measurement need. It is valid only while mounted, and is released with null on
	 * unmount (so that an AI reaching in while there is no canvas can be told "there
	 * is no screen")
	 */
	onRegisterCanvas: (handle: CanvasHandle | null) => void;
};

/**
 * A surface that draws one canvas filling its parent, with the open file's name
 * and, for a host whose owner offers actions, a small host menu in the toolbar's
 * host slots (the viewer has no chrome of its own around the canvas). While
 * view-only the canvas draws no toolbar, and the two sit in a bar of their own
 * above it instead, never in both places.
 *
 * It holds no file reading or writing (the doc comes down over the WebSocket, and
 * App does the saving), and no host action either (App asks the host).
 */
export function CanvasSurface({
	doc,
	relPath,
	docLoadId,
	isConnected,
	isViewOnly,
	hostSession,
	onHostAction,
	onCommit,
	onOpenReference,
	resolveImage,
	findImageSrc,
	onRegisterCanvas,
}: CanvasSurfaceProps) {
	const canvasRef = useRef<CanvasHandle>(null);

	useEffect(() => {
		onRegisterCanvas(canvasRef.current);
		return () => {
			onRegisterCanvas(null);
		};
	}, [onRegisterCanvas]);

	// The menu is drawn only when an action is offered: the toolbar wraps every
	// slot in a flex item with a gap, so an empty one would still push the name
	// over, and a browser viewer's bar is to start at the name
	const hostMenu = useMemo(
		() =>
			hostSession !== null && hostSession.actions.length > 0 ? (
				<HostMenu
					actions={hostSession.actions}
					onAction={(action) => onHostAction(action, hostSession.token)}
					tokens={viewerTheme.tokens}
				/>
			) : null,
		[hostSession, onHostAction],
	);
	const fileLabel = useMemo(
		() => (
			<FileLabel
				relPath={relPath}
				isConnected={isConnected}
				tokens={viewerTheme.tokens}
			/>
		),
		[relPath, isConnected],
	);

	// The host menu and the file name ride in a section of their own, ahead of the
	// shape set's bar, whose history section opens with the divider separating
	// them from it; left out while view-only, where they are in the bar above.
	// Memoized so the toolbar keeps its memo: `node` is a fresh element on every
	// render.
	const toolbarSections = useMemo<ToolbarSection[]>(
		() =>
			isViewOnly
				? standardToolbarSections
				: [
						{
							id: "file",
							items: [
								...(hostMenu === null
									? []
									: [
											{
												type: "slot" as const,
												id: "host-menu",
												node: hostMenu,
											},
										]),
								{ type: "slot", id: "file-label", node: fileLabel },
							],
						},
						...standardToolbarSections,
					],
		[isViewOnly, hostMenu, fileLabel],
	);

	// The view-only bar goes beside the canvas host rather than in it, since the
	// Canvas root takes the host's whole height
	return (
		<>
			{isViewOnly && (
				<div className="viewer-view-only-bar" style={viewOnlyBarStyle}>
					{hostMenu}
					{fileLabel}
					<span className="viewer-view-only-badge" style={viewOnlyBadgeStyle}>
						{VIEW_ONLY_BADGE_TEXT}
					</span>
				</div>
			)}
			<div className="viewer-canvas-host">
				<Canvas
					ref={canvasRef}
					doc={doc}
					docLoadId={docLoadId}
					onCommit={onCommit}
					onOpenReference={onOpenReference}
					resolveImage={resolveImage}
					findImageSrc={findImageSrc}
					theme={viewerTheme}
					initialConfig={initialConfig}
					stencilLibrary={{ sections: stencilLibrarySections }}
					toolbar={{ sections: toolbarSections }}
					stencilBar={stencilBar}
					viewOnly={isViewOnly}
				/>
			</div>
		</>
	);
}
