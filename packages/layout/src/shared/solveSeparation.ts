import { isSameCoordinate } from "./coordinate";

/** How many times the solver may split a block before it settles for what it has. */
const MAX_SOLVER_SPLITS = 200;

/** A Lagrange multiplier below this is negative enough to split its block. */
const SPLIT_MULTIPLIER = -1e-7;

/** One position for solveSeparation to find, in px along a single axis. */
export type SeparationVariable = {
	/**
	 * Where it would stand in px; the solver keeps the sum of squared distances from
	 * these least.
	 */
	desired: number;
	/**
	 * Held at `desired`, `low` and `high` then ignored; see solveSeparation for when it
	 * gives way.
	 */
	isFixed: boolean;
	/** The least px it may stand at; -Infinity for none. */
	low: number;
	/** The greatest px it may stand at; Infinity for none. */
	high: number;
};

/** `right` stands at least `gap` px past `left`. */
export type SeparationConstraint = {
	/** The index into the variables of the one on the low side. */
	left: number;
	/** The index into the variables of the one on the high side. */
	right: number;
	/**
	 * In px; 0 lets the two coincide, and a negative one lets `right` stand that far
	 * below `left`.
	 */
	gap: number;
};

type SolverVariable = {
	desired: number;
	isFixed: boolean;
	/** Where it stands from its block's position. */
	offset: number;
	block: SolverBlock;
	/** The constraints that hold it past another, in the order they were made. */
	ins: SolverConstraint[];
	/** Those that hold another past it, in the same order. */
	outs: SolverConstraint[];
	/** Those of `ins` held tight inside its block, in the same order. */
	activeIns: SolverConstraint[];
	/** Those of `outs` held tight inside its block, in the same order. */
	activeOuts: SolverConstraint[];
};

/** Active once held tight inside a block: one edge of the block's spanning tree. */
type SolverConstraint = {
	/** Its place in the order they were made. */
	order: number;
	left: SolverVariable;
	right: SolverVariable;
	gap: number;
	multiplier: number;
};

/** How many constraints the solver may still look at, one looked at again counting again. */
type SolverBudget = { constraintsLeft: number };

/** Variables that move together, each at its offset from the block's position. */
type SolverBlock = {
	variables: SolverVariable[];
	/**
	 * The constraints from another block to one of its variables, in the variables'
	 * order, once listed; some may have come to lie within the block since.
	 */
	crossingIns: SolverConstraint[] | undefined;
	/** The same from one of its variables to another block. */
	crossingOuts: SolverConstraint[] | undefined;
	/** Looked through as it stands, and found to hold no constraint to split at. */
	isSettled: boolean;
	freeCount: number;
	/** The sum of each free variable's desired position less its offset. */
	desiredSum: number;
	/** A fixed variable in the block, which pins it. */
	fixed: SolverVariable | undefined;
};

const blockPosition = (block: SolverBlock): number =>
	block.fixed === undefined
		? block.desiredSum / block.freeCount
		: block.fixed.desired - block.fixed.offset;

const positionOf = (variable: SolverVariable): number =>
	blockPosition(variable.block) + variable.offset;

const slackOf = (constraint: SolverConstraint): number =>
	positionOf(constraint.right) - positionOf(constraint.left) - constraint.gap;

const createBlock = (): SolverBlock => ({
	variables: [],
	crossingIns: undefined,
	crossingOuts: undefined,
	isSettled: false,
	freeCount: 0,
	desiredSum: 0,
	fixed: undefined,
});

const addToBlock = (block: SolverBlock, variable: SolverVariable): void => {
	variable.block = block;
	block.variables.push(variable);
	if (variable.isFixed) {
		block.fixed ??= variable;
	} else {
		block.freeCount += 1;
		block.desiredSum += variable.desired - variable.offset;
	}
};

/** Put a constraint that turns active into `active`, which keeps the order they were made in. */
const addActive = (
	active: SolverConstraint[],
	constraint: SolverConstraint,
): void => {
	let index = active.length;
	while (index > 0 && active[index - 1].order > constraint.order) {
		index -= 1;
	}
	active.splice(index, 0, constraint);
};

/** The block's `crossingIns` when `isLeftward`, its `crossingOuts` otherwise, listed now unless they were. */
const listCrossing = (
	block: SolverBlock,
	isLeftward: boolean,
	budget: SolverBudget,
): SolverConstraint[] => {
	const listed = isLeftward ? block.crossingIns : block.crossingOuts;
	if (listed !== undefined) {
		return listed;
	}
	const crossing: SolverConstraint[] = [];
	for (const variable of block.variables) {
		const constraints = isLeftward ? variable.ins : variable.outs;
		budget.constraintsLeft -= constraints.length;
		for (const constraint of constraints) {
			const other = isLeftward ? constraint.left : constraint.right;
			if (other.block !== block) {
				crossing.push(constraint);
			}
		}
	}
	return crossing;
};

