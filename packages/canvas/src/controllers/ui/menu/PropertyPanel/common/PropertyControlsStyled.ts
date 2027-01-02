import styled from "@emotion/styled";

import { theme } from "../../../../../foundation/theme/themeTokens";
import { swatchBackground } from "../../utils/swatchBackground";

/** Height every control in the panel is drawn at, so rows line up. */
const CONTROL_HEIGHT = "28px";

/** Wrapper of a number field: the input, the letter or unit drawn inside it, and the spin buttons at its right edge. */
export const PropertyNumberFieldRoot = styled.div`
	position: relative;
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	height: ${CONTROL_HEIGHT};
	box-sizing: border-box;
	border: 1px solid ${theme.inputBorder};
	border-radius: ${theme.radius};
	background: ${theme.inputBg};
	/* Keeps the spin buttons' hover fill inside the rounded corners. */
	overflow: hidden;

	&:hover {
		border-color: ${theme.foregroundMuted};
	}

	&:focus-within {
		border-color: ${theme.accent};
		box-shadow: 0 0 0 1px ${theme.accent};
	}
`;

/** The letter naming the axis a field states (X / Y / W / H). */
export const PropertyNumberFieldPrefix = styled.span`
	flex: none;
	padding-left: 6px;
	font-size: 11px;
	color: ${theme.foregroundMuted};
	user-select: none;
`;

/** The unit a field's value is read in (°). */
export const PropertyNumberFieldUnit = styled.span`
	flex: none;
	padding-right: 6px;
	font-size: 11px;
	color: ${theme.foregroundMuted};
	user-select: none;
`;

export const PropertyNumberFieldInput = styled.input`
	flex: 1;
	min-width: 0;
	height: 100%;
	padding: 0 6px;
	border: none;
	background: transparent;
	color: ${theme.inputFg};
	font-size: 12px;
	outline: none;

	/* Only ever shown for a value the selection disagrees on, where the field is
	   left empty on purpose — muted so the dash is not read as a typed value. */
	&::placeholder {
		color: ${theme.inputPlaceholder};
	}
`;

/** The up/down column at the right edge of a number field. */
export const PropertyNumberFieldSpinner = styled.div`
	flex: none;
	display: flex;
	flex-direction: column;
	align-self: stretch;
	width: 16px;
	border-left: 1px solid ${theme.inputBorder};
`;

/** One half of the spinner; the chevron is the icon rotated, so up and down share it. */
export const PropertyNumberFieldSpinButton = styled.button<{
	direction: "up" | "down";
}>`
	flex: 1;
	display: flex;
	/* Each half is 13px tall (the field's 26px inside its border), where a
	   centred 10px icon would land on a half pixel and blur. The two icons hug
	   the middle line instead, 1px off it, mirroring each other. */
	align-items: ${({ direction }) =>
		direction === "up" ? "flex-end" : "flex-start"};
	justify-content: center;
	min-height: 0;
	padding: ${({ direction }) => (direction === "up" ? "0 0 1px" : "1px 0 0")};
	border: none;
	background: transparent;
	color: ${theme.foregroundMuted};
	cursor: pointer;

	& > svg {
		transform: ${({ direction }) =>
			direction === "up" ? "rotate(180deg)" : "none"};
	}

	&:hover {
		background: ${theme.surfaceHover};
		color: ${theme.foreground};
	}
`;

/** The button a dropdown field opens from: a preview plus a chevron. */
export const PropertyDropdownTrigger = styled.button`
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 6px;
	height: ${CONTROL_HEIGHT};
	padding: 0 6px;
	box-sizing: border-box;
	border: 1px solid ${theme.inputBorder};
	border-radius: ${theme.radius};
	background: ${theme.inputBg};
	color: ${theme.inputFg};
	font-size: 12px;
	text-align: left;
	cursor: pointer;

	&:hover {
		border-color: ${theme.accent};
	}
`;

/**
 * A dropdown field's box in its row, stretching the trigger to the row's width.
 * The open panel is not inside it but portalled to the sidebar's root (see
 * PropertyDropdownField).
 */
