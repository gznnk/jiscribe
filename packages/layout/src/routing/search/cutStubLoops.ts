/** A point of a route, as the indices of the two lines it lies on. */
export type LinePoint = { xi: number; yi: number };

/** The point nearest `from` that the segment from it to `to` shares with a later one; undefined for none. */
const findSharedPoint = (
	from: LinePoint,
	to: LinePoint,
	laterFrom: LinePoint,
	laterTo: LinePoint,
): LinePoint | undefined => {
	const shared = { xi: 0, yi: 0 };
	for (const key of ["xi", "yi"] as const) {
		const min = Math.max(
			Math.min(from[key], to[key]),
			Math.min(laterFrom[key], laterTo[key]),
		);
		const max = Math.min(
			Math.max(from[key], to[key]),
			Math.max(laterFrom[key], laterTo[key]),
		);
		if (min > max) {
			return undefined;
		}
		shared[key] = Math.min(Math.max(from[key], min), max);
	}
	return shared;
};

const cutFirstStubLoop = (path: readonly LinePoint[]): LinePoint[] => {
	const [anchor, tip] = path;
	for (let index = path.length - 1; index > 2; index -= 1) {
		const shared = findSharedPoint(anchor, tip, path[index - 1], path[index]);
		if (shared !== undefined) {
			return [anchor, shared, ...path.slice(index)];
		}
	}
	return [...path];
};

/**
 * A route with the loops over its own stubs taken out. A stub's tip can lie further out
 * than the line the route goes on along, which then takes it back across the stub; cut,
 * the route turns off the stub where it came back to it.
 *
 * @param path - Anchor to anchor, its first and last segments the stubs
 * @returns The path point for point where it comes back to neither stub
 */
export const cutStubLoops = (path: readonly LinePoint[]): LinePoint[] =>
	cutFirstStubLoop(cutFirstStubLoop(path).reverse()).reverse();
