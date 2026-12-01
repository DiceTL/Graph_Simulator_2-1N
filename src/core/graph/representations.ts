import { getCanonicalVertices, getEffectiveWeight, getNeighbors, type NeighborEntry } from './ordering.ts';
import type { GraphData, Vertex } from './types.ts';

export interface AdjacencyMatrixData {
  readonly vertices: readonly Vertex[];
  readonly matrix: readonly (readonly number[])[];
}

export interface AdjacencyListRow {
  readonly vertex: Vertex;
  readonly neighbors: readonly NeighborEntry[];
}

/** Derive the canonical Adjacency Matrix from a pure GraphData snapshot. */
export function deriveAdjacencyMatrix(graph: GraphData): AdjacencyMatrixData {
  const vertices = getCanonicalVertices(graph);
  const indexById = new Map(vertices.map((v, i) => [v.id, i]));
  const n = vertices.length;
  const matrix: number[][] = Array.from({ length: n }, () => Array<number>(n).fill(0));

  for (const edge of graph.edges) {
    const i = indexById.get(edge.sourceId);
    const j = indexById.get(edge.targetId);
    if (i === undefined || j === undefined) continue;
    const w = getEffectiveWeight(graph, edge);
    const rowI = matrix[i];
    if (rowI) rowI[j] = w;
    if (!graph.settings.directed) {
      const rowJ = matrix[j];
      if (rowJ) rowJ[i] = w;
    }
  }

  return { vertices, matrix };
}

/** Derive the canonical Adjacency List from a pure GraphData snapshot. */
export function deriveAdjacencyList(graph: GraphData): readonly AdjacencyListRow[] {
  const vertices = getCanonicalVertices(graph);
  return vertices.map((vertex) => ({
    vertex,
    neighbors: getNeighbors(graph, vertex.id),
  }));
}
