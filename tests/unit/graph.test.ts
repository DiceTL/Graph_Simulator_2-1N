import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  DISCRETE_ORIENTATIONS,
  getCanonicalEdges,
  getCanonicalVertices,
  getEffectiveWeight,
  getNeighbors,
  getVertexIndexMap,
  moveVertex,
  removeEdge,
  removeVertex,
  renameVertex,
  rotateVertex,
  seqToDefaultLabel,
  updateEdgeWeight,
  validateGraphInvariants,
  type BuildingOrientation,
  type GraphData,
  type GraphResult,
} from '../../src/core/graph/index.ts';

function unwrap<T>(res: GraphResult<T>): { graph: GraphData; value: T } {
  if (!res.ok) {
    throw new Error(`Expected ok result, got ${res.code}: ${res.message}`);
  }
  return { graph: res.graph, value: res.value };
}

describe('seqToDefaultLabel', () => {
  it('maps 1..28 to A..Z, AA, AB', () => {
    expect(seqToDefaultLabel(1)).toBe('A');
    expect(seqToDefaultLabel(26)).toBe('Z');
    expect(seqToDefaultLabel(27)).toBe('AA');
    expect(seqToDefaultLabel(28)).toBe('AB');
  });

  it('throws on non-positive or non-integer sequence', () => {
    expect(() => seqToDefaultLabel(0)).toThrow();
    expect(() => seqToDefaultLabel(-1)).toThrow();
    expect(() => seqToDefaultLabel(1.5)).toThrow();
  });
});

describe('Vertex CRUD, stable IDs, and non-recycled labels', () => {
  it('assigns monotonic IDs and non-recycled labels (A, B, C -> delete B -> next D)', () => {
    const g = createEmptyGraph();
    const r1 = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const r2 = unwrap(addVertex(r1.graph, { position: { x: 5, y: 0 } }));
    const r3 = unwrap(addVertex(r2.graph, { position: { x: 10, y: 0 } }));

    expect([r1.value.label, r2.value.label, r3.value.label]).toEqual(['A', 'B', 'C']);
    expect([r1.value.id, r2.value.id, r3.value.id]).toEqual(['v_1', 'v_2', 'v_3']);

    const afterDelete = unwrap(removeVertex(r3.graph, r2.value.id));
    expect(afterDelete.graph.vertices.map((v) => v.label)).toEqual(['A', 'C']);

    const r4 = unwrap(addVertex(afterDelete.graph, { position: { x: 15, y: 0 } }));
    expect(r4.value.label).toBe('D');
    expect(r4.value.id).toBe('v_4');
    expect(r4.value.createdAtSeq).toBe(4);
    expect(r4.graph.counters.nextVertexSeq).toBe(5);
  });

  it('skips default label if a prior manual rename already claimed it', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    g = unwrap(renameVertex(a.graph, a.value.id, 'B')).graph;

    const next = unwrap(addVertex(g, { position: { x: 5, y: 0 } }));
    expect(next.value.label).toBe('C');
    expect(next.value.id).toBe('v_3');
  });

  it('preserves ID, label, and edges when moving a vertex', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 4, y: 4 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;

    const moved = unwrap(moveVertex(g, a.value.id, { x: 12, y: -3 }));
    expect(moved.value.id).toBe(a.value.id);
    expect(moved.value.label).toBe('A');
    expect(moved.value.position).toEqual({ x: 12, y: -3 });
    expect(moved.graph.edges).toHaveLength(1);
    // Input graph remains immutable
    expect(g.vertices[0]?.position).toEqual({ x: 0, y: 0 });
  });

  it('validates vertex rename rules (trimmed, 1..16, case-insensitive unique)', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));
    g = b.graph;

    expect(renameVertex(g, a.value.id, '   ')).toMatchObject({ ok: false, code: 'INVALID_LABEL' });
    expect(renameVertex(g, a.value.id, '12345678901234567')).toMatchObject({
      ok: false,
      code: 'INVALID_LABEL',
    });
    expect(renameVertex(g, a.value.id, 'b')).toMatchObject({ ok: false, code: 'DUPLICATE_LABEL' });

    // Same-vertex case change and trimming succeed
    const renamed = unwrap(renameVertex(g, a.value.id, '  alpha  '));
    expect(renamed.value.label).toBe('alpha');
    const caseChange = unwrap(renameVertex(renamed.graph, a.value.id, 'ALPHA'));
    expect(caseChange.value.label).toBe('ALPHA');
  });

  it('rejects non-finite positions and missing vertices', () => {
    const g = createEmptyGraph();
    expect(addVertex(g, { position: { x: Number.NaN, y: 0 } })).toMatchObject({
      ok: false,
      code: 'INVALID_POSITION',
    });
    expect(removeVertex(g, 'v_999')).toMatchObject({ ok: false, code: 'VERTEX_NOT_FOUND' });
    expect(moveVertex(g, 'v_999', { x: 1, y: 1 })).toMatchObject({
      ok: false,
      code: 'VERTEX_NOT_FOUND',
    });
  });

  it('atomically deletes all incident edges when removing a vertex', () => {
    let g = createEmptyGraph({ directed: true });
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));
    const c = unwrap(addVertex(b.graph, { position: { x: 10, y: 0 } }));
    g = unwrap(addEdge(c.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;
    g = unwrap(addEdge(g, { sourceId: b.value.id, targetId: a.value.id })).graph;
    g = unwrap(addEdge(g, { sourceId: b.value.id, targetId: c.value.id })).graph;
    g = unwrap(addEdge(g, { sourceId: a.value.id, targetId: c.value.id })).graph;

    const after = unwrap(removeVertex(g, b.value.id));
    expect(after.graph.vertices.map((v) => v.id)).toEqual([a.value.id, c.value.id]);
    expect(after.graph.edges).toHaveLength(1);
    expect(after.graph.edges[0]?.sourceId).toBe(a.value.id);
    expect(after.graph.edges[0]?.targetId).toBe(c.value.id);
  });
});

