import {
  DISCRETE_ORIENTATIONS,
  type BuildingOrientation,
  type GraphData,
  type Point2D,
} from '../graph/index.ts';
import {
  BOARD_CONFIG_SPECS,
  computeIncrementalMovePreview,
  computeOctilinearNetwork,
  PRODUCTION_BOARD_PRESET,
  segmentIntersectsExpandedAABB,
  type OctilinearNetworkResult,
  type OctilinearRoute,
} from './octilinear/index.ts';
import { type GridCell, type RoutedRoad } from './roadRouter.ts';
import {
  createRotatedFootprintOBB,
  getAreaIntersectingCells,
  getCenterInsideCells,
} from './rotatedFootprint.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  DEFAULT_BUILDABLE_AREA,
  type BuildableAreaDimensions,
} from './simpleRouter.ts';

export type PlacementReasonCode =
  | 'OK'
  | 'OUT_OF_BOUNDS'
  | 'BUILDING_OVERLAP'
  | 'ROAD_OVERLAP'
  | 'FORECOURT_CONFLICT'
  | 'INSUFFICIENT_CLEARANCE';

export interface PlacementValidationResult {
  readonly valid: boolean;
  readonly reasonCode: PlacementReasonCode;
  readonly message: string;
  readonly centerInsideCells: readonly GridCell[];
  readonly intersectingCells: readonly GridCell[];
}

export interface PlacementPreviewState {
  readonly mode: 'none' | 'place' | 'move';
  readonly movingVertexId: string | null;
  readonly buildingStyleId: string;
  readonly snappedPosition: Point2D;
  readonly orientation: BuildingOrientation;
  readonly validation: PlacementValidationResult;
  /** Lightweight incident route preview populated only in 'move' mode on snapped cell changes. */
  readonly previewRoutes: readonly RoutedRoad[];
  /** Elevation-aware octilinear incident route previews in Move mode. */
  readonly previewOctilinearRoutes?: readonly OctilinearRoute[];
}

export interface ValidatePlacementOptions {
  /** Vertex being moved (excluded from building collision and its incident roads excluded from road collision). */
  readonly ignoreVertexId?: string | null;
  readonly buildableArea?: BuildableAreaDimensions;
  readonly minBuildingClearance?: number;
  /** Optional precomputed non-incident octilinear network to avoid redundant routing on pointer move. */
  readonly precomputedNetwork?: OctilinearNetworkResult | null;
}

/** Snap an arbitrary 2D ground coordinate to the 1.0-unit integer placement grid. */
export function snapPointToGrid(point: Point2D): Point2D {
  return {
    x: Math.round(point.x),
    y: Math.round(point.y),
  };
}

/** Step a discrete building orientation by `deltaSteps` (each step = 45°; +1 = CW, -1 = CCW). */
export function stepDiscreteOrientation(
  current: BuildingOrientation,
  deltaSteps: number,
): BuildingOrientation {
  const count = DISCRETE_ORIENTATIONS.length;
  const idx = DISCRETE_ORIENTATIONS.indexOf(current);
  const safeIdx = idx >= 0 ? idx : 0;
  const nextIdx = (((safeIdx + deltaSteps) % count) + count) % count;
  return DISCRETE_ORIENTATIONS[nextIdx]!;
}

/**
 * Rotation-invariant B3 building placement validator enforcing:
 * 1. Buildable plot bounds (`34×24`, `B3` lot half-extent `1.9u`)
 * 2. Building-to-building overlap (`< 2.6u`) & lot clearance (`< 3.8u`)
 * 3. Non-incident octilinear route and perimeter clearance
 *
 * Keeps `centerInsideCells` and `intersectingCells` distinct from the `5×5` visual preview grid.
 */
