import { MAX_LIST_LEVEL } from "@jiscribe/doc";

/** The `listLevel` a value from outside stands for: the nearest one, 0 for what is no whole number. */
export const toListLevel = (value: unknown): number => {
	const level = Number(value);
	return Number.isInteger(level)
		? Math.min(Math.max(level, 0), MAX_LIST_LEVEL)
		: 0;
};
