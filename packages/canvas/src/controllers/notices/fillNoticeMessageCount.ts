/**
 * Fills a notice text's number in: every `{count}` in it becomes `count`, in plain
 * digits. A text naming no `{count}`, as a host's override may, is returned as
 * it is.
 */
export const fillNoticeMessageCount = (
	message: string,
	count: number,
): string => message.replaceAll("{count}", String(count));
