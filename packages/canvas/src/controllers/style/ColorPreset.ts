/** One color a palette offers. */
export type ColorPreset = {
	/** The CSS color a pick writes. */
	value: string;
	/** The English name, looked up in `messages.colorNames` for the one shown. */
	name: string;
};
