import type { ViewDoc } from "./ViewDoc";
import type { MetaDoc } from "../objects/base/MetaDoc";
import type { ObjectDoc } from "../objects/base/ObjectDoc";
import { exhaustiveKeysOf } from "../objects/utils/exhaustiveKeys";

export type CanvasDoc = CanvasDocV1;

export type CanvasDocAny = CanvasDocV1;

/**
 * `root` is a single top-level array representing z-order (back → front).
 * It holds objects and connectors (type === "connector") mixed together, so the
 * order is directly the stacking order. Connectors are never group children and
 * exist only directly under root.
 *
 * A document of text holds one `page` there and nothing beside it, its paragraphs
 * being that page's children (`PageDoc`).
 *
 * An entry of a type the reader does not know is an `OpaqueObjectDoc`: kept
 * where it is and written back unchanged, so the tree may hold objects no one
 * reading it understands.
 */
export type CanvasDocV1 = {
	/**
	 * Legacy JSON-Schema pointer. The bundled `$schema` feature was retired, so this
	 * field is no longer produced or consumed by jiscribe. It is kept here only so an
	 * existing `.jis` carrying a `$schema` line is *tolerated* on input (parse
	 * accepts it rather than erroring) — it is deliberately NOT round-tripped: the save
	 * path (`canvasToDoc`) drops it, because CanvasState has no place to hold it and
	 * reintroducing a persisted schema pointer only re-creates the confusion the removal
	 * was meant to end. So "edit a `$schema` file and the line disappears on save" is
	 * intended behavior, not a bug. The canvas's external-sync comparison likewise ignores it.
	 */
	$schema?: string;
	version: 1;
	/**
	 * The document's own note — its name and what it is about — in the same
	 * record an object carries (see {@link MetaDoc}). Nothing is drawn from it;
	 * an image export writes the name and description as the SVG's `<title>` /
	 * `<desc>`. Omitted when the document states none.
	 */
	meta?: MetaDoc;
	/**
	 * Canvas surface color as a literal CSS color string (like shape `fill`, a
	 * concrete color — not a `var(...)` — so the file stays portable). Omit to
	 * follow the theme's `canvasBg`. When set it is the surface for both display
	 * and image export, and the grid line color is derived from it so the grid
	 * stays readable on any background (see `deriveGridLineColor`). In a document of
	 * text it is the color of the paper.
	 */
	background?: string;
	/**
	 * Display declaration: the empty space that belongs around the drawing and how
	 * the view is framed on open (see {@link ViewDoc}). Presentation only — it
	 * frames rendered images and the initial camera, and constrains neither the
	 * geometry nor the editing. In a document of text it is kept and read by nothing.
	 */
	view?: ViewDoc;
	root: ObjectDoc[];
};

/**
 * Field names the document frame itself carries. Built from the type the same way
 * OBJECT_COMMON_KEYS is, so a field added to {@link CanvasDocV1} reaches the
 * accepted-name set the parser checks the root against (`checkStructure`) or fails
 * to compile.
 */
export const CANVAS_DOC_KEYS = exhaustiveKeysOf<CanvasDocV1>()([
	"$schema",
	"version",
	"meta",
	"background",
	"view",
	"root",
] as const);
