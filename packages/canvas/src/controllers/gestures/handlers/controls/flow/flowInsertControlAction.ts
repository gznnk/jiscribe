/** Prefix of the `data-action` a flow's "+" carries. */
const FLOW_INSERT_CONTROL_PREFIX = "flow-insert:";

/**
 * The `data-action` of a flow's "+": `flow-insert:<index>`, the place in the
 * flow's `childIds` it stands for. The "+" carries the flow's id as its `data-id`
 * (FlowInsertControlsLayer); FlowInsertHandler takes this apart again.
 *
 * @param index - Where a child put in there goes: 0 before the first child, the child count after the last
 */
export const flowInsertControlAction = (index: number): string =>
	`${FLOW_INSERT_CONTROL_PREFIX}${index}`;

/**
 * Reads the place a flow's "+" stands for back out of its action.
 *
 * @param action - `event.targetAction`; undefined and any other action give null
 * @returns The index, or null when the action is no `flow-insert:` one or what follows the prefix is not a whole number of 0 or more
 */
export const parseFlowInsertControlAction = (
	action: string | undefined,
): number | null => {
	if (action === undefined || !action.startsWith(FLOW_INSERT_CONTROL_PREFIX)) {
		return null;
	}
	const indexText = action.slice(FLOW_INSERT_CONTROL_PREFIX.length);
	return /^\d+$/.test(indexText) ? Number(indexText) : null;
};
