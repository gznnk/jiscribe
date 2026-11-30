// docOps aggregation; the public entry is src/doc.ts.
// Layout, naming and the argument-order rule are in ./README.md.
export { createDocOps, type DocOps } from "./createDocOps";
export { type AlignEdge, type DistributeAxis } from "./arrange";
export {
	type ConnectParams,
	type RemappedConnectorEnd,
	type UpdateConnectorEntry,
	type UpdateConnectorParams,
} from "./connectors";
export {
	type AddObjectEntry,
	type AddObjectFlowPlacement,
	type AddObjectParams,
} from "./create";
export { type DeleteObjectsResult } from "./delete";
export {
	FLOW_OUTLINE_TEXT_LENGTH,
	type FlowOutlineEntry,
	type PlaceInFlowParams,
	REMOVED_FROM_FLOW_OFFSET,
	type RemoveFromFlowParams,
	settleFlows,
} from "./flow";
export {
	type ObjectParent,
	type RemoveObjectsFromGroupResult,
} from "./grouping";
export {
	type LayoutDirection,
	type LayoutObjectsParams,
	type LayoutObjectsResult,
} from "./layout";
// Re-exported so a consumer can name the layout's defaults and directions without
// taking a dependency on @jiscribe/layout.
export { LAYERED_LAYOUT_DEFAULTS, LayoutDirections } from "@jiscribe/layout";
export { type GetZOrderResult, type ZOrderPlacement } from "./order";
export {
	ConnectorRouteKeptReasons,
	type ConnectorRouteKeptReason,
	type RouteConnectorsResult,
} from "./routing";
export {
	type ResizeObjectEntry,
	type ResizeObjectParams,
	type SetHeightModeParams,
	type SetPositionEntry,
	type SetPositionParams,
} from "./place";
export { type ObjectFilter, type ObjectSummary } from "./query";
export { type SetPointsEntry, type SetRotationResult } from "./reshape";
export { setExtraProps } from "./extraProps";
export { type SetStyleResult } from "./style";
export { type SetMetaParams, type SetViewParams } from "./surface";
export {
	type InlineTextStyleParams,
	type SetInlineTextStyleEntry,
	type SetTextEntry,
} from "./text";
export { type ObjectTypeSummary } from "./types";
export {
	type AnchorHandleId,
	type EdgeAnchorHandle,
} from "./utils/connectorEndpoints";
export { type StyleParams } from "./utils/styleFields";
export { DocOperationError, TextKeptInOwnFieldsError } from "./errors";
export type { CanvasDoc } from "../model/canvas/CanvasDoc";
// Re-exported so a consumer can name what getObject hands back without reaching into the
// schemas layer.
export type { ObjectDoc } from "../model/objects/base/ObjectDoc";
// Re-exported so a consumer can name an EdgeAnchorHandle's side without reaching into
// the schemas layer.
export type { EdgeAnchorSide } from "../model/objects/types/EndpointRef";
// Re-exported so a consumer can name what getCombinedBounds returns, and the vertices
// setPoints takes, without taking a dependency on @jiscribe/geometry.
export type { Point, Rect } from "@jiscribe/geometry";
