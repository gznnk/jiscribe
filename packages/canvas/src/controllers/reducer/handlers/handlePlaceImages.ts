import { type ImageDoc, ImageFeatures } from "@jiscribe/doc";
import type { Dimensions } from "@jiscribe/geometry";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { rebrand } from "../../../states/objects/utils/rebrand";
import type { CanvasControllerState } from "../../CanvasTypes";
import { DUPLICATE_OFFSET } from "../../commands/selection/utils/computeDuplicateOffset";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { commitTextEditIfNeeded } from "../../textEdit/commitTextEditIfNeeded";
import { calcVisibleWorldRect } from "../../utils/camera/calcVisibleWorldRect";
import { commitEdit } from "../../utils/commitEdit";
import { finishPathDraw } from "../../utils/finishPathDraw";
import { closeStencilPopups } from "../../utils/uiState/closeStencilPopups";
import { NORMAL_MODE } from "../../utils/uiState/normalMode";
import type { PlaceImagesAction } from "../CanvasActions";

/** The most of the view's width and height a placed image takes; a larger one is scaled down to it. */
const MAX_VIEW_SHARE = 0.8;

/** Side of the square given to an image stating no size of its own (an SVG, in some browsers). */
const UNSIZED_IMAGE_SIDE = 200;

/**
 * The size an image is placed at: its own, one px to one world unit, scaled down
 * with its proportions kept when it would not fit in the view. Never scaled up.
 */
const calcPlacedSize = (
	naturalSize: Dimensions,
	visibleSize: Dimensions,
): Dimensions => {
	const { width, height } =
		naturalSize.width > 0 && naturalSize.height > 0
			? naturalSize
			: { width: UNSIZED_IMAGE_SIDE, height: UNSIZED_IMAGE_SIDE };
	// An unmeasured container shows nothing yet, so there is no view to fit in.
	if (visibleSize.width <= 0 || visibleSize.height <= 0) {
		return { width, height };
	}
	const scale = Math.min(
		1,
		(visibleSize.width * MAX_VIEW_SHARE) / width,
		(visibleSize.height * MAX_VIEW_SHARE) / height,
	);
	return { width: width * scale, height: height * scale };
};

/**
 * Places image files the user dropped or picked as `image` objects on top of the
 * drawing and selects them, as one edit. A text edit or a path under way is
 * finished first, as placing a shape from the library does.
 *
 * The docs are built here rather than by an ObjectFactory: a factory would offer
 * the type to everything that makes shapes from a type name alone, and an image
 * without a file is nothing.
 *
 * @param state - The state to place in; not previewing and with no drag open (the reducer sees to both)
 * @param images - What to place, bottom first; each after the first lands a step (DUPLICATE_OFFSET) on from the one before
 * @param center - Where the first image's center goes, in world coordinates
 * @param registries - `image` has to be a registered type
 */
export const handlePlaceImages = (
	state: CanvasControllerState,
	{ images, center }: Pick<PlaceImagesAction, "images" | "center">,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const committed = commitTextEditIfNeeded(
		finishPathDraw(state, registries),
		registries,
	);
	const visibleSize = calcVisibleWorldRect(committed.viewport);

	const placedObjects = images.map(
		({ src, naturalSize }, index): ObjectState => {
			const { width, height } = calcPlacedSize(naturalSize, visibleSize);
			return registries.objectMapper.toState(
				rebrand<ImageDoc>({
					id: crypto.randomUUID(),
					type: ImageFeatures.type,
					x: center.x + DUPLICATE_OFFSET.x * index - width / 2,
					y: center.y + DUPLICATE_OFFSET.y * index - height / 2,
					width,
					height,
					lockAspectRatio: true,
					src,
				}),
			);
		},
	);
	const placedIds = placedObjects.map(({ id }) => id);
	const objects = {
		...committed.objects,
		...Object.fromEntries(placedObjects.map((object) => [object.id, object])),
	};

	return commitEdit({
		...committed,
		objects,
		rootIds: [...committed.rootIds, ...placedIds],
		selection: { objectIds: placedIds, part: null },
		multiSelectGroup: createMultiSelectGroup(
			placedIds,
			objects,
			registries,
			null,
		),
		mode: NORMAL_MODE,
		contextMenuPosition: null,
		objectMenuOpenId: null,
		...closeStencilPopups(),
	});
};
