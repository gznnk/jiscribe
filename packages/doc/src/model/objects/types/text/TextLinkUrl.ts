import { isString } from "@jiscribe/basic-validators";

/** Longest URL a link may hold, in UTF-16 code units — the `maxLength` the JSON schema states for it. */
export const TEXT_LINK_URL_MAX_LENGTH = 2048;

/**
 * The form a link's URL is written in, as the source of a regular expression the
 * JSON schema states verbatim as its `pattern` (so it carries no flag of its own,
 * and spells both cases of a scheme out):
 *
 * - `http://` / `https://` with a host right after the slashes. A URL parser reads
 *   `https:settings` too, but as a relative link on an https page.
 * - `mailto:` with a recipient.
 * - No whitespace or control character anywhere.
 */
export const TEXT_LINK_URL_PATTERN =
	"^(?:[Hh][Tt][Tt][Pp][Ss]?://[^/?#\\\\\\s\\u0000-\\u001f\\u007f-\\u009f]|[Mm][Aa][Ii][Ll][Tt][Oo]:[^?#\\s\\u0000-\\u001f\\u007f-\\u009f])[^\\s\\u0000-\\u001f\\u007f-\\u009f]*$";

const textLinkUrlPattern = new RegExp(TEXT_LINK_URL_PATTERN, "u");

/** What a refused link is told, as the predicate a field name reads in front of. */
export const TEXT_LINK_URL_REQUIREMENT = `must be an absolute http:, https: or mailto: URL with no whitespace, at most ${TEXT_LINK_URL_MAX_LENGTH} characters long`;

/**
 * Whether a string is within the length and the form a link's URL is held to: the
 * half of isTextLinkUrl the JSON schema states as well, so a value failing it is
 * reported by an editor reading the schema and one failing only the rest is not.
 *
 * @param url - The string written as the link; `https://a.b:99999/` passes, a port
 *   out of range being only the URL parser's to find
 */
export const hasTextLinkUrlForm = (url: string): boolean =>
	url.length <= TEXT_LINK_URL_MAX_LENGTH && textLinkUrlPattern.test(url);

/**
 * Type guard for a URL a run may link to (`TextRunMarks.link`): the one answer to
 * "may this be opened", asked by the parser, the validators, the doc ops, the
 * paste boundary and whatever draws the link. A drawing side asks it again rather
 * than trusting the document, the value ending up in an `href`.
 *
 * @param value - Value to narrow; only an absolute `http:` / `https:` / `mailto:`
 *   URL passes, the scheme in either case. `javascript:`, `data:`, a relative path,
 *   a fragment and `""` do not, and neither does a value with leading or trailing
 *   whitespace, which is not trimmed
 * @returns True when the value also parses as a URL, so `new URL(value)` is safe on it
 */
export const isTextLinkUrl = (value: unknown): value is string => {
	if (!isString(value) || !hasTextLinkUrlForm(value)) {
		return false;
	}
	try {
		new URL(value);
		return true;
	} catch {
		return false;
	}
};
