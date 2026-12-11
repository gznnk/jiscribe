/**
 * What a failure to read a file is reported as. An error from opening the file
 * names it already (Node's message carries the path); one from reading what was
 * opened — EISDIR on a directory, say — does not, so the path is put in.
 *
 * @param path The file being read, as the message is to name it
 * @param error What the read threw
 */
export const describeReadFailure = (path: string, error: unknown): string => {
	const reason = error instanceof Error ? error.message : String(error);
	const errorPath =
		typeof error === "object" && error !== null
			? (error as { path?: unknown }).path
			: undefined;
	return typeof errorPath === "string"
		? `failed to read file: ${reason}`
		: `failed to read ${path}: ${reason}`;
};
