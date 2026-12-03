import {
  DISCRETE_ORIENTATIONS,
  type BuildingOrientation,
  type GraphData,
  type Point2D,
} from '../graph/index.ts';
import { computeRoadNetwork, type GridCell, type RoutedRoad } from './roadRouter.ts';
import {
  checkBuildingPairClearance,
  createRotatedFootprintOBB,
  DEFAULT_ROAD_CURB_CLEARANCE,
  getAreaIntersectingCells,
  getCenterInsideCells,
  isFootprintWithinBuildableArea,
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
  /** Lightweight incident route preview populated only in 'move' mode on snapped cell/orientation change. */
  readonly previewRoutes: readonly RoutedRoad[];
}

export interface ValidatePlacementOptions {
  /** Vertex being moved (excluded from building collision and its incident roads excluded from road collision). */
  readonly ignoreVertexId?: string | null;
  readonly buildableArea?: BuildableAreaDimensions;
  readonly minBuildingClearance?: number;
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
 * Pure OBB/SAT building placement validator enforcing:
 * 1. Buildable plot bounds
 * 2. Exact rotated-footprint building collision & minimum clearance
 * 3. Non-incident road and forecourt cell conflicts
 */
export function validateBuildingPlacement(
  graph: GraphData,
  position: Point2D,
  orientation: BuildingOrientation,
  options?: ValidatePlacementOptions,
): PlacementValidationResult {
  const area = options?.buildableArea ?? DEFAULT_BUILDABLE_AREA;
  const ignoreVertexId = options?.ignoreVertexId ?? null;
  const minClearance = options?.minBuildingClearance ?? DEFAULT_ROAD_CURB_CLEARANCE;

  const candidateObb = createRotatedFootprintOBB(
    position,
    orientation,
    BUILDING_HALF_FOOTPRINT,
    BUILDING_HALF_FOOTPRINT,
  );
  const centerInsideCells = getCenterInsideCells(candidateObb);
  const intersectingCells = getAreaIntersectingCells(candidateObb);

  if (!isFootprintWithinBuildableArea(candidateObb, area)) {
    return {
      valid: false,
      reasonCode: 'OUT_OF_BOUNDS',
      message: 'Outside buildable plot bounds.',
      centerInsideCells,
      intersectingCells,
    };
  }

  for (const other of graph.vertices) {
    if (other.id === ignoreVertexId) continue;
    const otherObb = createRotatedFootprintOBB(
      other.position,
      other.orientation,
      BUILDING_HALF_FOOTPRINT,
      BUILDING_HALF_FOOTPRINT,
    );
    const pair = checkBuildingPairClearance(candidateObb, otherObb, minClearance);
    if (pair.footprintsOverlap) {
      return {
        valid: false,
        reasonCode: 'BUILDING_OVERLAP',
        message: `Overlaps building ${other.label}.`,
        centerInsideCells,
        intersectingCells,
      };
    }
    if (!pair.meetsClearance) {
      return {
        valid: false,
        reasonCode: 'INSUFFICIENT_CLEARANCE',
        message: `Too close to building ${other.label}.`,
        centerInsideCells,
        intersectingCells,
      };
    }
  }

  // Check against non-incident roads and forecourts (when moving a building, its own incident roads will re-route).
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
    const network = computeRoadNetwork(checkGraph);
    const forecourtKeys = new Set<string>();
    for (const fc of network.forecourts) {
      for (const cell of fc.cells) {
        forecourtKeys.add(`${cell.gx},${cell.gz}`);
      }
    }
    const roadKeys = new Set<string>();
    for (const route of network.routes) {
      for (const cell of route.gridCells) {
        roadKeys.add(`${cell.gx},${cell.gz}`);
      }
    }

    for (const cell of intersectingCells) {
      const key = `${cell.gx},${cell.gz}`;
      if (forecourtKeys.has(key)) {
        return {
          valid: false,
          reasonCode: 'FORECOURT_CONFLICT',
          message: 'Conflicts with an existing building forecourt.',
          centerInsideCells,
          intersectingCells,
        };
      }
      if (roadKeys.has(key)) {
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

  return {
    valid: true,
    reasonCode: 'OK',
    message: 'Valid placement.',
    centerInsideCells,
    intersectingCells,
  };
}

/**
 * Compute lightweight preview routes for edges incident to `movingVertexId`
 * at a proposed `(position, orientation)`.
 */
export function computeMovePreviewRoutes(
  graph: GraphData,
  movingVertexId: string,
  position: Point2D,
  orientation: BuildingOrientation,
): readonly RoutedRoad[] {
  const hasIncident = graph.edges.some(
    (e) => e.sourceId === movingVertexId || e.targetId === movingVertexId,
  );
  if (!hasIncident) return [];

  const previewGraph: GraphData = {
    ...graph,
    vertices: graph.vertices.map((v) =>
      v.id === movingVertexId ? { ...v, position, orientation } : v,
    ),
  };
  const network = computeRoadNetwork(previewGraph);
  return network.routes.filter(
    (r) => r.sourceId === movingVertexId || r.targetId === movingVertexId,
  );
}
