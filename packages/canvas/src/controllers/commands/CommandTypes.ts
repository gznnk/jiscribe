import type { LocaleMessages } from "../../foundation/i18n/resolveLocaleMessages";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/**
 * Definition of a keyboard shortcut.
 */
export type KeyBinding = {
	/**
	 * Physical key code (e.g. "KeyZ", "Delete", "Digit0") — layout-independent.
	 * Used for keys that sit at the same position across JIS/US, such as letter and digit keys.
	 * When code is specified, shift is also checked strictly.
	 */
	code?: string;
	/**
	 * Character key value (e.g. "[", "]", "=", "+") — layout-dependent.
	 * Used for symbol keys whose position differs between JIS/US.
	 * When key is specified, the shift check is skipped (shift is already implied by the character).
	 */
	key?: string;
	/** Ctrl key */
	ctrl?: boolean;
	/** Shift key — effective only for the code-based form */
	shift?: boolean;
	/** Alt key */
	alt?: boolean;
	/** Cmd key (Mac) */
	meta?: boolean;
};

/**
 * Platform-specific keyboard shortcut definitions.
 * Allows different shortcuts for Mac (⌘) and Windows/Linux (Ctrl).
 * Multiple shortcuts can be registered per platform.
 */
export type PlatformKeyBindings = {
	/** Shortcut array for Mac (uses the meta key) */
	mac?: KeyBinding[];
	/** Shortcut array for Windows/Linux (uses the ctrl key) */
	win?: KeyBinding[];
	/** Default for platforms not explicitly specified */
	default: KeyBinding[];
};

/**
 * Definition of a command.
 * An operation executed via a keyboard shortcut or the context menu.
 */
export type Command = {
	/** Unique identifier of the command */
	id: string;
	/**
	 * Label shown in the menu: a plain string or a per-locale dictionary.
	 * Resolved via `messages.commandLabels[id]` (host override) → this label.
	 */
	label: string | LocaleMessages<string>;
	/**
	 * Text of the busy indicator for a command that blocks the main thread long
	 * enough to need one: a plain string or a per-locale dictionary, resolved like
	 * `label` but with no host override. A press from any entry paints the
	 * indicator before running the command, which shows after a short delay so a
	 * quick run shows nothing. Ignored on a command without `execute`.
	 */
	busyLabel?: string | LocaleMessages<string>;
	/**
	 * Category of the command. Only a `"view"` command runs while a drag is under
	 * way or the canvas is in preview; any other, or one without a category, is
	 * refused until the drag or the preview ends (see handleCommand).
	 */
	category?: "edit" | "view" | "arrange" | "selection";

	/**
	 * Determines whether the command can be executed.
	 * Used to enable/disable the menu item.
	 *
	 * Commands that don't need `registries` may omit the parameter — a
	 * `(state) => ...` function still satisfies this type.
	 */
	canExecute: (
		state: CanvasControllerState,
		registries: ICanvasRegistries,
	) => boolean;

	/**
	 * Executes the command and returns a new CanvasControllerState.
	 * Implemented as a pure function (no side effects).
	 * Omitted for callback-executed commands (e.g. paste, whose async clipboard
	 * read cannot be a pure state transition): the registry then holds only the
	 * definition (shortcut / label / category) and execution is wired via the
	 * `callbacks` maps of useKeyboardShortcuts and ContextMenu.
	 */
	execute?: (
		state: CanvasControllerState,
		registries: ICanvasRegistries,
	) => CanvasControllerState;

	/**
	 * Platform-specific keyboard shortcuts.
	 */
	shortcuts?: PlatformKeyBindings;
};

/**
 * A Command whose `execute` is statically guaranteed present.
 * Used where another command composes `execute` directly (e.g. Cut = Copy + Delete).
 */
export type ExecutableCommand = Command & {
	execute: NonNullable<Command["execute"]>;
};
