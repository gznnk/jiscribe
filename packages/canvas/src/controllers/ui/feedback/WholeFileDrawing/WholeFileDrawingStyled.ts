import styled from "@emotion/styled";

/**
 * The box the whole file is drawn in for a snapshot: the live view's size, off
 * its layout and never seen. Only what is not inherited may hide it: an inherited
 * property (`visibility`, `pointer-events`) reaches the computed styles the export
 * bakes into the file.
 */
export const UnseenLayer = styled.div`
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	overflow: hidden;
	opacity: 0;
`;
