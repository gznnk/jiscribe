// The drawing below is the `glasses` icon of Lucide 1.31.0 (https://lucide.dev),
// copied by hand (a newer Lucide does not reach it), used under the ISC License:
//
// Copyright (c) 2026 Lucide Icons and Contributors
//
// Permission to use, copy, modify, and/or distribute this software for any
// purpose with or without fee is hereby granted, provided that the above
// copyright notice and this permission notice appear in all copies.
//
// THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
// WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
// MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
// ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
// WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
// ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
// OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

import { memo } from "react";

type PreviewIconProps = {
	width?: number;
	height?: number;
};

/**
 * Preview icon: a pair of glasses, for looking without editing.
 *
 * The coordinates are Lucide's as they are, not snapped to whole pixels, so
 * the drawing stays the one the header above names.
 */
const PreviewIconComponent: React.FC<PreviewIconProps> = ({
	width = 24,
	height = 24,
}) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<circle cx="6" cy="15" r="4" />
			<circle cx="18" cy="15" r="4" />
			<path d="M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
			<path d="M2.5 13 5 7c.7-1.3 1.4-2 3-2" />
			<path d="M21.5 13 19 7c-.7-1.3-1.5-2-3-2" />
		</svg>
	);
};

export const PreviewIcon = memo(PreviewIconComponent);