/** Keep `crossing` as the block's only list: the other side's is listed anew when needed. */
const setCrossing = (
	block: SolverBlock,
	isLeftward: boolean,
	crossing: SolverConstraint[],
): void => {
	block.crossingIns = isLeftward ? crossing : undefined;
	block.crossingOuts = isLeftward ? undefined : crossing;
};

/** Move every variable of `from` into `into` along `constraint`, which turns active. */
const mergeBlocks = (
	into: SolverBlock,
	from: SolverBlock,
	constraint: SolverConstraint,
	shift: number,
): void => {
	addActive(constraint.left.activeOuts, constraint);
	addActive(constraint.right.activeIns, constraint);
	into.isSettled = false;
	for (const variable of from.variables) {
		variable.offset += shift;
		addToBlock(into, variable);
	}
};

/**
 * Merge the block with the block on the far end of its most violated constraint, on
 * the left side or the right, until none is violated or the budget is spent.
 */
const mergeAcross = (
	start: SolverBlock,
	isLeftward: boolean,
	budget: SolverBudget,
): void => {
	let block = start;
	while (budget.constraintsLeft > 0) {
		let worst: SolverConstraint | undefined;
		let worstSlack = 0;
		const crossing: SolverConstraint[] = [];
		const listed = listCrossing(block, isLeftward, budget);
		budget.constraintsLeft -= listed.length;
		for (const constraint of listed) {
			const other = isLeftward ? constraint.left : constraint.right;
			if (other.block === block) {
				continue;
			}
			crossing.push(constraint);
			const slack = slackOf(constraint);
			if (slack < worstSlack && !isSameCoordinate(slack, 0)) {
				worst = constraint;
				worstSlack = slack;
			}
		}
		setCrossing(block, isLeftward, crossing);
		if (worst === undefined) {
			return;
		}
		const leftBlock = worst.left.block;
		const rightBlock = worst.right.block;
		// What puts the right block's variables in the left block's terms.
		const shift = worst.left.offset + worst.gap - worst.right.offset;
		const isIntoLeft =
			leftBlock.variables.length >= rightBlock.variables.length;
		const [into, from] = isIntoLeft
			? [leftBlock, rightBlock]
			: [rightBlock, leftBlock];
		const intoCrossing = listCrossing(into, isLeftward, budget);
		const fromCrossing = listCrossing(from, isLeftward, budget);
		mergeBlocks(into, from, worst, isIntoLeft ? shift : -shift);
		setCrossing(into, isLeftward, intoCrossing.concat(fromCrossing));
		block = into;
	}
};

/** A variable reached from another of its block along the active constraints between them. */
type TreeStep = {
	variable: SolverVariable;
	/** The constraint it was reached along; none for the variable the walk starts at. */
	via: SolverConstraint | undefined;
};

/** The steps on from one, away from where it was reached: along the variable's `outs`. */
const listStepsRight = ({ variable, via }: TreeStep): TreeStep[] =>
	variable.activeOuts
		.filter((constraint) => constraint !== via)
		.map((constraint) => ({ variable: constraint.right, via: constraint }));

/** The same along the variable's `ins`. */
const listStepsLeft = ({ variable, via }: TreeStep): TreeStep[] =>
	variable.activeIns
		.filter((constraint) => constraint !== via)
		.map((constraint) => ({ variable: constraint.left, via: constraint }));

/**
 * Set the multiplier of every active constraint in the block of `root`, as libvpsc's
 * compute_dfdv: from the derivative of the subtree it leads to. A subtree with a fixed
 * variable can take any force, so its derivative is NaN and the constraint leading to
 * it never splits.
 */
const calcMultipliers = (root: SolverVariable): void => {
	// A tree can be as deep as it has variables, too deep for a function calling itself.
	const steps: TreeStep[] = [{ variable: root, via: undefined }];
	const childRanges: { start: number; end: number }[] = [];
	// Walking a list also yields what is added to it on the way.
	for (const step of steps) {
		const start = steps.length;
		for (const next of listStepsRight(step)) {
			steps.push(next);
		}
		for (const next of listStepsLeft(step)) {
			steps.push(next);
		}
		childRanges.push({ start, end: steps.length });
	}
	const derivatives = new Array<number>(steps.length);
	for (let index = steps.length - 1; index >= 0; index -= 1) {
		const { variable, via } = steps[index];
		let derivative = variable.isFixed
			? NaN
			: 2 * (positionOf(variable) - variable.desired);
		const { start, end } = childRanges[index];
		for (let child = start; child < end; child += 1) {
			derivative += derivatives[child];
		}
		derivatives[index] = derivative;
		if (via === undefined) {
			continue;
		}
		if (Number.isNaN(derivative)) {
			via.multiplier = Infinity;
		} else {
			via.multiplier = variable === via.right ? derivative : -derivative;
		}
	}
};

