import type { Rect } from "@jiscribe/geometry";
import type React from "react";
import { memo } from "react";

import { PointerInertGroup } from "../../objects/base/PointerInertGroup";
import { NestedCanvasOutline } from "../../objects/primitives/NestedCanvas/NestedCanvasStyled";

type EnteredCanvasRegionProps = {
	/** Where the frame lies, in the space of the document being edited. */
	region: Rect;
	/** The `background` of the document being edited; undefined leaves the page showing through. */
	background: string | undefined;
};

/**
 * The frame of the canvas object being edited, as the frame itself draws it
 * from outside: the nested document's background and the outline. The nested
 * objects are drawn over it, by the canvas's own content.
 */
const EnteredCanvasRegionComponent: React.FC<EnteredCanvasRegionProps> = ({
	region,
	background,
}) => (
	<PointerInertGroup data-canvas-export="exclude" data-entered-canvas-region="">
		{background !== undefined && <rect {...region} fill={background} />}
		<NestedCanvasOutline {...region} />
	</PointerInertGroup>
);

export const EnteredCanvasRegion = memo(EnteredCanvasRegionComponent);
