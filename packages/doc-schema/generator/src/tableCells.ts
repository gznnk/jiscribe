import type { ObjectDocDefinition } from "@jiscribe/doc";

/**
 * Table cells for the special types whose cells cannot be derived from features
 * (poly / none geometry, and the opaque boxes of svg / image). Every type not
 * listed here is
 * derived from features + summary.
 */
export const SPECIAL_TABLE_CELLS: Readonly<
	Record<
		string,
		{
			/** ai-guide `type` cell (defaults to `` `type` `` when omitted). */
			guideTypeCell?: string;
			/** ai-guide "Required geometry" cell. */
			guideGeometry: string;
		}
	>
> = {
	polyline: {
		guideGeometry: "`points` (open line)",
	},
	polygon: {
		guideGeometry: "`points` (auto-closed)",
	},
	group: {
		guideGeometry: "`children`",
	},
	flow: {
		guideTypeCell: "`flow` (in `root`)",
		guideGeometry:
			"`x`,`y`,`width` + `children` (`height` and where each child sits down are worked out)",
	},
	figure: {
		guideTypeCell: "`figure` (in a flow)",
		guideGeometry:
			"`x`,`y`,`width`,`height` + `children` (the flow sets `x`,`y`,`width`)",
	},
	svg: {
		guideGeometry: "`x`,`y`,`width`,`height` + `svgText`",
	},
	image: {
		guideGeometry: "`x`,`y`,`width`,`height` + `src`",
	},
	connector: {
		guideTypeCell: "`connector` (in `root`)",
		guideGeometry: "`source`,`target`,`points:[]`",
	},
	// The two point-geometry types say what their size comes from, which the
	// generic cell below cannot: one measures a body of text, the other a grid.
	text: {
		guideGeometry:
			'`x`,`y` (no `height`; `width` only with `textLayout: "block"`)',
	},
	table: {
		guideGeometry: "`x`,`y` + `columns`,`rows`,`cells` (no `width`/`height`)",
	},
};

/**
 * Geometry cell per geometry, in the ai-guide spelling (no spaces after the
 * commas). The geometries missing here (poly / none) belong only to types listed
 * in SPECIAL_TABLE_CELLS, which never reach this table; rect therefore doubles as
 * the fallback. A point-geometry type names what its size is measured from
 * there too, this cell knowing only that it is measured.
 */
const GEOMETRY_CELLS: Readonly<Record<string, string>> = {
	rect: "`x`,`y`,`width`,`height`",
	ellipse: "`cx`,`cy`,`rx`,`ry`",
	point: "`x`,`y` (no `width`/`height`: the size comes from the content)",
};

/** Derive the ai-guide "Required geometry" cell from features (special types excluded). */
export function deriveGuideGeometry(definition: ObjectDocDefinition): string {
	return GEOMETRY_CELLS[definition.features.geometry] ?? GEOMETRY_CELLS.rect;
}
