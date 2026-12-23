/** How the stencil bar is drawn: `Canvas`'s `stencilBar` prop. */
export type StencilBarOptions = {
	/**
	 * Whether to render the bar (default `true`). `false` removes it, presets and
	 * "Other shapes" alike: for read-only hosts (a render harness), or a host
	 * that keeps its presets on the top bar instead.
	 */
	show?: boolean;
	/**
	 * Presets pinned on the bar, in display order (default
	 * `DEFAULT_STENCIL_BAR_PRESET_IDS`). An id naming no registered preset (a
	 * plugin the host did not apply) is skipped, as is, while the person is
	 * inside a `canvas` object, one of a type holding a document; an empty
	 * array, or one whose ids are all skipped, leaves the "Other shapes" button
	 * alone on the bar. Naming the same id twice throws.
	 */
	presetIds?: readonly string[];
};