export const PropertyDropdownFieldRoot = styled.div`
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: stretch;
`;

/**
 * The chevron of a dropdown trigger. Pushed to the right edge whatever the
 * preview is, so a preview with no text of its own (an arrow-head mark) does
 * not leave the chevron hanging beside it.
 */
export const PropertyDropdownChevron = styled.span`
	flex: none;
	display: flex;
	margin-left: auto;
`;

/** Text of a dropdown trigger; ellipsised rather than widening the panel. */
export const PropertyDropdownTriggerLabel = styled.span`
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
`;

/** The box every swatch is drawn in, whatever it is filled with. */
const SWATCH_BOX = `
	flex: none;
	width: 20px;
	height: 20px;
	box-sizing: border-box;
	border: 1px solid ${theme.borderSubtle};
	border-radius: ${theme.radius};
`;

/** The color a swatch shows. */
export const PropertyColorSwatch = styled.span<{ swatchColor: string }>`
	${SWATCH_BOX}
	background: ${({ swatchColor }) => swatchBackground(swatchColor)};
`;

/**
 * Stands in for the swatch where the selection carries several colors: the
 * box split into upright stripes (PropertyColorMixedSwatchSegment), one per
 * color, rather than one fill that would read as the one the row states.
 */
export const PropertyColorMixedSwatch = styled.span`
	${SWATCH_BOX}
	display: flex;
	overflow: hidden;
`;

/** One stripe of PropertyColorMixedSwatch. */
export const PropertyColorMixedSwatchSegment = styled.span<{
	swatchColor: string;
	/** The share of the box's width the stripe takes, 0..1. */
	widthFraction: number;
}>`
	flex: none;
	width: ${({ widthFraction }) => widthFraction * 100}%;
	background: ${({ swatchColor }) => swatchBackground(swatchColor)};
`;

/** The resolved color of an `auto` swatch, named rather than spelled out in hex. */
export const PropertyColorAutoLabel = styled.span`
	color: ${theme.foregroundMuted};
`;

/** The word standing in for a value the selection does not agree on. */
export const PropertyMixedLabel = styled.span`
	color: ${theme.foregroundMuted};
`;

/** Row of segment buttons, sharing the width of the control column. */
export const PropertySegmentedControlRoot = styled.div`
	flex: 1;
	min-width: 0;
	display: flex;
	gap: 2px;
`;

export const PropertySegmentButton = styled.button<{ isActive: boolean }>`
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	height: ${CONTROL_HEIGHT};
	padding: 0;
	box-sizing: border-box;
	border: 1px solid
		${({ isActive }) => (isActive ? theme.accent : "transparent")};
	border-radius: ${theme.radius};
	background: ${({ isActive }) =>
		isActive ? theme.surfaceActive : "transparent"};
	color: ${theme.foreground};
	font-size: 11px;
	cursor: pointer;

	&:hover {
		background: ${theme.surfaceHover};
	}
`;

/**
 * The pressable row of a checkbox: the box and its label together, so the label
 * is as much a target as the box. A whole row of the section rather than a
 * control beside a label, so it starts at the section's left edge.
 */
export const PropertyCheckboxButton = styled.button`
	display: flex;
	align-items: flex-start;
	gap: 8px;
	width: 100%;
	min-height: ${CONTROL_HEIGHT};
	padding: 5px 0;
	box-sizing: border-box;
	border: none;
	background: transparent;
	color: ${theme.foreground};
	font-size: 11px;
	text-align: left;
	cursor: pointer;
`;

/** The box of a checkbox; filled with the accent while on, the check drawn in it. */
export const PropertyCheckboxBox = styled.span<{ isOn: boolean }>`
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 18px;
	height: 18px;
	box-sizing: border-box;
	border: 1px solid ${({ isOn }) => (isOn ? theme.accent : theme.inputBorder)};
	border-radius: 3px;
	background: ${({ isOn }) => (isOn ? theme.accent : theme.inputBg)};
	color: ${theme.surface};
	transition: background-color 0.15s ease;
`;

