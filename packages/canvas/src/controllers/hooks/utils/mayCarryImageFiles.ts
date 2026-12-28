/** What Firefox calls every file while it is still over the page, whatever its type. */
const FIREFOX_UNDISCLOSED_FILE_TYPE = "application/x-moz-file";

/**
 * Whether a drag over the page may be bringing image files. A browser may keep a
 * file's type to itself until the drop, so one it does not disclose counts, and a
 * drag is ruled out only when every file it brings is known to be something else.
 *
 * @param dataTransfer - The drag event's; null (a drag made by a script) carries nothing
 * @returns False for a drag of no files at all, such as selected text or a link
 */
export const mayCarryImageFiles = (
	dataTransfer: DataTransfer | null,
): boolean => {
	if (dataTransfer === null || !dataTransfer.types.includes("Files")) {
		return false;
	}
	const fileItems = Array.from(dataTransfer.items).filter(
		({ kind }) => kind === "file",
	);
	return (
		fileItems.length === 0 ||
		fileItems.some(
			({ type }) =>
				type === "" ||
				type === FIREFOX_UNDISCLOSED_FILE_TYPE ||
				type.startsWith("image/"),
		)
	);
};
