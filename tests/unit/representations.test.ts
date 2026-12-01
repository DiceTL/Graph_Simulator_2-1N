import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  deriveAdjacencyList,
  deriveAdjacencyMatrix,
  type GraphData,
  type GraphResult,
} from '../../src/core/graph/index.ts';

function unwrap<T>(res: GraphResult<T>): { graph: GraphData; value: T } {
  if (!res.ok) throw new Error(`${res.code}: ${res.message}`);
  return { graph: res.graph, value: res.value };
}

describe('deriveAdjacencyMatrix & deriveAdjacencyList', () => {
  it('derives symmetric 0/1 matrix and bidirectional list for undirected unweighted graph', () => {
    let g = createEmptyGraph({ directed: false, weighted: false });
    const a = unwrap(addVertex(g, { position: { x: -4, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 4, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 7 })).graph;

    const { vertices, matrix } = deriveAdjacencyMatrix(g);
    expect(vertices.map((v) => v.label)).toEqual(['A', 'B']);
    expect(matrix).toEqual([
      [0, 1],
      [1, 0],
    ]);

    const list = deriveAdjacencyList(g);
    expect(list[0]?.neighbors.map((n) => n.vertex.label)).toEqual(['B']);
    expect(list[1]?.neighbors.map((n) => n.vertex.label)).toEqual(['A']);
  });

  it('derives asymmetric weighted matrix and outgoing-only list for directed weighted graph', () => {
    let g = createEmptyGraph({ directed: true, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 12 })).graph;

    const { matrix } = deriveAdjacencyMatrix(g);
    expect(matrix).toEqual([
      [0, 12],
      [0, 0],
    ]);

    const list = deriveAdjacencyList(g);
    expect(list[0]?.neighbors.map((n) => ({ label: n.vertex.label, w: n.effectiveWeight }))).toEqual([
      { label: 'B', w: 12 },
    ]);
    expect(list[1]?.neighbors).toEqual([]);
  });
});
