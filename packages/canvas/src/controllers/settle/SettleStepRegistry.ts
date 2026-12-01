import { SETTLE_KINDS, isSettleKind } from "./settleKinds";
import type { SettleKind } from "./settleKinds";
import type { SettleStep } from "./SettleStepTypes";
import { contentSizeSettleStep } from "./steps/contentSizeSettleStep";
import { selectionSettleStep } from "./steps/selectionSettleStep";

/** Core's own steps, which every canvas runs whatever types it holds. */
const CORE_SETTLE_STEPS: readonly SettleStep[] = [
	contentSizeSettleStep,
	selectionSettleStep,
];

/**
 * Per-canvas registry of the steps `settleTransition` runs, grouped by kind.
 * Core's steps are in it from the start (createSettleStepRegistry); an object
 * type's come in through `ObjectTypeDefinition.settleSteps`.
 */
export class SettleStepRegistry {
	private readonly stepsByKind = new Map<SettleKind, SettleStep[]>(
		SETTLE_KINDS.map((kind) => [kind, []]),
	);

	/**
	 * Adds a step after the ones of its kind already registered.
	 *
	 * @param step - Its `kind` must be one of `SETTLE_KINDS`
	 * @throws When `step.kind` is not one of `SETTLE_KINDS`, which only core extends
	 */
	register(step: SettleStep): this {
		const kind: unknown = step.kind;
		if (!isSettleKind(kind)) {
			throw new Error(
				`SettleStepRegistry: unknown settle kind "${String(kind)}" (the kinds are ${SETTLE_KINDS.join(", ")})`,
			);
		}
		this.stepsByKind.get(kind)?.push(step);
		return this;
	}

	/**
	 * Adds several steps, each under the rule of {@link register}.
	 *
	 * @param steps - Registered in array order
	 */
	registerAll(steps: readonly SettleStep[]): this {
		for (const step of steps) {
			this.register(step);
		}
		return this;
	}

	/**
	 * The steps of one kind.
	 *
	 * @param kind - One of `SETTLE_KINDS`
	 * @returns The kind's steps in registration order; empty for a kind nothing registered
	 */
	stepsOf(kind: SettleKind): readonly SettleStep[] {
		return this.stepsByKind.get(kind) ?? [];
	}
}

/** A registry holding core's own steps, ready for the object types' to be added. */
export const createSettleStepRegistry = (): SettleStepRegistry =>
	new SettleStepRegistry().registerAll(CORE_SETTLE_STEPS);
