import { isTextLinkUrl } from "@jiscribe/doc";

/**
 * A host a web address may be typed with and no scheme: one with a dot inside it,
 * or `localhost`; a port may follow. A word without a dot is left out, being as
 * likely a file or a heading as a host.
 */
const SCHEMELESS_HOST_PATTERN = /^(?:localhost|[^@:]*[^@:.]\.[^@:.][^@:]*)$/i;

/** `host` or `host:port`, the port in digits, which is what tells it from a scheme. */
const HOST_AND_PORT_PATTERN = /^([^@:]+)(?::\d+)?$/;

/** `recipient@host`, with no scheme and nothing after the host. */
const MAIL_ADDRESS_PATTERN = /^[^@:/?#\\]+@([^@:/?#\\]+)$/;

const isSchemelessHost = (host: string | undefined): boolean =>
	host !== undefined && SCHEMELESS_HOST_PATTERN.test(host);

/** The URL with the scheme it was typed without; null when none can be told. */
const addScheme = (address: string): string | null => {
	if (isSchemelessHost(MAIL_ADDRESS_PATTERN.exec(address)?.[1])) {
		return `mailto:${address}`;
	}
	// Up to its path, its query or its fragment; empty for a path (`/a`), a
	// fragment and a scheme-relative URL.
	const authority = address.split(/[/?#\\]/, 1)[0];
	return isSchemelessHost(HOST_AND_PORT_PATTERN.exec(authority)?.[1])
		? `https://${address}`
		: null;
};

/**
 * The URL a person means by what they typed into the link field.
 *
 * @param typed - As typed; whitespace around it is dropped
 * @returns The text itself when it is a URL a link may hold (isTextLinkUrl); with
 *   `https://` put before a web address and `mailto:` before a mail address typed
 *   without one; null for anything else — another scheme (`ftp:`, `tel:`), a path,
 *   a fragment, a word, the empty string
 */
export const completeTextLinkUrl = (typed: string): string | null => {
	const address = typed.trim();
	if (isTextLinkUrl(address)) {
		return address;
	}
	const url = addScheme(address);
	return isTextLinkUrl(url) ? url : null;
};
