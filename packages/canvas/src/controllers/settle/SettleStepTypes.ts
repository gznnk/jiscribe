import type { SettleKind } from "./settleKinds";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/** What a settle step receives besides the state it settles. */
export type SettleContext = {
	/**
	 * The state to compare against, chosen by the transition: usually the state
	 * the transition started from. It is the same reference as the state being
	 * settled when nothing is compared (a forced re-measure).
	 */
	previousState: CanvasControllerState;
	/**
	 * The transition's result as the settling received it, before any step ran:
	 * comparing against it tells what the steps before this one rewrote from
	 * what the transition itself did.
	 */
	transitionResult: CanvasControllerState;
	/** The canvas's registry bundle, the one commands receive. */
	registries: ICanvasRegistries;
	/**
	 * Re-measure content even where nothing changed: web fonts arrived and every
	 * earlier measurement may be off. False on every edit.
	 */
	forceRemeasure: boolean;
};

/**
 * One step of the settling that runs after every edit in the reducer (see
 * `settleTransition`), writing the values derived from what the edit decided: a
 * box measured from its content, a parent's frame, a connector's vertices, the
 * selection. Core's own steps and the ones an object type registers
 * (`ObjectTypeDefinition.settleSteps`) have this one shape.
 *
 * A step keeps four promises:
 *
 * - Nothing to change: it returns the very state it received.
 * - It is idempotent: settling its own result again returns that result as is.
 * - It does not rely on another step of the same kind, which may run before or
 *   after it.
 * - It runs on every drag frame, so it finds what changed without walking the
 *   whole document wherever the objects are a copy-on-write view sharing its
 *   base with `previousState.objects` (as `reconcileObjectContentSizes` does
 *   through `collectCowChangedKeys`), and walks everything only when they are not.
 */
export type SettleStep = {
	/** Where the step runs among the others (see `SETTLE_KINDS`). */
	kind: SettleKind;
	/**
	 * Settles `state`.
	 *
	 * @param state - The transition's result as the steps before this one left it
	 * @param context - The comparison state and the registries (see {@link SettleContext})
	 * @returns `state` itself when nothing had to change
	 */
	settle(
		state: CanvasControllerState,
		context: SettleContext,
	): CanvasControllerState;
};
