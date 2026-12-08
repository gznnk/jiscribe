import type {
	RichText,
	TextRun,
} from "@jiscribe/doc/model/objects/types/text/RichText";
import { richTextEndsWithNewline } from "@jiscribe/doc/rules/text/rich/richText";
import type React from "react";

import { resolveAutoColor } from "../../utils/resolveAutoColor";

/**
 * One run's characters, carrying only the typography it overrides: every field it
 * leaves unset is absent from the inline style, so it keeps inheriting the
 * TextContent box's (the slot's own styling). The last run of a body ending in a
 * newline also holds that body's trailing `<br>` (see RichTextContent).
 */
const TextRunSpan: React.FC<{ run: TextRun; hasTrailingBreak: boolean }> = ({
	run,
	hasTrailingBreak,
}) => (
	<span
		style={{
			// Resolved with the same resolver as the box, so "auto" follows the theme
			// here too (issue #38).
			color:
				run.fontColor === undefined
					? undefined
					: resolveAutoColor(run.fontColor, "ink"),
			fontSize: run.fontSize,
			fontFamily: run.fontFamily,
			fontWeight: run.fontWeight,
			fontStyle: run.fontStyle,
			textDecoration: run.textDecoration,
		}}
	>
		{run.text}
		{hasTrailingBreak && <br />}
	</span>
);

/**
 * Draws one body of text inside the shared content box: the string itself when
 * nothing in it is styled on its own, one `<span>` per run when parts of it are.
 *
 * An unstyled body deliberately renders as a bare text node, exactly as it did
 * before runs existed — the wrapping is what changes the DOM the export path
 * walks (foreignObjectToSvgText), so it is added only where it carries something.
 *
 * A body ending in a newline gets a `<br>` behind it: under `pre-wrap` the
 * trailing line break opens no line box, so the empty last line the layout
 * counts (layoutVisualLines) would not be drawn, and a centred or bottom-aligned
 * body would be drawn lower than the box sized for that line places it. In the
 * run form the `<br>` goes inside the last run's span, so the empty line is
 * drawn at that run's size, the size the layout measures it at. The editor pads
 * the same way (renderEditableRichText).
 *
 * @param text - The body to draw; the plain form emits no element of its own
 *   besides that `<br>`
 */
export const RichTextContent: React.FC<{ text: RichText }> = ({ text }) => {
	const hasTrailingBreak = richTextEndsWithNewline(text);
	if (typeof text === "string") {
		return (
			<>
				{text}
				{hasTrailingBreak && <br />}
			</>
		);
	}
	const lastIndex = text.length - 1;
	return (
		<>
			{text.map((run, index) => (
				// Runs are the parts of one text, so their position in it is the only
				// identity they have.
				<TextRunSpan
					key={index}
					run={run}
					hasTrailingBreak={hasTrailingBreak && index === lastIndex}
				/>
			))}
		</>
	);
};
