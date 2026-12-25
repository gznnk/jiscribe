/** The elements whose text is none a reader of the page sees, or that are drawn and not read. */
export const IGNORED_TAG_NAMES: ReadonlySet<string> = new Set([
	"audio",
	"canvas",
	"embed",
	"head",
	"iframe",
	"img",
	"noscript",
	"object",
	"script",
	"select",
	"style",
	"svg",
	"template",
	"textarea",
	"title",
	"video",
]);
