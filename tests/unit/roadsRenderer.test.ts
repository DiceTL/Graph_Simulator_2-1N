import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  type GraphData,
  type GraphResult,
} from '../../src/core/graph/index.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  routeAllRoads,
  type RoutedRoad,
} from '../../src/core/routing/index.ts';
import {
  computeWeightSignPlacements,
  createRoadNetworkGroup,
  disposeRoadGroup,
  Y_ARROW,
  Y_ASPHALT_HEIGHT,
  Y_CROSSING_OVERLAY,
  Y_CURB_HEIGHT,
  Y_MARKING,
  Y_OVERPASS_DECK,
} from '../../src/renderer/roads.ts';
import { createStarterGraph } from '../../src/state/useGraphStore.ts';

function unwrap<T>(res: GraphResult<T>): { graph: GraphData; value: T } {
  if (!res.ok) throw new Error(`${res.code}: ${res.message}`);
  return { graph: res.graph, value: res.value };
}

function collectByPrefix(root: THREE.Object3D, prefix: string): THREE.Object3D[] {
  const found: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.name.startsWith(prefix)) found.push(obj);
  });
  return found;
}

describe('roads renderer (T1.3 visuals, signposts, arrows & GPU disposal)', () => {
  it('enforces strict anti-Z-fighting Y-layer ordering', () => {
    expect(0).toBeLessThan(Y_ASPHALT_HEIGHT);
    expect(Y_ASPHALT_HEIGHT).toBeLessThan(Y_MARKING);
    expect(Y_MARKING).toBeLessThan(Y_ARROW);
    expect(Y_ARROW).toBeLessThan(Y_CROSSING_OVERLAY);
    expect(Y_CROSSING_OVERLAY).toBeLessThan(Y_CURB_HEIGHT);
    expect(Y_CURB_HEIGHT).toBeLessThan(Y_OVERPASS_DECK);
  });

  it('mounts 3D weight signposts when weighted=true and hides them when weighted=false', () => {
    const starter = createStarterGraph();
    expect(starter.settings.weighted).toBe(true);
    const routes = routeAllRoads(starter);

    const weightedGroup = createRoadNetworkGroup(routes, {
      directed: false,
      weighted: true,
      vertices: starter.vertices,
    });
    const signposts = collectByPrefix(weightedGroup, 'edge_weight_signpost_');
    const sprites = collectByPrefix(weightedGroup, 'edge_weight_sprite_');
    const arrowsWhenUndirected = collectByPrefix(weightedGroup, 'edge_direction_arrow_');

    expect(signposts).toHaveLength(routes.length);
    expect(sprites).toHaveLength(routes.length);
    expect(sprites.every((s) => s instanceof THREE.Sprite)).toBe(true);
    expect(arrowsWhenUndirected).toHaveLength(0);

    const unweightedGroup = createRoadNetworkGroup(routes, {
      directed: false,
      weighted: false,
      vertices: starter.vertices,
    });
    expect(collectByPrefix(unweightedGroup, 'edge_weight_signpost_')).toHaveLength(0);
    expect(collectByPrefix(unweightedGroup, 'edge_weight_sprite_')).toHaveLength(0);

    disposeRoadGroup(weightedGroup);
    disposeRoadGroup(unweightedGroup);
  });

  it('creates directional chevron cues only when directed=true and disposes all GPU resources on rebuild', () => {
    let g = createEmptyGraph({ directed: true, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: -6, y: -4 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 6, y: -4 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id, weight: 9 })).graph;

    const routes = routeAllRoads(g);
    const group = createRoadNetworkGroup(routes, {
      directed: true,
      weighted: true,
      vertices: g.vertices,
    });

    const arrows = collectByPrefix(group, 'edge_direction_arrow_');
    const sprites = collectByPrefix(group, 'edge_weight_sprite_');
    expect(arrows.length).toBeGreaterThanOrEqual(1);
    expect(sprites).toHaveLength(1);

    const uniqueGeoms = new Set<THREE.BufferGeometry>();
    const uniqueMats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        uniqueGeoms.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) uniqueMats.add(m);
      } else if (obj instanceof THREE.Sprite) {
        uniqueGeoms.add(obj.geometry);
        uniqueMats.add(obj.material);
      }
    });

    const geometrySpies = [...uniqueGeoms].map((geom) => vi.spyOn(geom, 'dispose'));
    const materialSpies = [...uniqueMats].map((mat) => vi.spyOn(mat, 'dispose'));

    expect(geometrySpies.length).toBeGreaterThan(0);
    expect(materialSpies.length).toBeGreaterThan(0);

    disposeRoadGroup(group);

    for (const spy of geometrySpies) {
      expect(spy).toHaveBeenCalled();
    }
    for (const spy of materialSpies) {
      expect(spy).toHaveBeenCalled();
    }
  });

  it('prefers exclusive tiles over shared corridors and uses U–V: W only when fully shared', () => {
    let g = createEmptyGraph({ directed: true, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: -8, y: -4 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 8, y: -4 } }));
    const c = unwrap(addVertex(b.graph, { position: { x: 0, y: 4 } }));
    g = c.graph;

    // e1 (A->B) and e2 (A->C) share tiles (0,0)..(3,0), then diverge onto exclusive runs.
    // e3 (B->A) shares 100% of its tiles with e1 (zero exclusive tiles -> must use "B–A: 8").
    const makeRoute = (
      edgeId: string,
      sourceId: string,
      targetId: string,
      weight: number,
      gridCells: Array<{ gx: number; gz: number }>,
      laneOffset = 0,
    ): RoutedRoad => ({
      edgeId,
      sourceId,
      targetId,
      weight,
      directed: true,
      points: gridCells.map((cell) => ({ x: cell.gx, y: cell.gz })),
      gridCells,
      crossings: [],
      laneOffset,
      isFallback: false,
    });

    const sharedPrefix = [
      { gx: 0, gz: 0 },
      { gx: 1, gz: 0 },
      { gx: 2, gz: 0 },
      { gx: 3, gz: 0 },
    ];
    const e1 = makeRoute(
      'e_ab',
      a.value.id,
      b.value.id,
      4,
      [...sharedPrefix, { gx: 4, gz: 0 }, { gx: 5, gz: 0 }, { gx: 6, gz: 0 }, { gx: 7, gz: 0 }],
      0.28,
    );
    const e2 = makeRoute(
      'e_ac',
      a.value.id,
      c.value.id,
      7,
      [...sharedPrefix, { gx: 3, gz: 1 }, { gx: 3, gz: 2 }, { gx: 3, gz: 3 }, { gx: 3, gz: 4 }],
      0,
    );
    const e3 = makeRoute(
      'e_ba',
      b.value.id,
      a.value.id,
      8,
      [...sharedPrefix].reverse(),
      -0.28,
    );

    const placements = computeWeightSignPlacements([e1, e2, e3], g.vertices);
    const p1 = placements.find((p) => p.edgeId === 'e_ab')!;
    const p2 = placements.find((p) => p.edgeId === 'e_ac')!;
    const p3 = placements.find((p) => p.edgeId === 'e_ba')!;

    // e1 picks exclusive non-adjacent tile (5,0) away from junction (3,0) and port (7,0)
    expect(p1.isSharedFallback).toBe(false);
    expect(p1.label).toBe('4');
    expect(p1.anchorCell).toEqual({ gx: 5, gz: 0 });

    // e2 picks exclusive non-adjacent tile (3,2) away from junction (3,0) and port (3,4)
    expect(p2.isSharedFallback).toBe(false);
    expect(p2.label).toBe('7');
    expect(p2.anchorCell).toEqual({ gx: 3, gz: 2 });

    // e3 has zero exclusive tiles -> falls back to "B–A: 8"
    expect(p3.isSharedFallback).toBe(true);
    expect(p3.label).toBe('B\u2013A: 8');
  });

  it('flips signposts onto the open grass curb away from adjacent building footprints and roof buffers', () => {
    // Building A sits at (0, 0) -> footprint [-1.5..1.5, -1.5..1.5], 1-tile buffer [-2.5..2.5, -2.5..2.5].
    // Horizontal road runs just north of the building along z = -3 from x = -4..4.
    // The south (+Z) curb at z = -3 + 0.72 = -2.28 intrudes into the building's north roof/label buffer (-2.5),
    // so the signpost must flip to the open north grass curb at z = -3 - 0.72 = -3.72.
    let g = createEmptyGraph({ directed: false, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: 0, y: 0 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 10, y: 0 } }));
    g = b.graph;

    const cells = Array.from({ length: 9 }, (_, i) => ({ gx: i - 4, gz: -3 }));
    const route: RoutedRoad = {
      edgeId: 'e_north',
      sourceId: a.value.id,
      targetId: b.value.id,
      weight: 5,
      directed: false,
      points: cells.map((c) => ({ x: c.gx, y: c.gz })),
      gridCells: cells,
      crossings: [],
      laneOffset: 0,
      isFallback: false,
    };

    const [placement] = computeWeightSignPlacements([route], g.vertices);
    expect(placement).toBeDefined();
    // Must stay outside building footprint + 1-tile roof buffer (BUILDING_HALF_FOOTPRINT + 1.0 = 2.5)
    expect(Math.abs(placement!.z - a.value.position.y)).toBeGreaterThan(BUILDING_HALF_FOOTPRINT + 1.0);
    expect(placement!.z).toBeLessThan(-3);
  });

  it('renders high-contrast chevron layers above markings when directed=true and omits them when directed=false', () => {
    const starter = createStarterGraph();
    const undirectedRoutes = routeAllRoads(starter);
    const undirectedGroup = createRoadNetworkGroup(undirectedRoutes, {
      directed: false,
      weighted: true,
      vertices: starter.vertices,
    });
    expect(collectByPrefix(undirectedGroup, 'edge_direction_arrow_')).toHaveLength(0);
    disposeRoadGroup(undirectedGroup);

    const directedGraph: GraphData = {
      ...starter,
      settings: { ...starter.settings, directed: true },
    };
    const directedRoutes = routeAllRoads(directedGraph);
    const directedGroup = createRoadNetworkGroup(directedRoutes, {
      directed: true,
      weighted: true,
      vertices: directedGraph.vertices,
    });
    const arrows = collectByPrefix(directedGroup, 'edge_direction_arrow_');
    expect(arrows.length).toBeGreaterThanOrEqual(directedRoutes.length);

    // Every chevron group has outline + fill meshes strictly above white lane markings (Y_MARKING + 0.003 = 0.065)
    for (const arrow of arrows) {
      expect(arrow.children).toHaveLength(2);
      for (const child of arrow.children) {
        expect(child.position.y).toBeGreaterThan(Y_MARKING + 0.003);
      }
    }

    // Every signpost has a 3D post, base collar, and sprite plaque
    const posts = collectByPrefix(directedGroup, 'edge_weight_post_');
    const bases = collectByPrefix(directedGroup, 'edge_weight_base_');
    expect(posts).toHaveLength(directedRoutes.length);
    expect(bases).toHaveLength(directedRoutes.length);

    disposeRoadGroup(directedGroup);
  });
});
