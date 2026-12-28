import type { ObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc";
import { unionBoundingBoxes } from "@jiscribe/geometry";
import type { BoundingBox } from "@jiscribe/geometry";
import {
	type RefObject,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { useLingeringFlag } from "./useLingeringFlag";
import type { ObjectPartKindRegistry } from "../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import { resolveBorderOutset } from "../../../../../rendering/objects/utils/resolveBorderOutset";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { calcPartRegionWorldBounds } from "../../../../parts/utils/calcPartRegionWorldBounds";
import { useCanvasRegistries } from "../../../../registries/CanvasRegistriesContext";
import type { CanvasSelection } from "../../../../selection/CanvasSelection";
import { calcObjectsBoundingBox } from "../../../../utils/extent/calcObjectBoundingBox";
import { readTextEditDraft } from "../../../../utils/uiState/readTextEditDraft";
import { collectOutlinedPartRegions } from "../../../utils/collectOutlinedPartRegions";
import type { SelectionStyleReader } from "../../SelectionStyleReaderContext";

/** Distance between the ObjectMenu and the outer side of the object's border, or a picked part's box (px) */
const DISTANCE_FROM_OBJECT = 40;

/**
 * How long the menu stays away after the view stops moving (ms).
 *
 * A pan and the fling it leaves behind are separate states, and so are a fling
 * and the next pan: each pair has a gap of a frame or more where neither is set,
 * which without this would flash the menu back for that gap. Long enough to
 * bridge a press that is about to become a drag, short enough to read as the
 * menu simply settling.
 */
const REAPPEAR_DELAY_MS = 200;

type ObjectMenuPosition = {
	/** Whether the menu should be rendered */
	shouldRender: boolean;
	/** x coordinate in the canvas coordinate system */
	x: number;
	/** y coordinate in the canvas coordinate system */
	y: number;
};

/**
 * World bounds of the outlined parts (a picked text slot, say), so the menu sits
 * by the boxes drawn around them rather than by the whole object; null when no
 * part is outlined.
 */
const calcOutlinedPartsBoundingBox = (
	objects: Readonly<Record<string, ObjectState>>,
	objectPartKind: ObjectPartKindRegistry,
	selection: CanvasSelection,
): BoundingBox | null =>
	unionBoundingBoxes(
		collectOutlinedPartRegions(objects, objectPartKind, selection).map(
			calcPartRegionWorldBounds,
		),
	);

/**
 * The objects' box moved out on every side by their thickest border, so the menu
 * keeps clear of the connection anchors, which stand off the border too; null
 * when there is no box. A group has no border of its own, and its children's are
 * not looked into.
 */
const calcBorderedBoundingBox = (
	bounds: BoundingBox | null,
	objectIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
	shapeStyleDefaultsRegistry: ObjectShapeStyleDefaultsRegistry,
): BoundingBox | null => {
	if (bounds === null) {
		return null;
	}
	const borderOutset = objectIds.reduce(
		(widest, id) =>
			id in objects
				? Math.max(
						widest,
						resolveBorderOutset(objects[id], shapeStyleDefaultsRegistry),
					)
				: widest,
		0,
	);
	return {
		left: bounds.left - borderOutset,
		top: bounds.top - borderOutset,
		right: bounds.right + borderOutset,
		bottom: bounds.bottom + borderOutset,
	};
};

/**
 * Computes the coordinates for positioning the menu below the selected object(s),
 * or below the picked parts when they are outlined (a text slot).
 *
 * Since the menu lives inside ScrollSyncedOverlay, coordinates are returned in the
 * canvas coordinate system. The overlay itself follows scrolling, so no viewport offset is needed.
 *
 * - Automatically positions menu above object if it would overflow bottom viewport boundary
 * - Adjusts horizontal position to fit within left/right viewport boundaries
 * - Measures actual menu dimensions from DOM for accurate positioning
 *
 * @param state - Canvas state; the selection, the viewport and everything that hides the menu are read from it
 * @param menuRef - ref of the menu container, measured for its real width and height (the fallback until it is mounted is 0×40)
 * @param isPointerOverMenu - Whether the pointer currently sits on the menu. Together with an open dropdown this is what holds the anchor still while the menu is being used (see the latch below)
 * @param readStyle - Reader of `state`'s selection style, asked whether the menu draws the buttons that come and go with the text (TextFormatMenu)
 */
export function useObjectMenuPosition(
	state: CanvasControllerState,
	menuRef: RefObject<HTMLDivElement | null>,
	isPointerOverMenu: boolean,
	readStyle: SelectionStyleReader,
): ObjectMenuPosition {
	const {
		selection,
		objects,
		viewport,
		contextMenuPosition,
		drag,
		inertialScrolling,
		objectMenuOpenId,
		isChromeExpanded,
		previewOwner,
	} = state;
	const isMarqueeDragging = drag?.kind === "marquee";
	// Whether a session is open, which the menu measurement below keys on: what
	// the session is open over is `selectedIdsString` and `partKey`, deps of the
	// same measurement.
	const isTextEditing = readTextEditDraft(state) !== null;

	// The menu sits below the selection's drawn extent, so a shape whose label
	// hangs outside its geometry box must not have the menu land on the label.
	const registries = useCanvasRegistries();
	const { objectPartKind, objectShapeStyleDefaults } = registries;

	const [menuDimensions, setMenuDimensions] = useState({
		width: 0,
		height: 40,
	});

	// Measure menu dimensions from DOM when it renders or selection changes.
	// Slot selection changes the item set (see filterMenuSectionsForPickedPart), so the
	// width must be re-measured then too or the centering uses the stale width;
	// opening a text editor picks the slot and narrows it the same way, and the
	// editor's own box moves the menu while it is open. The first character typed
	// and the last one deleted change it with the selection standing still
	// (shownTextMarkButtonCount).
	const { objectIds: selectedIds, part } = selection;
	const selectedIdsString = useMemo(
		() => selectedIds.slice().sort().join(","),
		[selectedIds],
	);
	const partKey =
		part === null
			? null
			: `${part.kind}:${part.ranges
					.map((range) => `${range.anchorId}-${range.focusId}`)
					.join(",")}`;

	// Every way the view moves under the selection, as one state: dragging (except
	// while an ObjectMenu dropdown is open, so its sliders stay usable) and the
	// fling a released pan leaves behind. The linger is what keeps the handover
	// between the two from flashing the menu (see REAPPEAR_DELAY_MS).
	const isViewMoving =
		(drag !== null && objectMenuOpenId === null) || inertialScrolling;
	const isViewUnsettled = useLingeringFlag(isViewMoving, REAPPEAR_DELAY_MS);

	const shouldRender = useMemo(() => {
		if (selectedIds.length === 0) {
			return false;
		}
		if (contextMenuPosition !== null) {
			return false;
		}
		// An open text editor keeps the menu: its text items are how a stretch of
		// the text being edited is styled (runOrTextSlotEntry), and the menu is
		// the only place the color and the size of one live. The menu itself never
		// commits the edit — ObjectMenuHandler runs no commit, and the press does
		// not even move the focus off the editing surface (TextEditorFocusScope) —
		// so the session survives a menu interaction instead of being left
		// dangling (U6). A connector's label is no exception: its label items
		// style the label being typed whole.
		// Away while the view moves under the selection — a drag of any kind, and
		// the fling that continues a released pan, which would otherwise fly the
		// menu across the screen.
		if (isViewUnsettled) {
			return false;
		}
		if (isMarqueeDragging) {
			return false;
		}
		// The menu belongs to the collapsed chrome: expanded, the properties
		// sidebar is one press away and states everything the menu does.
		if (isChromeExpanded) {
			return false;
		}
		// Preview edits nothing. Entering it already empties the selection; this
		// keeps the menu away should one arrive anyway.
		if (previewOwner !== null) {
			return false;
		}
		return true;
	}, [
		selectedIds,
		contextMenuPosition,
		isViewUnsettled,
		isMarqueeDragging,
		isChromeExpanded,
		previewOwner,
	]);

	const shownTextMarkButtonCount = shouldRender
		? (["highlight", "link"] as const).filter(
				(kind) => readStyle(kind).kind !== "none",
			).length
		: 0;

	useLayoutEffect(() => {
		if (menuRef.current && shouldRender) {
			const rect = menuRef.current.getBoundingClientRect();
			setMenuDimensions({ width: rect.width, height: rect.height });
		}
	}, [
		menuRef,
		shouldRender,
		selectedIdsString,
		partKey,
		isTextEditing,
		shownTextMarkButtonCount,
	]);

	// Not measured while the menu is hidden: a drag hides it and moves the
	// selection on every frame, which would re-measure every selected object for a
	// box nothing draws.
	const liveBounds = useMemo(
		() =>
			shouldRender
				? (calcOutlinedPartsBoundingBox(objects, objectPartKind, selection) ??
					calcBorderedBoundingBox(
						calcObjectsBoundingBox(selectedIds, objects, registries),
						selectedIds,
						objects,
						objectShapeStyleDefaults,
					))
				: null,
		[
			shouldRender,
			selection,
			selectedIds,
			objects,
			objectPartKind,
			objectShapeStyleDefaults,
			registries,
		],
	);

	// The menu writes properties that resize what it is anchored to: a font size or
	// a bold on a `text` re-measures its box (resizeTextStateToContent), which moves
	// the box's bottom edge and its center. Following that would slide the very
	// control being used out from under the pointer, one step per change. So the
	// anchor is held for as long as the menu is in use — a dropdown open, or the
	// pointer on the menu — and re-taken the moment it is not, which is also what
	// snaps the menu back below the grown object.
	//
	// What is held is the box in canvas coordinates, not the final px: zoom, the
	// viewport clamping and the menu's own measured size all keep updating, so
	// panning or zooming with a dropdown open still places the menu correctly.
	const isMenuInUse = objectMenuOpenId !== null || isPointerOverMenu;
	// The picked part is part of the key, so moving to another slot (Tab) re-anchors
	// even while the menu is in use.
	const anchorKey = `${selectedIdsString}|${partKey ?? ""}`;
	const latchedAnchorRef = useRef({ key: anchorKey, bounds: liveBounds });
	if (
		!shouldRender ||
		!isMenuInUse ||
		latchedAnchorRef.current.key !== anchorKey ||
		latchedAnchorRef.current.bounds === null
	) {
		latchedAnchorRef.current = { key: anchorKey, bounds: liveBounds };
	}
	const bounds = latchedAnchorRef.current.bounds;

	return useMemo(() => {
		if (!shouldRender || !bounds) {
			return { shouldRender: false, x: 0, y: 0 };
		}

		const { left: minX, top: minY, right: maxX, bottom: maxY } = bounds;

		const {
			zoom,
			width: viewportWidth,
			height: viewportHeight,
			minX: vpMinX,
			minY: vpMinY,
		} = viewport;

		// Compute the center X and bottom Y of the whole selection
		// Multiply canvas coordinates by zoom to match the ScrollSyncedOverlay coordinate system
		// (see the ScrollSyncedOverlay comment in CanvasStyled.ts for details)
		const objectCenterX = ((minX + maxX) / 2) * zoom;
		const objectBottomY = maxY * zoom;
		const objectTopY = minY * zoom;

		const menuWidth = menuDimensions.width;
		const menuHeight = menuDimensions.height;

		// Default position: below the object, centered
		let menuCenterX = objectCenterX;
		let menuY = objectBottomY + DISTANCE_FROM_OBJECT;

		// Calculate viewport boundaries in the same coordinate system (ScrollSyncedOverlay internal coordinates)
		const viewportMinX = vpMinX * zoom;
		const viewportMinY = vpMinY * zoom;
		const viewportMaxX = viewportMinX + viewportWidth;
		const viewportMaxY = viewportMinY + viewportHeight;

		// Check if menu overflows viewport vertically (bottom)
		const menuEffectiveBottom = menuY + menuHeight;
		if (menuEffectiveBottom > viewportMaxY) {
			// Position above the object
			menuY = objectTopY - DISTANCE_FROM_OBJECT - menuHeight;
		}

		// Ensure menu doesn't go above viewport
		if (menuY < viewportMinY) {
			menuY = viewportMinY;
		}

		// Horizontal boundary checks
		const menuHalfWidth = menuWidth / 2;
		if (menuCenterX + menuHalfWidth > viewportMaxX) {
			// Adjust to fit within right boundary
			menuCenterX = viewportMaxX - menuHalfWidth;
		}
		if (menuCenterX - menuHalfWidth < viewportMinX) {
			// Adjust to fit within left boundary
			menuCenterX = viewportMinX + menuHalfWidth;
		}

		// Compute the left-edge coordinate directly in px to avoid translateX(-50%),
		// preventing icon blur from sub-pixel rendering
		const menuX = menuCenterX - menuHalfWidth;

		return {
			shouldRender: true,
			x: Math.round(menuX),
			y: Math.round(menuY),
		};
	}, [shouldRender, bounds, viewport, menuDimensions]);
}
