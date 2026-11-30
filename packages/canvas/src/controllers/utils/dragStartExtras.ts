import type { CanvasControllerState, DragStartSnapshot } from "../CanvasTypes";

/**
 * The key one value in a drag's start snapshot `extras` is filed under, carrying
 * the value's type. `id` is unique among the keys; nothing checks it at run time.
 */
export type DragStartExtraKey<T> = {
	readonly id: string;
	/** Never set: holds `T` so a key's type travels with it. */
	readonly __type?: T;
};

/**
 * A key for a value in the start snapshot's `extras`.
 *
 * @param id - The name it is filed under; unique among all keys, which is not checked
 */
export const createDragStartExtraKey = <T>(
	id: string,
): DragStartExtraKey<T> => ({
	id,
});

/**
 * The value filed under `key` in a drag's start snapshot.
 *
 * @param snapshot - The drag's start snapshot; undefined when no drag is open
 * @param key - The key the value was put in with
 * @returns undefined when there is no snapshot, no `extras`, or nothing under the key
 */
export const readDragStartExtra = <T>(
	snapshot: DragStartSnapshot | undefined,
	key: DragStartExtraKey<T>,
): T | undefined => snapshot?.extras?.[key.id] as T | undefined;

/**
 * The state with `value` filed under `key` in the open drag's start snapshot,
 * the snapshot copied and every other value in `extras` kept.
 *
 * @param state - The state whose drag gets the value; returned as is when no drag is open
 * @param key - The key to file it under; a value already under it is replaced
 * @param value - Settled at dragStart, read for the rest of the drag
 */
export const withDragStartExtra = <T>(
	state: CanvasControllerState,
	key: DragStartExtraKey<T>,
	value: T,
): CanvasControllerState => {
	const { drag } = state;
	if (drag === null) {
		return state;
	}
	return {
		...state,
		drag: {
			...drag,
			startSnapshot: {
				...drag.startSnapshot,
				extras: { ...drag.startSnapshot.extras, [key.id]: value },
			},
		},
	};
};
