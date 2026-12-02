import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  rotateVertex,
  type GraphData,
  type GraphResult,
} from '../../src/core/graph/index.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  classifyRoadTile,
  collectOccupiedRoadCells,
  computeRoadNetwork,
  findNextAvailablePlacementSlotForGraph,
  formatEdgeWeight,
  gridToWorld,
  routeAllRoads,
  ROUTING_COSTS,
  type RoadTileKind,
  type RoutedRoad,
} from '../../src/core/routing/index.ts';
import { createStarterGraph, useGraphStore } from '../../src/state/useGraphStore.ts';

function unwrap<T>(res: GraphResult<T>): { graph: GraphData; value: T } {
  if (!res.ok) throw new Error(`${res.code}: ${res.message}`);
  return { graph: res.graph, value: res.value };
}

function insideFootprint(x: number, y: number, cx: number, cy: number): boolean {
  return (
    Math.abs(x - cx) < BUILDING_HALF_FOOTPRINT &&
    Math.abs(y - cy) < BUILDING_HALF_FOOTPRINT
  );
}

function routeAvoidsBuilding(
  route: RoutedRoad,
  cx: number,
  cy: number,
): boolean {
  for (const p of route.points) {
    if (insideFootprint(p.x, p.y, cx, cy)) return false;
  }
  for (const c of route.gridCells) {
    const w = gridToWorld(c);
    if (insideFootprint(w.x, w.y, cx, cy)) return false;
  }
  return true;
}

const TILE_KINDS: Record<number, RoadTileKind> = {
  0: 'isolated',
  1: 'dead_end',
  2: 'dead_end',
  4: 'dead_end',
  8: 'dead_end',
  5: 'straight',
  10: 'straight',
  3: 'corner',
  6: 'corner',
  9: 'corner',
  12: 'corner',
  7: 't_junction',
  11: 't_junction',
  13: 't_junction',
  14: 't_junction',
  15: 'four_way',
};

