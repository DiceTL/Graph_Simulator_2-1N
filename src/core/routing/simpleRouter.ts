import { getCanonicalEdges, type Edge, type GraphData, type Point2D, type Vertex } from '../graph/index.ts';

/** Shared half-width of the square voxel building footprint in logical ground units (3.0 x 3.0). */
export const BUILDING_HALF_FOOTPRINT = 1.5;

export interface BuildableAreaDimensions {
  readonly width: number;
  readonly depth: number;
}

export interface PlacementBounds2D {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/**
 * Authoritative logical buildable area shared by placement validation, slot generation,
 * and the renderer's central terrain plot.
 */
export const DEFAULT_BUILDABLE_AREA: BuildableAreaDimensions = {
  width: 34,
  depth: 24,
} as const;

/** Default minimum open gap between adjacent building footprints for comfortable road routing. */
export const DEFAULT_BUILDING_CLEARANCE = 2.0;

/** Valid building-center bounds keeping every footprint strictly inside the buildable area. */
export function getBuildablePlacementBounds(
  area: BuildableAreaDimensions = DEFAULT_BUILDABLE_AREA,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
): PlacementBounds2D {
  const maxX = Math.max(0, area.width / 2 - halfFootprint);
  const maxY = Math.max(0, area.depth / 2 - halfFootprint);
  return { minX: -maxX, maxX, minY: -maxY, maxY };
}

/** True when a building centered at `position` fits completely inside the logical buildable area. */
export function isPositionWithinBuildableArea(
  position: Point2D,
  area: BuildableAreaDimensions = DEFAULT_BUILDABLE_AREA,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
): boolean {
  const bounds = getBuildablePlacementBounds(area, halfFootprint);
  return (
    position.x >= bounds.minX - 1e-6 &&
    position.x <= bounds.maxX + 1e-6 &&
    position.y >= bounds.minY - 1e-6 &&
    position.y <= bounds.maxY + 1e-6
  );
}

/** Compute deterministic grid placement capacity for the given buildable area, footprint, and gap. */
export function computePlacementCapacity(
  area: BuildableAreaDimensions = DEFAULT_BUILDABLE_AREA,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
  clearance = DEFAULT_BUILDING_CLEARANCE,
): number {
  const bounds = getBuildablePlacementBounds(area, halfFootprint);
  const pitch = halfFootprint * 2 + clearance;
  const cols = Math.floor((bounds.maxX - bounds.minX + 1e-6) / pitch) + 1;
  const rows = Math.floor((bounds.maxY - bounds.minY + 1e-6) / pitch) + 1;
  return Math.max(0, cols) * Math.max(0, rows);
}

/**
 * Find the next available non-overlapping placement coordinate inside the logical buildable area.
 * Returns `null` when no grid slot satisfies the requested clearance.
 */
export function findNextAvailablePlacementSlot(
  existingVertices: readonly Vertex[],
  area: BuildableAreaDimensions = DEFAULT_BUILDABLE_AREA,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
  clearance = DEFAULT_BUILDING_CLEARANCE,
): Point2D | null {
  const bounds = getBuildablePlacementBounds(area, halfFootprint);
  const pitch = halfFootprint * 2 + clearance;
  const cols = Math.floor((bounds.maxX - bounds.minX + 1e-6) / pitch) + 1;
  const rows = Math.floor((bounds.maxY - bounds.minY + 1e-6) / pitch) + 1;
  const startX = -((cols - 1) * pitch) / 2;
  const startY = -((rows - 1) * pitch) / 2;
  const minDist = halfFootprint * 2 + clearance * 0.75;

  // Prefer central slots first so newly added buildings feel naturally integrated into the town.
  const candidates: Point2D[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      candidates.push({
        x: Number((startX + c * pitch).toFixed(2)),
        y: Number((startY + r * pitch).toFixed(2)),
      });
    }
  }
  candidates.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || a.y - b.y || a.x - b.x);

  for (const cand of candidates) {
    const blocked = existingVertices.some(
      (v) => Math.abs(v.position.x - cand.x) < minDist && Math.abs(v.position.y - cand.y) < minDist,
    );
    if (!blocked) {
      return cand;
    }
  }
  return null;
}

export interface RoutedRoad {
  readonly edgeId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly points: readonly Point2D[];
}

/**
 * Pick the cardinal entrance anchor on `from`'s footprint perimeter facing `to`.
 * Guarantees every road endpoint meets its building flush.
 */
export function getBuildingEntranceAnchor(from: Point2D, to: Point2D, halfFootprint = BUILDING_HALF_FOOTPRINT): Point2D {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: from.x + (dx >= 0 ? halfFootprint : -halfFootprint), y: from.y };
  }
  return { x: from.x, y: from.y + (dy >= 0 ? halfFootprint : -halfFootprint) };
}

/**
 * Compute a deterministic orthogonal polyline connecting two building entrance anchors.
 * Slice 0 thin router; full obstacle/overpass routing lands in T1.3.
 */
export function routeEdgeBetweenVertices(
  source: Vertex,
  target: Vertex,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
): readonly Point2D[] {
  const start = getBuildingEntranceAnchor(source.position, target.position, halfFootprint);
  const end = getBuildingEntranceAnchor(target.position, source.position, halfFootprint);

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const eps = 1e-4;

  if (Math.abs(dx) < eps || Math.abs(dy) < eps) {
    return [start, end];
  }

  // Symmetric Z-bend along the dominant axis for clean diorama road geometry.
  if (Math.abs(dx) >= Math.abs(dy)) {
    const midX = (start.x + end.x) / 2;
    return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
  }
  const midY = (start.y + end.y) / 2;
  return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
}

/** Compute deterministic 2D road polylines for all edges in a graph. */
export function routeAllRoads(graph: GraphData, halfFootprint = BUILDING_HALF_FOOTPRINT): readonly RoutedRoad[] {
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const edges: readonly Edge[] = getCanonicalEdges(graph);
  const routes: RoutedRoad[] = [];

  for (const edge of edges) {
    const source = vertexById.get(edge.sourceId);
    const target = vertexById.get(edge.targetId);
    if (!source || !target) continue;
    routes.push({
      edgeId: edge.id,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      points: routeEdgeBetweenVertices(source, target, halfFootprint),
    });
  }

  return routes;
}