/** Put `start` and every variable the active constraints lead to from it into the block. */
const populateBlock = (block: SolverBlock, start: SolverVariable): void => {
	const pending: TreeStep[] = [{ variable: start, via: undefined }];
	let step = pending.pop();
	while (step !== undefined) {
		addToBlock(block, step.variable);
		// The last one in is taken next, so the left ones go in last, the first on top.
		for (const next of listStepsRight(step).reverse()) {
			pending.push(next);
		}
		for (const next of listStepsLeft(step).reverse()) {
			pending.push(next);
		}
		step = pending.pop();
	}
};

/**
 * The positions nearest the desired ones in the least squares that keep every
 * constraint and bound, as VPSC (Dwyer, Marriott & Stuckey 2006) finds them: blocks
 * merged along violated constraints in the variables' order, then split where a
 * constraint holds two parts together that would rather part, at most
 * MAX_SOLVER_SPLITS times. Fixed variables pin their blocks; bounds are constraints
 * against fixed variables. A block that comes to hold two fixed variables keeps one
 * where it is and carries the other along, so a bound or a fixed position can give
 * way even where everything could hold, the constraints still holding. Where the
 * constraints cannot all hold, any constraint, bound or fixed position may be left
 * broken. Either way the caller checks.
 *
 * @param variables - In an order that puts every constraint's left before its right
 * @param workLimit - How many constraints it may look at, one looked at again counting
 *   again, before it settles for what it has, any of them then left broken; none by default
 * @returns The position in px of each variable, in the order of `variables`
 */
export const solveSeparation = (
	variables: readonly SeparationVariable[],
	constraints: readonly SeparationConstraint[],
	workLimit = Infinity,
): number[] => {
	const createVariable = (
		desired: number,
		isFixed: boolean,
	): SolverVariable => {
		const block = createBlock();
		const variable: SolverVariable = {
			desired,
			isFixed,
			offset: 0,
			block,
			ins: [],
			outs: [],
			activeIns: [],
			activeOuts: [],
		};
		addToBlock(block, variable);
		return variable;
	};
	let constraintCount = 0;
	const constrain = (
		left: SolverVariable,
		right: SolverVariable,
		gap: number,
	): void => {
		const constraint: SolverConstraint = {
			order: constraintCount,
			left,
			right,
			gap,
			multiplier: 0,
		};
		constraintCount += 1;
		left.outs.push(constraint);
		right.ins.push(constraint);
	};
	const solverVariables = variables.map(({ desired, isFixed }) =>
		createVariable(desired, isFixed),
	);
	const lowBounds: SolverVariable[] = [];
	const highBounds: SolverVariable[] = [];
	variables.forEach(({ isFixed, low, high }, index) => {
		if (isFixed) {
			return;
		}
		if (Number.isFinite(low)) {
			const bound = createVariable(low, true);
			lowBounds.push(bound);
			constrain(bound, solverVariables[index], 0);
		}
		if (Number.isFinite(high)) {
			const bound = createVariable(high, true);
			highBounds.push(bound);
			constrain(solverVariables[index], bound, 0);
		}
	});
	for (const { left, right, gap } of constraints) {
		constrain(solverVariables[left], solverVariables[right], gap);
	}
	const everyVariable = [...lowBounds, ...solverVariables, ...highBounds];
	const budget: SolverBudget = { constraintsLeft: workLimit };
	for (const variable of everyVariable) {
		mergeAcross(variable.block, true, budget);
	}
	for (
		let split = 0;
		split < MAX_SOLVER_SPLITS && budget.constraintsLeft > 0;
		split += 1
	) {
		let splitAt: SolverConstraint | undefined;
		for (const { block } of everyVariable) {
			if (block.isSettled) {
				continue;
			}
			calcMultipliers(block.fixed ?? block.variables[0]);
			for (const variable of block.variables) {
				for (const constraint of variable.activeOuts) {
					if (
						constraint.multiplier < SPLIT_MULTIPLIER &&
						(splitAt === undefined ||
							constraint.multiplier < splitAt.multiplier)
					) {
						splitAt = constraint;
					}
				}
			}
			if (splitAt !== undefined) {
				break;
			}
			block.isSettled = true;
		}
		if (splitAt === undefined) {
			break;
		}
		const { left, right } = splitAt;
		left.activeOuts.splice(left.activeOuts.indexOf(splitAt), 1);
		right.activeIns.splice(right.activeIns.indexOf(splitAt), 1);
		populateBlock(createBlock(), left);
		populateBlock(createBlock(), right);
		mergeAcross(left.block, true, budget);
		mergeAcross(right.block, false, budget);
	}
	return solverVariables.map(positionOf);
};
