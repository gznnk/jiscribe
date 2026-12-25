/** The longest id one object's message repeats for another. */
const MAX_QUOTED_ID_LENGTH = 100;

/**
 * An object's id, quoted for the message of another object, or null when it is too
 * long to repeat there: every object naming it writes it once more, and a file may
 * hold thousands of those.
 *
 * @param id - The id as the file wrote it, of any length
 */
export const quoteOtherObjectId = (id: string): string | null =>
	id.length > MAX_QUOTED_ID_LENGTH ? null : `"${id}"`;
