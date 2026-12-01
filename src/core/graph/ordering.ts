import type { Edge, GraphData, Vertex } from './types.ts';

/** Return vertices sorted deterministically per `graph.settings.neighborOrder`. */
export function getCanonicalVertices(graph: GraphData): Vertex[] {
  const copy = [...graph.vertices];
  if (graph.settings.neighborOrder === 'label') {
    copy.sort((a, b) => {
      const cmp = a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
      return cmp !== 0 ? cmp : a.createdAtSeq - b.createdAtSeq;
    });
  } else {
    copy.sort((a, b) => a.createdAtSeq - b.createdAtSeq);
  }
  return copy;
}

/** Map each vertex ID to its 0-based canonical index. */
export function getVertexIndexMap(graph: GraphData): Map<string, number> {
  const map = new Map<string, number>();
  const canonical = getCanonicalVertices(graph);
  for (let i = 0; i < canonical.length; i++) {
    const v = canonical[i];
    if (v) map.set(v.id, i);
  }
  return map;
}

/** Return the effective algorithm weight for an edge (1 in unweighted mode). */
export function getEffectiveWeight(graph: GraphData, edge: Edge): number {
  return graph.settings.weighted ? edge.weight : 1;
}

export interface NeighborEntry {
  readonly vertex: Vertex;
  readonly edge: Edge;
  readonly effectiveWeight: number;
}

/**
 * Return adjacent/outgoing neighbors of `vertexId` ordered by ascending canonical vertex index.
 * Respects `graph.settings.directed`.
 */
export function getNeighbors(graph: GraphData, vertexId: string): NeighborEntry[] {
  const indexMap = getVertexIndexMap(graph);
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const result: Array<NeighborEntry & { readonly rank: number }> = [];

  for (const edge of graph.edges) {
    let neighborId: string | null = null;
    if (edge.sourceId === vertexId) {
      neighborId = edge.targetId;
    } else if (!graph.settings.directed && edge.targetId === vertexId) {
      neighborId = edge.sourceId;
    }
    if (!neighborId) continue;

    const neighbor = vertexById.get(neighborId);
    const rank = indexMap.get(neighborId);
    if (!neighbor || rank === undefined) continue;

    result.push({
      vertex: neighbor,
      edge,
      effectiveWeight: getEffectiveWeight(graph, edge),
      rank,
    });
  }

  result.sort((a, b) => a.rank - b.rank);
  return result.map(({ vertex, edge, effectiveWeight }) => ({ vertex, edge, effectiveWeight }));
}

/** Return edges sorted ascending by `createdAtSeq`. */
export function getCanonicalEdges(graph: GraphData): Edge[] {
  return [...graph.edges].sort((a, b) => a.createdAtSeq - b.createdAtSeq);
}
