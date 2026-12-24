/**
 * Puts the nodes of a graph in groups: those on a common cycle together, every other one
 * alone.
 *
 * @param count - The nodes are 0 to `count` - 1
 * @param edges - Each from a node to a node; one from a node to itself changes nothing
 * @returns The groups, every edge leading from a group to a later one or staying in its
 *   own, and so an order that a graph with cycles has too
 */
export const groupCycles = (
	count: number,
	edges: readonly (readonly [from: number, to: number])[],
): number[][] => {
	const successors = Array.from({ length: count }, (): number[] => []);
	const predecessors = Array.from({ length: count }, (): number[] => []);
	for (const [from, to] of edges) {
		successors[from].push(to);
		predecessors[to].push(from);
	}
	// Each node after all it leads to, but for those that lead back to it. Kept on a stack
	// of its own, as the call stack would not hold a long chain.
	const finished = new Set<number>();
	const entered = new Set<number>();
	for (let start = 0; start < count; start += 1) {
		const stack = [start];
		while (stack.length > 0) {
			const node = stack[stack.length - 1];
			if (entered.has(node)) {
				finished.add(node);
				stack.pop();
				continue;
			}
			entered.add(node);
			for (const successor of successors[node]) {
				if (!entered.has(successor)) {
					stack.push(successor);
				}
			}
		}
	}
	// From the last finished back, all that lead to a node and are in no group yet are on
	// a cycle with it.
	const grouped = new Set<number>();
	const groups: number[][] = [];
	for (const start of [...finished].reverse()) {
		if (grouped.has(start)) {
			continue;
		}
		grouped.add(start);
		const group = [start];
		// Walking an array also yields what is added to it on the way.
		for (const node of group) {
			for (const predecessor of predecessors[node]) {
				if (!grouped.has(predecessor)) {
					grouped.add(predecessor);
					group.push(predecessor);
				}
			}
		}
		groups.push(group);
	}
	return groups;
};
