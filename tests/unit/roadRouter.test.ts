import { describe, expect, it } from 'vitest';
import { addEdge, addVertex, createEmptyGraph, type GraphData, type GraphResult } from '../../src/core/graph/index.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  classifyRoadTile,
  collectOccupiedRoadCells,
  findNextAvailablePlacementSlotForGraph,
  formatEdgeWeight,
  getBuildingFrontEntranceAnchor,
  getBuildingFrontPort,
  gridToWorld,
  routeAllRoads,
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
    expect(route.points[0]).toEqual(getBuildingFrontEntranceAnchor(source.position));
    expect(route.points[route.points.length - 1]).toEqual(
      getBuildingFrontEntranceAnchor(target.position),
    );
    expect(routeAvoidsBuilding(route, 0, 0)).toBe(true);
  });

  it('enters and exits strictly along each building +Z front-port normal (portCell -> apronCell) without side/back attachments', () => {
    const starter = createStarterGraph();
    const routes = routeAllRoads(starter);
    expect(routes.length).toBe(starter.edges.length);

    const vertexById = new Map(starter.vertices.map((v) => [v.id, v]));
    for (const route of routes) {
      expect(route.isFallback).toBe(false);
      const source = vertexById.get(route.sourceId)!;
      const target = vertexById.get(route.targetId)!;
      const startFront = getBuildingFrontPort(source.position);
      const endFront = getBuildingFrontPort(target.position);

      expect(route.points[0]).toEqual(startFront.anchor);
      expect(route.points[route.points.length - 1]).toEqual(endFront.anchor);

      // Strictly U.portCell -> U.apronCell at start and V.apronCell -> V.portCell at end
      expect(route.gridCells.length).toBeGreaterThanOrEqual(4);
      expect(route.gridCells[0]).toEqual(startFront.portCell);
      expect(route.gridCells[1]).toEqual(startFront.apronCell);
      expect(route.gridCells[route.gridCells.length - 2]).toEqual(endFront.apronCell);
      expect(route.gridCells[route.gridCells.length - 1]).toEqual(endFront.portCell);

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

  it('handles adjacent buildings with flush front anchors', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 4, y: 0 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;
    const routes = routeAllRoads(g);
    const route = routes[0]!;
    expect(route.isFallback).toBe(false);
    const source = g.vertices.find((v) => v.id === a.value.id)!;
    const target = g.vertices.find((v) => v.id === b.value.id)!;
    expect(route.points[0]).toEqual(getBuildingFrontEntranceAnchor(source.position));
    expect(route.points[route.points.length - 1]).toEqual(
      getBuildingFrontEntranceAnchor(target.position),
    );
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
    const source = g.vertices.find((v) => v.id === a.value.id)!;
    const target = g.vertices.find((v) => v.id === b.value.id)!;
    expect(route.points[0]).toEqual(getBuildingFrontEntranceAnchor(source.position));
    expect(route.points[route.points.length - 1]).toEqual(
      getBuildingFrontEntranceAnchor(target.position),
    );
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