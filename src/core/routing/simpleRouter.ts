import { getCanonicalEdges, type Edge, type GraphData, type Point2D, type Vertex } from '../graph/index.ts';

/** Shared half-width of the square voxel building footprint in logical ground units. */
export const BUILDING_HALF_FOOTPRINT = 1.4;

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