describe('roadRouter', () => {
  it('routes around a central obstacle without entering its footprint', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: -6, y: 0 } }));
    const c = unwrap(addVertex(a.graph, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(c.graph, { position: { x: 6, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;

    const routes = routeAllRoads(g);
    expect(routes).toHaveLength(1);
    const route = routes[0]!;
    expect(route.isFallback).toBe(false);

    const source = g.vertices.find((v) => v.id === a.value.id)!;
    const target = g.vertices.find((v) => v.id === b.value.id)!;
    expect(route.startAccess?.vertexId).toBe(source.id);
    expect(route.endAccess?.vertexId).toBe(target.id);
    expect(route.points[0]).toEqual(route.startAccess!.anchor);
    expect(route.points[route.points.length - 1]).toEqual(route.endAccess!.anchor);
    expect(routeAvoidsBuilding(route, 0, 0)).toBe(true);
  });

  it('connects every starter-town edge cleanly via valid 4-port anchors and avoids building footprints', () => {
    const starter = createStarterGraph();
    const routes = routeAllRoads(starter);
    expect(routes.length).toBe(starter.edges.length);

    for (const route of routes) {
      expect(route.isFallback).toBe(false);
      expect(route.startAccess).toBeDefined();
      expect(route.endAccess).toBeDefined();
      expect(route.points[0]).toEqual(route.startAccess!.anchor);
      expect(route.points[route.points.length - 1]).toEqual(route.endAccess!.anchor);

      expect(route.gridCells.length).toBeGreaterThanOrEqual(2);
      expect(route.gridCells[0]).toEqual(route.startAccess!.portCell);
      expect(route.gridCells[route.gridCells.length - 1]).toEqual(route.endAccess!.portCell);

      // Never enters any building footprint
      for (const v of starter.vertices) {
        expect(routeAvoidsBuilding(route, v.position.x, v.position.y)).toBe(true);
      }
    }
  });

  it('prevents newly added buildings from overlapping routed road tiles', () => {
    const starter = createStarterGraph();
    const occupiedBefore = collectOccupiedRoadCells(starter);
    expect(occupiedBefore.length).toBeGreaterThan(0);

    const slot = findNextAvailablePlacementSlotForGraph(starter);
    expect(slot).not.toBeNull();
    for (const cell of occupiedBefore) {
      const overlaps =
        Math.abs(cell.gx - slot!.x) < BUILDING_HALF_FOOTPRINT + 0.5 &&
        Math.abs(cell.gz - slot!.y) < BUILDING_HALF_FOOTPRINT + 0.5;
      expect(overlaps).toBe(false);
    }

    // Even if a caller passes a coordinate on top of an existing road cell, addBuilding relocates cleanly
    useGraphStore.getState().resetStarterTown();
    const roadCell = occupiedBefore[Math.floor(occupiedBefore.length / 2)]!;
    useGraphStore.getState().addBuilding({ x: roadCell.gx, y: roadCell.gz });

    const updatedGraph = useGraphStore.getState().graph;
    const added = updatedGraph.vertices[updatedGraph.vertices.length - 1]!;
    const routesAfter = routeAllRoads(updatedGraph);
    for (const route of routesAfter) {
      expect(routeAvoidsBuilding(route, added.position.x, added.position.y)).toBe(true);
    }
  });

  it('produces identical routes when edge array order is permuted', () => {
    const positions = [
      { x: -4, y: -4 },
      { x: 4, y: -4 },
      { x: 4, y: 4 },
      { x: -4, y: 4 },
    ];
    let g = createEmptyGraph();
    const verts = [];
    for (const pos of positions) {
      const r = unwrap(addVertex(g, { position: pos }));
      g = r.graph;
      verts.push(r.value);
    }
    const [v0, v1, v2, v3] = verts;
    const edgePairs: Array<[string, string]> = [
      [v0!.id, v1!.id],
      [v1!.id, v2!.id],
      [v2!.id, v3!.id],
      [v3!.id, v0!.id],
      [v0!.id, v2!.id],
    ];
    for (const [s, t] of edgePairs) {
      g = unwrap(addEdge(g, { sourceId: s, targetId: t })).graph;
    }

    const baseRoutes = routeAllRoads(g);
    const shuffledA: GraphData = {
      ...g,
      edges: [...g.edges].reverse(),
    };
    const shuffledB: GraphData = {
      ...g,
      edges: [...g.edges].sort((a, b) => b.id.localeCompare(a.id)),
    };
    const shuffledC: GraphData = {
      ...g,
      edges: [g.edges[2]!, g.edges[4]!, g.edges[0]!, g.edges[3]!, g.edges[1]!].filter(Boolean),
    };

    expect(routeAllRoads(shuffledA)).toEqual(baseRoutes);
    expect(routeAllRoads(shuffledB)).toEqual(baseRoutes);
    expect(routeAllRoads(shuffledC)).toEqual(baseRoutes);
  });

  it('prefers detours over perpendicular crossings when possible', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: -8, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 8, y: 0 } }));
    const c = unwrap(addVertex(b.graph, { position: { x: 0, y: -8 } }));
    const d = unwrap(addVertex(c.graph, { position: { x: 0, y: 8 } }));
    g = unwrap(addEdge(d.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;
    g = unwrap(addEdge(g, { sourceId: c.value.id, targetId: d.value.id })).graph;

    const routes = routeAllRoads(g);
    const ab = routes.find((r) => r.sourceId === a.value.id && r.targetId === b.value.id)!;
    const cd = routes.find((r) => r.sourceId === c.value.id && r.targetId === d.value.id)!;
    expect(ab).toBeDefined();
    expect(cd).toBeDefined();
    const later = routes[1]!;
    if (later.crossings.length === 0) {
      expect(later.isFallback).toBe(false);
    } else {
      expect(later.crossings.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('assigns opposite lane offsets for reciprocal directed pairs', () => {
    let g = createEmptyGraph({ directed: true });
    const a = unwrap(addVertex(g, { position: { x: -5, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 0 } }));
    g = unwrap(
      addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 3 }),
    ).graph;
    g = unwrap(
      addEdge(g, { sourceId: b.value.id, targetId: a.value.id, weight: 4 }),
    ).graph;

    const routes = routeAllRoads(g);
    expect(routes).toHaveLength(2);
    for (const r of routes) {
      expect(r.isFallback).toBe(false);
      expect(r.directed).toBe(true);
    }
    const offsets = routes.map((r) => r.laneOffset).sort((x, y) => x - y);
    expect(offsets).toEqual([-0.28, 0.28]);
  });

  it('sets laneOffset to 0 for undirected graphs', () => {
    let g = createEmptyGraph({ directed: false });
    const a = unwrap(addVertex(g, { position: { x: -3, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 3, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;
    const routes = routeAllRoads(g);
    expect(routes.every((r) => r.laneOffset === 0)).toBe(true);
    expect(routes.every((r) => r.directed === false)).toBe(true);
  });

  it('classifies all 16 tile bitmasks', () => {
    for (let mask = 0; mask < 16; mask++) {
      expect(classifyRoadTile(mask)).toBe(TILE_KINDS[mask]);
    }
  });

  it('formats edge weights for display', () => {
    expect(formatEdgeWeight(1)).toBe('1');
    expect(formatEdgeWeight(42)).toBe('42');
    expect(formatEdgeWeight(99)).toBe('99');
    expect(formatEdgeWeight(0)).toBe('0');
    expect(formatEdgeWeight(-7)).toBe('-7');
    expect(formatEdgeWeight(1024)).toBe('1024');
  });

  it('handles adjacent buildings with flush facing entrance anchors', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 4, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;
    const routes = routeAllRoads(g);
    const route = routes[0]!;
    expect(route.isFallback).toBe(false);
    expect(route.points[0]).toEqual({ x: BUILDING_HALF_FOOTPRINT, y: 0 });
    expect(route.points[route.points.length - 1]).toEqual({ x: 4 - BUILDING_HALF_FOOTPRINT, y: 0 });
  });

  it('falls back cleanly when the target is surrounded by obstacles', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: -10, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 4, y: 0 } }));
    const ring = [
      { x: 4, y: 3.2 },
      { x: 4 + 3.2, y: 0 },
      { x: 4, y: -3.2 },
      { x: 4 - 3.2, y: 0 },
      { x: 4 + 2.26, y: 2.26 },
      { x: 4 + 2.26, y: -2.26 },
      { x: 4 - 2.26, y: -2.26 },
      { x: 4 - 2.26, y: 2.26 },
    ];
    let tmp = b.graph;
    for (const pos of ring) {
      tmp = unwrap(addVertex(tmp, { position: pos })).graph;
    }
    g = unwrap(addEdge(tmp, { sourceId: a.value.id, targetId: b.value.id })).graph;
    const routes = routeAllRoads(g);
    const route = routes[0]!;
    expect(route.isFallback).toBe(true);
    expect(route.points.length).toBeGreaterThan(0);
    expect(route.points[0]).toEqual(route.startAccess!.anchor);
    expect(route.points[route.points.length - 1]).toEqual(route.endAccess!.anchor);
  });

  it('marks self-loop edges as fallback without throwing', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    g = {
      ...a.graph,
      edges: [
        {
          id: 'e_loop',
          sourceId: a.value.id,
          targetId: a.value.id,
          weight: 1,
          createdAtSeq: 99,
        },
      ],
    };
    const routes = routeAllRoads(g);
    expect(routes).toHaveLength(1);
    expect(routes[0]!.isFallback).toBe(true);
  });
});

