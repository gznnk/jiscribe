import styled from "@emotion/styled";

/**
 * The grab rect itself. Transparent but hit-tested, so it grabs without being
 * seen; dragging it moves the shape rather than the label.
 */
export const HitAreaRect = styled.rect`
	fill: transparent;
	stroke: none;
	pointer-events: auto;

	&:focus {
		outline: none;
	}
`;
