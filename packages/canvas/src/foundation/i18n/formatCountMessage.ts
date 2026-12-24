/**
 * Fills a message's number in: every `{count}` in it becomes `count`, in plain
 * digits. A message naming no `{count}`, as a host's override may, is returned as
 * it is.
 */
export const formatCountMessage = (message: string, count: number): string =>
	message.replaceAll("{count}", String(count));
