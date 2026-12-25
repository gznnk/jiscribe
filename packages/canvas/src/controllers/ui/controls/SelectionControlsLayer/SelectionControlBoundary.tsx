import { Component } from "react";
import type { ReactNode } from "react";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";

type SelectionControlBoundaryProps = {
	/** The control's `data-action` value, named in the warning. */
	action: string;
	/** The selected object. A throw is held against this very state: the next one is drawn again. */
	object: ObjectState;
	/** The control. */
	children: ReactNode;
};

type SelectionControlBoundaryState = {
	/** The state the control threw on, or null while it draws. */
	failedObject: ObjectState | null;
	/** Set by React on the throw, before `failedObject` is known. */
	hasFailed: boolean;
};

/**
 * Keeps one selection control's throw from taking the canvas down, as
 * ObjectRenderBoundary does an object's drawing. The two go together: a control
 * laid out by what its shape is drawn from (a table's grips, by the table's layout)
 * throws on the state the shape does, and an object that could not be drawn can
 * still be selected. The control is then left out, with a warning.
 */
export class SelectionControlBoundary extends Component<
	SelectionControlBoundaryProps,
	SelectionControlBoundaryState
> {
	state: SelectionControlBoundaryState = {
		failedObject: null,
		hasFailed: false,
	};

	static getDerivedStateFromError(): Partial<SelectionControlBoundaryState> {
		return { hasFailed: true };
	}

	static getDerivedStateFromProps(
		props: SelectionControlBoundaryProps,
		state: SelectionControlBoundaryState,
	): Partial<SelectionControlBoundaryState> | null {
		if (state.failedObject !== null && state.failedObject !== props.object) {
			return { failedObject: null, hasFailed: false };
		}
		return null;
	}

	componentDidCatch(error: unknown): void {
		const { action, object } = this.props;
		console.warn(
			`[Canvas] the control ${action} of ${object.type} ${object.id} could not be drawn: ${error instanceof Error ? error.message : String(error)}`,
		);
		this.setState({ failedObject: object });
	}

	render(): ReactNode {
		return this.state.hasFailed ? null : this.props.children;
	}
}