/** Label of a checkbox. Wraps rather than ellipsising: it is the only thing naming the setting. */
export const PropertyCheckboxLabel = styled.span`
	flex: 1;
	min-width: 0;
	line-height: 18px;
`;

/** Two columns of command buttons filling the section's width. */
export const PropertyCommandGrid = styled.div`
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 6px;
	width: 100%;
`;

/** A command stated by an icon alone, kept square at the height every control is drawn at. */
export const PropertyIconButton = styled.button`
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	width: ${CONTROL_HEIGHT};
	height: ${CONTROL_HEIGHT};
	padding: 0;
	box-sizing: border-box;
	border: 1px solid ${theme.inputBorder};
	border-radius: ${theme.radius};
	background: ${theme.inputBg};
	color: ${theme.foreground};
	cursor: pointer;

	&:hover {
		background: ${theme.surfaceHover};
	}
`;

/** A command stated by its name; disabled while the command cannot run on the selection. */
export const PropertyCommandButton = styled.button`
	min-width: 0;
	height: ${CONTROL_HEIGHT};
	padding: 0 8px;
	box-sizing: border-box;
	border: 1px solid ${theme.inputBorder};
	border-radius: ${theme.radius};
	background: ${theme.inputBg};
	color: ${theme.foreground};
	font-size: 11px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	cursor: pointer;

	&:hover:not(:disabled) {
		background: ${theme.surfaceHover};
	}

	&:disabled {
		color: ${theme.foregroundMuted};
		cursor: default;
	}
`;

/**
 * Equal columns of icon-only command buttons. Narrower than a square control each
 * where the row is full, so six fit the control column; rows sharing a
 * `columnCount` line their buttons up.
 */
export const PropertyIconCommandGrid = styled.div<{ columnCount: number }>`
	flex: 1;
	min-width: 0;
	display: grid;
	grid-template-columns: repeat(
		${({ columnCount }) => columnCount},
		minmax(0, 1fr)
	);
	gap: 4px;
`;

/** A {@link PropertyCommandButton} stating its command by an icon alone, filling its grid cell. */
export const PropertyIconCommandButton = styled(PropertyCommandButton)`
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 0;
`;

/** The inside of a {@link PropertyCommandButton} that pairs an icon with its text. */
export const PropertyCommandButtonContent = styled.span`
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	max-width: 100%;
	vertical-align: middle;

	& > svg {
		flex: none;
	}

	& > span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
`;

/** Wrapper of a text field, drawn as a number field's box without the spinner column. */
export const PropertyTextFieldRoot = styled.div`
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	box-sizing: border-box;
	border: 1px solid ${theme.inputBorder};
	border-radius: ${theme.radius};
	background: ${theme.inputBg};

	&:hover {
		border-color: ${theme.foregroundMuted};
	}

	&:focus-within {
		border-color: ${theme.accent};
		box-shadow: 0 0 0 1px ${theme.accent};
	}
`;

/** The single-line input of a text field; the typography of a number field's own. */
export const PropertyTextFieldInput = styled.input`
	flex: 1;
	min-width: 0;
	height: ${CONTROL_HEIGHT};
	padding: 0 6px;
	box-sizing: border-box;
	border: none;
	background: transparent;
	color: ${theme.inputFg};
	font-size: 12px;
	outline: none;

	&::placeholder {
		color: ${theme.inputPlaceholder};
	}
`;

/**
 * The multi-line input of a text field. Tall enough for a few lines and resizable
 * downwards only, so dragging it cannot widen the sidebar it sits in.
 */
export const PropertyTextFieldTextarea = styled.textarea`
	flex: 1;
	min-width: 0;
	min-height: 64px;
	padding: 5px 6px;
	box-sizing: border-box;
	border: none;
	background: transparent;
	color: ${theme.inputFg};
	font-family: inherit;
	font-size: 12px;
	line-height: 1.4;
	resize: vertical;
	outline: none;

	&::placeholder {
		color: ${theme.inputPlaceholder};
	}
`;
