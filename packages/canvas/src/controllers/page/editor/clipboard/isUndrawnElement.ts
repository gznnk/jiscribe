/** The elements whose text is none a reader of the page sees, or that are drawn and not read. */
const IGNORED_TAG_NAMES: ReadonlySet<string> = new Set([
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

/** Whether pasted HTML shows nothing of an element that could be read as text. */
export const isUndrawnElement = (element: HTMLElement): boolean =>
	IGNORED_TAG_NAMES.has(element.localName) ||
	element.hasAttribute("hidden") ||
	element.style.display === "none";