describe('Simple-graph edge invariants & weights', () => {
  it('rejects self-loops in both undirected and directed modes', () => {
    for (const directed of [false, true]) {
      const g = createEmptyGraph({ directed });
      const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
      expect(addEdge(a.graph, { sourceId: a.value.id, targetId: a.value.id })).toMatchObject({
        ok: false,
        code: 'SELF_LOOP',
      });
    }
  });

  it('rejects parallel edges in undirected mode regardless of direction', () => {
    let g = createEmptyGraph({ directed: false });
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;

    expect(addEdge(g, { sourceId: a.value.id, targetId: b.value.id })).toMatchObject({
      ok: false,
      code: 'PARALLEL_EDGE',
    });
    expect(addEdge(g, { sourceId: b.value.id, targetId: a.value.id })).toMatchObject({
      ok: false,
      code: 'PARALLEL_EDGE',
    });
  });

  it('allows reciprocal edges in directed mode but rejects same-direction parallels', () => {
    const g = createEmptyGraph({ directed: true, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));

    const e1 = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 5 }));
    const e2 = unwrap(addEdge(e1.graph, { sourceId: b.value.id, targetId: a.value.id, weight: 9 }));

    expect(e2.graph.edges).toHaveLength(2);
    expect(e1.value.id).not.toBe(e2.value.id);
    expect(addEdge(e2.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 3 })).toMatchObject({
      ok: false,
      code: 'PARALLEL_EDGE',
    });
  });

  it('enforces integer weights 1..99 and effectiveWeight in unweighted mode', () => {
    let g = createEmptyGraph({ weighted: false });
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));
    g = b.graph;

    for (const bad of [0, -1, 100, 1.5, Number.NaN]) {
      expect(addEdge(g, { sourceId: a.value.id, targetId: b.value.id, weight: bad })).toMatchObject({
        ok: false,
        code: 'INVALID_WEIGHT',
      });
    }

    const e = unwrap(addEdge(g, { sourceId: a.value.id, targetId: b.value.id, weight: 99 }));
    expect(e.value.weight).toBe(99);
    // Unweighted mode treats effective weight as 1
    expect(getEffectiveWeight(e.graph, e.value)).toBe(1);

    const weightedGraph: GraphData = { ...e.graph, settings: { ...e.graph.settings, weighted: true } };
    expect(getEffectiveWeight(weightedGraph, e.value)).toBe(99);

    const updated = unwrap(updateEdgeWeight(weightedGraph, e.value.id, 1));
    expect(updated.value.weight).toBe(1);
    expect(unwrap(removeEdge(updated.graph, e.value.id)).graph.edges).toHaveLength(0);
  });
});

