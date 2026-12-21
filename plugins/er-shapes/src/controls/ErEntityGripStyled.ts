import styled from "@emotion/styled";

/** A grip's bar. Its paints are theme vars, so they go on through `style`. */
export const ErEntityGripBar = styled.rect`
	pointer-events: none;
`;

/**
 * The pressable region over a grip's bar. Unpainted, so `pointer-events: all`
 * is what makes it hit-tested.
 */
export const ErEntityGripHitArea = styled.rect`
	fill: none;
	pointer-events: all;
	cursor: pointer;
`;
