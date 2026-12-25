export const ObjectTypes = [
	"rect",
	"ellipse",
	"text",
	"polyline",
	"polygon",
	"group",
	"connector",
	"svg",
	"image",
	"canvas",
	"page",
	"paragraph",
] as const;

export type ObjectType = (typeof ObjectTypes)[number] | (string & {});

/**
 * The built-in types found in a page document alone (PageDoc), and in no drawing:
 * what enumerates the types a drawing may hold leaves them out.
 */
export const PageOnlyObjectTypes = [
	"page",
	"paragraph",
] as const satisfies readonly (typeof ObjectTypes)[number][];