describe('Deterministic ordering & invariant validator', () => {
  it('orders canonical vertices and neighbors deterministically', () => {
    let g = createEmptyGraph({ directed: false, neighborOrder: 'creation' });
    const v1 = unwrap(addVertex(g, { position: { x: 0, y: 0 }, label: 'Zed' }));
    const v2 = unwrap(addVertex(v1.graph, { position: { x: 5, y: 0 }, label: 'Alpha' }));
    const v3 = unwrap(addVertex(v2.graph, { position: { x: 10, y: 0 }, label: 'Mid' }));
    // Add edges in reverse creation order
    g = unwrap(addEdge(v3.graph, { sourceId: v1.value.id, targetId: v3.value.id })).graph;
    g = unwrap(addEdge(g, { sourceId: v1.value.id, targetId: v2.value.id })).graph;

    expect(getCanonicalVertices(g).map((v) => v.id)).toEqual([v1.value.id, v2.value.id, v3.value.id]);
    expect(getNeighbors(g, v1.value.id).map((n) => n.vertex.id)).toEqual([v2.value.id, v3.value.id]);
    expect(getCanonicalEdges(g).map((e) => e.createdAtSeq)).toEqual([1, 2]);

    const byLabel: GraphData = { ...g, settings: { ...g.settings, neighborOrder: 'label' } };
    expect(getCanonicalVertices(byLabel).map((v) => v.label)).toEqual(['Alpha', 'Mid', 'Zed']);
    expect(getVertexIndexMap(byLabel).get(v2.value.id)).toBe(0);
    expect(getNeighbors(byLabel, v1.value.id).map((n) => n.vertex.label)).toEqual(['Alpha', 'Mid']);
  });

  it('validates invariants on valid and malformed graphs', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;

    expect(validateGraphInvariants(g)).toEqual({ ok: true });

    const malformed: GraphData = {
      ...g,
      edges: [
        ...g.edges,
        { id: 'e_bad', sourceId: a.value.id, targetId: a.value.id, weight: 0, createdAtSeq: 99 },
      ],
    };
    const check = validateGraphInvariants(malformed);
    expect(check.ok).toBe(false);
  });
});

describe('Discrete vertex orientations and rotateVertex (T1.3b)', () => {
  it('defaults new vertices to orientation 0 and supports valid discrete orientations', () => {
    const g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    expect(a.value.orientation).toBe(0);

    const b = unwrap(addVertex(a.graph, { position: { x: 6, y: 0 }, orientation: 135 }));
    expect(b.value.orientation).toBe(135);

    expect(
      addVertex(b.graph, { position: { x: 10, y: 0 }, orientation: 22.5 as BuildingOrientation }),
    ).toMatchObject({ ok: false, code: 'INVALID_ORIENTATION' });
  });

  it('rotates across all 8 ADR-011 orientations without altering ID, label, position, style, edges, or weights', () => {
    let g = createEmptyGraph({ directed: true, weighted: true });
    const a = unwrap(
      addVertex(g, { position: { x: -4, y: 2 }, buildingStyleId: 'timber_house', label: 'Hub' }),
    );
    const b = unwrap(addVertex(a.graph, { position: { x: 6, y: 2 }, buildingStyleId: 'bakery_shop' }));
    const e1 = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 17 }));
    const e2 = unwrap(addEdge(e1.graph, { sourceId: b.value.id, targetId: a.value.id, weight: 23 }));
    g = e2.graph;

    for (const deg of DISCRETE_ORIENTATIONS) {
      const rotated = unwrap(rotateVertex(g, a.value.id, deg));
      expect(rotated.value.orientation).toBe(deg);
      expect(rotated.value.id).toBe(a.value.id);
      expect(rotated.value.label).toBe('Hub');
      expect(rotated.value.createdAtSeq).toBe(a.value.createdAtSeq);
      expect(rotated.value.position).toEqual({ x: -4, y: 2 });
      expect(rotated.value.buildingStyleId).toBe('timber_house');
      expect(rotated.graph.edges).toEqual(g.edges);
      expect(rotated.graph.counters).toEqual(g.counters);
      expect(validateGraphInvariants(rotated.graph)).toEqual({ ok: true });
      g = rotated.graph;
    }

    expect(rotateVertex(g, a.value.id, 22.5 as BuildingOrientation)).toMatchObject({
      ok: false,
      code: 'INVALID_ORIENTATION',
    });
    expect(rotateVertex(g, a.value.id, 360 as BuildingOrientation)).toMatchObject({
      ok: false,
      code: 'INVALID_ORIENTATION',
    });
    expect(rotateVertex(g, 'v_missing', 90)).toMatchObject({
      ok: false,
      code: 'VERTEX_NOT_FOUND',
    });
  });

  it('rejects invalid vertex orientation in validateGraphInvariants', () => {
    const g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const bad: GraphData = {
      ...a.graph,
      vertices: [{ ...a.value, orientation: 30 as BuildingOrientation }],
    };
    const check = validateGraphInvariants(bad);
    expect(check.ok).toBe(false);
  });
});
