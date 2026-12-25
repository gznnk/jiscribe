import { memo } from "react";

import { CanvasFile } from "./CanvasFile";
import type { CanvasProps } from "./CanvasProps";

const CanvasComponent = (props: CanvasProps) => <CanvasFile {...props} />;

/**
 * The component a host mounts: the public name of {@link CanvasFile}, which holds
 * the file's state and draws its screens.
 */
export const Canvas = memo(CanvasComponent);