export function validateBuildingPlacement(
  graph: GraphData,
  position: Point2D,
  orientation: BuildingOrientation,
  options?: ValidatePlacementOptions,
): PlacementValidationResult {
  const area = options?.buildableArea ?? DEFAULT_BUILDABLE_AREA;
  const ignoreVertexId = options?.ignoreVertexId ?? null;
  const b3Board = BOARD_CONFIG_SPECS[PRODUCTION_BOARD_PRESET];
  const lotHalfExtent = b3Board.lotHalfExtent; // 1.9u
  const buildingFootprint = b3Board.buildingFootprint; // 2.6u

  const candidateObb = createRotatedFootprintOBB(
    position,
    orientation,
    BUILDING_HALF_FOOTPRINT,
    BUILDING_HALF_FOOTPRINT,
  );
  const centerInsideCells = getCenterInsideCells(candidateObb);
  const intersectingCells = getAreaIntersectingCells(candidateObb);

  const halfW = area.width / 2;
  const halfD = area.depth / 2;
  if (
    position.x - lotHalfExtent < -halfW - 1e-6 ||
    position.x + lotHalfExtent > halfW + 1e-6 ||
    position.y - lotHalfExtent < -halfD - 1e-6 ||
    position.y + lotHalfExtent > halfD + 1e-6
  ) {
    return {
      valid: false,
      reasonCode: 'OUT_OF_BOUNDS',
      message: 'Outside buildable plot bounds.',
      centerInsideCells,
      intersectingCells,
    };
  }

  const requiredLotSpan = lotHalfExtent * 2; // 3.8u
  for (const other of graph.vertices) {
    if (other.id === ignoreVertexId) continue;
    const dx = Math.abs(position.x - other.position.x);
    const dy = Math.abs(position.y - other.position.y);
    if (dx < buildingFootprint - 1e-6 && dy < buildingFootprint - 1e-6) {
      return {
        valid: false,
        reasonCode: 'BUILDING_OVERLAP',
        message: `Overlaps building ${other.label}.`,
        centerInsideCells,
        intersectingCells,
      };
    }
    if (dx < requiredLotSpan - 1e-6 && dy < requiredLotSpan - 1e-6) {
      return {
        valid: false,
        reasonCode: 'INSUFFICIENT_CLEARANCE',
        message: `Too close to building ${other.label}.`,
        centerInsideCells,
        intersectingCells,
      };
    }
  }

  const checkGraph: GraphData = ignoreVertexId
    ? {
        ...graph,
        vertices: graph.vertices.filter((v) => v.id !== ignoreVertexId),
        edges: graph.edges.filter(
          (e) => e.sourceId !== ignoreVertexId && e.targetId !== ignoreVertexId,
        ),
      }
    : graph;

  if (checkGraph.edges.length > 0) {
    const network = options?.precomputedNetwork ?? computeOctilinearNetwork(checkGraph);
    for (const route of network.routes) {
      if (route.status === 'unresolved_capacity') continue;
      const halfTrack = route.envelopeWidth / 2 + 0.04;
      for (const seg of route.segments) {
        if (
          segmentIntersectsExpandedAABB(
            seg.p0,
            seg.p1,
            position.x,
            position.y,
            lotHalfExtent + halfTrack,
          )
        ) {
          return {
            valid: false,
            reasonCode: 'ROAD_OVERLAP',
            message: 'Overlaps an existing road.',
            centerInsideCells,
            intersectingCells,
          };
        }
      }
    }
  }

  return {
    valid: true,
    reasonCode: 'OK',
    message: 'Valid placement.',
    centerInsideCells,
    intersectingCells,
  };
}

function toPreviewRoutedRoad(route: OctilinearRoute): RoutedRoad {
  return {
    edgeId: route.edgeId,
    sourceId: route.sourceId,
    targetId: route.targetId,
    weight: route.weight,
    directed: route.directed,
    points: route.waypoints,
    gridCells: [],
    crossings: [],
    laneOffset: route.laneOffset,
    isFallback: route.status === 'unresolved_capacity',
  };
}

/**
 * Compute lightweight preview routes for edges incident to `movingVertexId`
 * at a proposed `(position, orientation)` using selective incremental invalidation.
 */
export function computeMovePreviewRoutes(
  graph: GraphData,
  movingVertexId: string,
  position: Point2D,
  _orientation: BuildingOrientation,
): readonly RoutedRoad[] {
  return computeMovePreviewOctilinearRoutes(graph, movingVertexId, position).map(
    toPreviewRoutedRoad,
  );
}

/**
 * Compute elevation-aware octilinear preview routes for edges incident to `movingVertexId`
 * using selective incremental invalidation.
 */
export function computeMovePreviewOctilinearRoutes(
  graph: GraphData,
  movingVertexId: string,
  position: Point2D,
): readonly OctilinearRoute[] {
  const hasIncident = graph.edges.some(
    (e) => e.sourceId === movingVertexId || e.targetId === movingVertexId,
  );
  if (!hasIncident) return [];

  const inc = computeIncrementalMovePreview(graph, movingVertexId, position);
  return inc.routes.filter(
    (r) => r.sourceId === movingVertexId || r.targetId === movingVertexId,
  );
}
