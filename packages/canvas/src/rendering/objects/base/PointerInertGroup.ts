import styled from "@emotion/styled";

/**
 * A group drawn but never hit. The shapes in it carry hit areas of their own
 * that ask for the pointer, so the override reaches every element.
 */
export const PointerInertGroup = styled.g`
	pointer-events: none;

	& * {
		pointer-events: none !important;
	}
`;