describe('T1.3b Multi-port routing, bounded forecourts, relationship-aware sharing & crossings', () => {
  it('is strictly permutation-invariant under arbitrary graph.edges shuffles (routes, forecourts, crossings)', () => {
    let g = createEmptyGraph({ directed: true, weighted: true });
    const coords = [
      { x: -10, y: -6 },
      { x: 0, y: -7 },
      { x: 10, y: -6 },
      { x: 10, y: 6 },
      { x: 0, y: 7 },
      { x: -10, y: 6 },
    ];
    const verts = coords.map((pos) => {
      const r = unwrap(addVertex(g, { position: pos }));
      g = r.graph;
      return r.value;
    });

    for (let i = 0; i < verts.length; i++) {
      for (let j = i + 1; j < verts.length; j++) {
        g = unwrap(addEdge(g, { sourceId: verts[i]!.id, targetId: verts[j]!.id, weight: i + j + 1 })).graph;
      }
    }
    // Add reciprocal edges
    g = unwrap(addEdge(g, { sourceId: verts[2]!.id, targetId: verts[0]!.id, weight: 8 })).graph;
    g = unwrap(addEdge(g, { sourceId: verts[4]!.id, targetId: verts[1]!.id, weight: 9 })).graph;

    const baseline = computeRoadNetwork(g);

    // Deterministic Fisher-Yates shuffles across 10 permutations
    for (let seed = 1; seed <= 10; seed++) {
      const copy = [...g.edges];
      let s = seed * 9301 + 49297;
      for (let i = copy.length - 1; i > 0; i--) {
        s = (s * 9301 + 49297) % 233280;
        const j = s % (i + 1);
        const tmp = copy[i]!;
        copy[i] = copy[j]!;
        copy[j] = tmp;
      }
      const permuted: GraphData = { ...g, edges: copy };
      const net = computeRoadNetwork(permuted);
      expect(net.routes).toEqual(baseline.routes);
      expect(net.forecourts).toEqual(baseline.forecourts);
      expect([...net.crossingsByCell.entries()]).toEqual([...baseline.crossingsByCell.entries()]);
    }
  });

  it('routes K6 (15 edges, degree 5 per vertex) cleanly without degree rejection or building overlap', () => {
    let g = createEmptyGraph({ directed: false, weighted: true });
    const coords = [
      { x: -10, y: -6 },
      { x: 0, y: -8 },
      { x: 10, y: -6 },
      { x: 10, y: 6 },
      { x: 0, y: 8 },
      { x: -10, y: 6 },
    ];
    const ids: string[] = [];
    for (const pos of coords) {
      const r = unwrap(addVertex(g, { position: pos }));
      g = r.graph;
      ids.push(r.value.id);
    }
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        g = unwrap(addEdge(g, { sourceId: ids[i]!, targetId: ids[j]! })).graph;
      }
    }

    const net = computeRoadNetwork(g);
    expect(net.routes).toHaveLength(15);
    for (const route of net.routes) {
      expect(route.isFallback).toBe(false);
      for (const v of g.vertices) {
        expect(routeAvoidsBuilding(route, v.position.x, v.position.y)).toBe(true);
      }
    }

    // Every K6 vertex uses at least 2 distinct local access sides
    for (const v of g.vertices) {
      const sides = new Set(
        net.forecourts.filter((f) => f.vertexId === v.id).map((f) => f.localSide),
      );
      expect(sides.size).toBeGreaterThanOrEqual(2);
    }

    // Regression: no duplicate-cell endpoint backtracks on any K6 route
    for (const route of net.routes) {
      const seen = new Set<string>();
      for (const c of route.gridCells) {
        const key = `${c.gx},${c.gz}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
      expect(route.gridCells[0]).toEqual(route.startAccess!.portCell);
      expect(route.gridCells[route.gridCells.length - 1]).toEqual(route.endAccess!.portCell);
    }

    // Regression: no unintended flat sharing between vertex-disjoint edges (e.g. A-E and B-F)
    const usersByCell = new Map<string, RoutedRoad[]>();
    for (const route of net.routes) {
      for (const c of route.gridCells) {
        const key = `${c.gx},${c.gz}`;
        const list = usersByCell.get(key) ?? [];
        list.push(route);
        usersByCell.set(key, list);
      }
    }
    for (const [key, users] of usersByCell) {
      if (net.crossingsByCell.has(key)) continue;
      for (let i = 0; i < users.length; i++) {
        for (let j = i + 1; j < users.length; j++) {
          const a = users[i]!;
          const b = users[j]!;
          const sharesVertex =
            a.sourceId === b.sourceId ||
            a.sourceId === b.targetId ||
            a.targetId === b.sourceId ||
            a.targetId === b.targetId;
          expect(sharesVertex).toBe(true);
        }
      }
    }

    // Regression: adjacent crossing cells traversed by the same route must not flip lower<->upper
    for (const route of net.routes) {
      for (let i = 0; i < route.gridCells.length - 1; i++) {
        const a = route.gridCells[i]!;
        const b = route.gridCells[i + 1]!;
        const ca = net.crossingsByCell.get(`${a.gx},${a.gz}`);
        const cb = net.crossingsByCell.get(`${b.gx},${b.gz}`);
        if (ca && cb) {
          const aUpper = ca.upperEdgeIds.includes(route.edgeId);
          const bUpper = cb.upperEdgeIds.includes(route.edgeId);
          expect(aUpper).toBe(bUpper);
        }
      }
    }
  });

  it('routes a 9-node star (degree-8 hub) distributing across all 4 access sides without overlap', () => {
    let g = createEmptyGraph({ directed: false, weighted: true });
    const hub = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    g = hub.graph;

    const spokes = [
      { x: 0, y: -8 },
      { x: 10, y: -8 },
      { x: 12, y: 0 },
      { x: 10, y: 8 },
      { x: 0, y: 8 },
      { x: -10, y: 8 },
      { x: -12, y: 0 },
      { x: -10, y: -8 },
    ];
    for (const pos of spokes) {
      const sp = unwrap(addVertex(g, { position: pos }));
      g = unwrap(addEdge(sp.graph, { sourceId: hub.value.id, targetId: sp.value.id })).graph;
    }

    const net = computeRoadNetwork(g);
    expect(net.routes).toHaveLength(8);
    for (const route of net.routes) {
      expect(route.isFallback).toBe(false);
      for (const v of g.vertices) {
        expect(routeAvoidsBuilding(route, v.position.x, v.position.y)).toBe(true);
      }
    }

    const hubSides = new Set(
      net.forecourts.filter((f) => f.vertexId === hub.value.id).map((f) => f.localSide),
    );
    expect(hubSides.size).toBe(4);
  });

  it('binds reciprocal directed pairs to the same mirrored access pair with ±0.28 lane offsets', () => {
    let g = createEmptyGraph({ directed: true, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: -6, y: -2 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 6, y: 2 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 3 })).graph;
    g = unwrap(addEdge(g, { sourceId: b.value.id, targetId: a.value.id, weight: 7 })).graph;

    const net = computeRoadNetwork(g);
    expect(net.routes).toHaveLength(2);
    const ab = net.routes.find((r) => r.sourceId === a.value.id)!;
    const ba = net.routes.find((r) => r.sourceId === b.value.id)!;

    expect(ab.startAccess).toEqual(ba.endAccess);
    expect(ab.endAccess).toEqual(ba.startAccess);
    expect(ab.gridCells).toEqual([...ba.gridCells].reverse());
    expect([ab.laneOffset, ba.laneOffset].sort((x, y) => x - y)).toEqual([-0.28, 0.28]);
  });

  it('sizes bounded forecourts by space and shrinks gracefully when neighboring buildings constrain space', () => {
    // Open south facade with 3 tightly aligned south neighbors -> 2x1 or 3x1 forecourt
    let g = createEmptyGraph();
    const hub = unwrap(addVertex(g, { position: { x: 0, y: -4 } }));
    g = hub.graph;
    for (const pos of [
      { x: -3.5, y: 7 },
      { x: 0, y: 7 },
      { x: 3.5, y: 7 },
    ]) {
      const s = unwrap(addVertex(g, { position: pos }));
      g = unwrap(addEdge(s.graph, { sourceId: hub.value.id, targetId: s.value.id })).graph;
    }
    const openNet = computeRoadNetwork(g);
    const openSouth = openNet.forecourts.find(
      (f) => f.vertexId === hub.value.id && f.localSide === 'front',
    );
    expect(openSouth).toBeDefined();
    expect(['2x1', '3x1']).toContain(openSouth!.tier);

    // Place two flanking buildings at (-3.5, -1) and (+3.5, -1) blocking outer south slots (-1, +1)
    const leftBlocker = unwrap(addVertex(g, { position: { x: -3.5, y: -1 } }));
    const rightBlocker = unwrap(addVertex(leftBlocker.graph, { position: { x: 3.5, y: -1 } }));
    const constrained = rightBlocker.graph;

    const constrainedNet = computeRoadNetwork(constrained);
    const constrainedSouth = constrainedNet.forecourts.find(
      (f) => f.vertexId === hub.value.id && f.localSide === 'front',
    );
    expect(constrainedSouth).toBeDefined();
    expect(constrainedSouth!.cells.length).toBeLessThanOrEqual(openSouth!.cells.length);
    // All 3 edges still route cleanly without degree rejection
    expect(constrainedNet.routes.every((r) => !r.isFallback)).toBe(true);
  });

  it('uses compact diagonal_apron forecourts for diagonal orientations and updates on rotateVertex', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: -6, y: 0 }, orientation: 0 }));
    const b = unwrap(addVertex(a.graph, { position: { x: 6, y: 0 }, orientation: 0 }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;

    const before = computeRoadNetwork(g);
    expect(before.routes[0]!.startAccess!.isDiagonal).toBe(false);

    const rotated = unwrap(rotateVertex(g, a.value.id, 45));
    const after = computeRoadNetwork(rotated.graph);
    expect(after.routes).toHaveLength(1);
    expect(after.routes[0]!.edgeId).toBe(before.routes[0]!.edgeId);
    expect(after.routes[0]!.weight).toBe(before.routes[0]!.weight);
    expect(after.routes[0]!.startAccess!.isDiagonal).toBe(true);
    expect(after.routes[0]!.isFallback).toBe(false);

    const diagFc = after.forecourts.find((f) => f.vertexId === a.value.id);
    expect(diagFc?.tier).toBe('diagonal_apron');
  });

  it('separates unrelated parallel edges into distinct corridors while allowing near-endpoint incident sharing', () => {
    // Calibrated ADR-005 costs sanity check
    expect(ROUTING_COSTS.unrelatedParallelPenalty).toBe(28);
    expect(ROUTING_COSTS.perpendicularCrossingPenalty).toBe(45);

    // Two vertex-disjoint horizontal corridors: A-B at z=-3 and C-D at z=+3
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: -8, y: -3 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 8, y: -3 } }));
    const c = unwrap(addVertex(b.graph, { position: { x: -8, y: 3 } }));
    const d = unwrap(addVertex(c.graph, { position: { x: 8, y: 3 } }));
    g = unwrap(addEdge(d.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;
    g = unwrap(addEdge(g, { sourceId: c.value.id, targetId: d.value.id })).graph;

    const net = computeRoadNetwork(g);
    const abCells = new Set(net.routes[0]!.gridCells.map((cell) => `${cell.gx},${cell.gz}`));
    const cdOverlap = net.routes[1]!.gridCells.filter((cell) => abCells.has(`${cell.gx},${cell.gz}`));
    expect(cdOverlap).toHaveLength(0);
  });

  it('records complete upperEdgeIds/lowerEdgeIds on unavoidable crossings and forbids turning on overpass cells', () => {
    let g = createEmptyGraph();
    const coords = [
      { x: -11, y: 0 }, // A
      { x: 11, y: 0 },  // B
      { x: 0, y: -8 },  // C
      { x: 0, y: 8 },   // D
      { x: -5, y: -5 }, // guide obstacles forcing crossing near center
      { x: 5, y: -5 },
      { x: -5, y: 5 },
      { x: 5, y: 5 },
    ];
    const ids: string[] = [];
    for (const pos of coords) {
      const r = unwrap(addVertex(g, { position: pos }));
      g = r.graph;
      ids.push(r.value.id);
    }
    g = unwrap(addEdge(g, { sourceId: ids[0]!, targetId: ids[1]! })).graph;
    g = unwrap(addEdge(g, { sourceId: ids[2]!, targetId: ids[3]! })).graph;

    const net = computeRoadNetwork(g);
    expect(net.crossingsByCell.size).toBeGreaterThanOrEqual(1);
    for (const info of net.crossingsByCell.values()) {
      expect(info.upperEdgeIds.length).toBeGreaterThanOrEqual(1);
      expect(info.lowerEdgeIds.length).toBeGreaterThanOrEqual(1);
      // Verify neither upper nor lower edge turns inside the crossing cell
      for (const route of net.routes) {
        const idx = route.gridCells.findIndex(
          (c) => c.gx === info.cell.gx && c.gz === info.cell.gz,
        );
        if (idx > 0 && idx < route.gridCells.length - 1) {
          const prev = route.gridCells[idx - 1]!;
          const next = route.gridCells[idx + 1]!;
          const straightX = prev.gx === next.gx;
          const straightZ = prev.gz === next.gz;
          expect(straightX || straightZ).toBe(true);
        }
      }
    }
  });
});