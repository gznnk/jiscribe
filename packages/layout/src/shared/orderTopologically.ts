/**
 * The nodes 0 to `count` - 1 in an order keeping every edge's from before its to,
 * ties broken by the nodes' own order, and a cycle by taking its earliest node first.
 */
export const orderTopologically = (
	count: number,
	edges: readonly (readonly [number, number])[],
): number[] => {
	// Each node's successors, from `successorStarts` of it up to that of the next.
	const successorStarts = new Int32Array(count + 1);
	const inDegrees = new Int32Array(count);
	for (const edge of edges) {
		successorStarts[edge[0] + 1] += 1;
		inDegrees[edge[1]] += 1;
	}
	for (let node = 0; node < count; node += 1) {
		successorStarts[node + 1] += successorStarts[node];
	}
	const successors = new Int32Array(edges.length);
	const successorFills = successorStarts.slice(0, count);
	for (const edge of edges) {
		successors[successorFills[edge[0]]] = edge[1];
		successorFills[edge[0]] += 1;
	}
	// Kept descending, so the earliest ready node is popped from the end.
	const ready: number[] = [];
	const makeReady = (index: number): void => {
		let low = 0;
		let high = ready.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (ready[middle] > index) {
				low = middle + 1;
			} else {
				high = middle;
			}
		}
		ready.splice(low, 0, index);
	};
	inDegrees.forEach((inDegree, index) => {
		if (inDegree === 0) {
			makeReady(index);
		}
	});
	const isPlaced = new Array<boolean>(count).fill(false);
	const sequence: number[] = [];
	let earliestUnplaced = 0;
	while (sequence.length < count) {
		if (ready.length === 0) {
			while (isPlaced[earliestUnplaced]) {
				earliestUnplaced += 1;
			}
			makeReady(earliestUnplaced);
		}
		const index = ready.pop() as number;
		if (isPlaced[index]) {
			continue;
		}
		isPlaced[index] = true;
		sequence.push(index);
		for (
			let at = successorStarts[index];
			at < successorStarts[index + 1];
			at += 1
		) {
			const successor = successors[at];
			inDegrees[successor] -= 1;
			if (inDegrees[successor] === 0 && !isPlaced[successor]) {
				makeReady(successor);
			}
		}
	}
	return sequence;
};
