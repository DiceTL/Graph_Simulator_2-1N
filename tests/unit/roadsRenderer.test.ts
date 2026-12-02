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
  computeRoadNetwork,
  routeAllRoads,
  type RoutedRoad,
} from '../../src/core/routing/index.ts';
import {
  buildForecourtInteriorCornerMap,
  buildRoadNetworkIndex,
  computeWeightSignPlacements,
  createRoadNetworkGroup,
  cycleSharedTileEdge,
  disposeRoadGroup,
  formatEdgeLabel,
  resolveRoadPickFromHits,
  updateRoadHighlights,
  Y_ARROW,
  Y_ASPHALT_HEIGHT,
  Y_CROSSING_OVERLAY,
  Y_CURB_HEIGHT,
  Y_HIGHLIGHT_GROUND,
  Y_HIGHLIGHT_OVERPASS,
  Y_MARKING,
  Y_OVERPASS_DECK,
  type OverpassRampSpec,
  type RoadNetworkIndex,
} from '../../src/renderer/roads.ts';
import {
  DIAG_CORNER_NE,
  DIAG_CORNER_NW,
  DIAG_CORNER_SE,
  DIAG_CORNER_SW,
} from '../../src/renderer/diagonalDriveway.ts';
import {
  BUILDING_HIGHLIGHT_HEIGHT_RATIO,
  createBuildingGroup,
  createBuildingHighlightRing,
} from '../../src/renderer/buildings.ts';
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

  it('uses canonical ambiguity-aware labels for shared, reciprocal, and exclusive routes', () => {
    let g = createEmptyGraph({ directed: true, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: -8, y: -4 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 8, y: -4 } }));
    const c = unwrap(addVertex(b.graph, { position: { x: 0, y: 4 } }));
    const d = unwrap(addVertex(c.graph, { position: { x: 0, y: -12 } }));
    g = d.graph;

    const makeRoute = (
      edgeId: string,
      sourceId: string,
      targetId: string,
      weight: number,
      gridCells: Array<{ gx: number; gz: number }>,
      laneOffset = 0,
      directed = true,
      isFallback = false,
    ): RoutedRoad => ({
      edgeId,
      sourceId,
      targetId,
      weight,
      directed,
      points: gridCells.map((cell) => ({ x: cell.gx, y: cell.gz })),
      gridCells,
      crossings: [],
      laneOffset,
      isFallback,
    });

    const sharedPrefix = [
      { gx: 0, gz: 0 },
      { gx: 1, gz: 0 },
      { gx: 2, gz: 0 },
      { gx: 3, gz: 0 },
    ];
    // e1 (A->B) and e3 (B->A) are a reciprocal directed pair -> both get full canonical labels
    const e1 = makeRoute(
      'e_ab',
      a.value.id,
      b.value.id,
      4,
      [...sharedPrefix, { gx: 4, gz: 0 }, { gx: 5, gz: 0 }, { gx: 6, gz: 0 }, { gx: 7, gz: 0 }],
      0.28,
    );
    // e2 (A->C) shares 4/8 tiles (>40% shared interior) -> full canonical label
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
    // e4 (A->D) is completely exclusive with >=2 clear exclusive tiles -> compact resting label "9"
    const e4 = makeRoute(
      'e_ad',
      a.value.id,
      d.value.id,
      9,
      [
        { gx: -4, gz: -6 },
        { gx: -3, gz: -6 },
        { gx: -2, gz: -6 },
        { gx: -1, gz: -6 },
        { gx: 0, gz: -6 },
      ],
      0,
    );

    const placements = computeWeightSignPlacements([e1, e2, e3, e4], g.vertices);
    const p1 = placements.find((p) => p.edgeId === 'e_ab')!;
    const p2 = placements.find((p) => p.edgeId === 'e_ac')!;
    const p3 = placements.find((p) => p.edgeId === 'e_ba')!;
    const p4 = placements.find((p) => p.edgeId === 'e_ad')!;

    expect(p1.isFullLabel).toBe(true);
    expect(p1.ambiguityReason).toBe('reciprocal_pair');
    expect(p1.label).toBe('A \u2192 B | 4');

    expect(p2.isFullLabel).toBe(true);
    expect(p2.ambiguityReason).toBe('shared_ratio');
    expect(p2.label).toBe('A \u2192 C | 7');

    expect(p3.isFullLabel).toBe(true);
    expect(p3.ambiguityReason).toBe('reciprocal_pair');
    expect(p3.label).toBe('B \u2192 A | 8');

    expect(p4.isFullLabel).toBe(false);
    expect(p4.ambiguityReason).toBe('unambiguous');
    expect(p4.label).toBe('9');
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

  it('renders raised overpass decks on t_junction crossings (regression test) and preserves multi-edge upper/lower ownership', () => {
    // Construct a crossing at (0,0) where the tile bitmask is a t_junction (N+E+W = 7 or N+S+W = 13):
    // e_ew1 (v1 -> v2) runs W->E straight across (0,0),
    // e_ew2 (v3 -> v4) shares W->E across (0,0),
    // e_ns  (v5 -> v6) turns at (0,-1) or terminates at (0,0) from N without S, yielding a t_junction bitmask!
    const makeRoute = (
      edgeId: string,
      sourceId: string,
      targetId: string,
      gridCells: Array<{ gx: number; gz: number }>,
    ): RoutedRoad => ({
      edgeId,
      sourceId,
      targetId,
      weight: 5,
      directed: false,
      points: gridCells.map((c) => ({ x: c.gx, y: c.gz })),
      gridCells,
      crossings: [],
      laneOffset: 0,
      isFallback: false,
    });

    const eEw1 = makeRoute('e_ew1', 'v1', 'v2', [
      { gx: -2, gz: 0 },
      { gx: -1, gz: 0 },
      { gx: 0, gz: 0 },
      { gx: 1, gz: 0 },
      { gx: 2, gz: 0 },
    ]);
    const eEw2 = makeRoute('e_ew2', 'v3', 'v4', [
      { gx: -2, gz: 0 },
      { gx: -1, gz: 0 },
      { gx: 0, gz: 0 },
      { gx: 1, gz: 0 },
      { gx: 2, gz: 0 },
    ]);
    // Vertex-disjoint N->(0,0) edge creating a t_junction bitmask (W+E+N) at (0,0)
    const eNs = makeRoute('e_ns', 'v5', 'v6', [
      { gx: 0, gz: -2 },
      { gx: 0, gz: -1 },
      { gx: 0, gz: 0 },
    ]);

    const group = createRoadNetworkGroup([eEw1, eEw2, eNs], {
      directed: false,
      weighted: false,
    });

    const decks = collectByPrefix(group, 'road_overpass_deck');
    expect(decks).toHaveLength(1);
    const deck = decks[0]!;
    expect(deck.position.y).toBeCloseTo(Y_OVERPASS_DECK, 5);
    expect(deck.userData.crossing).toBeDefined();
    expect(deck.userData.crossing.upperEdgeIds).toEqual(['e_ns']);
    expect(deck.userData.crossing.lowerEdgeIds).toEqual(['e_ew1', 'e_ew2']);

    disposeRoadGroup(group);
  });

  it('renders 4-side cardinal thresholds, diagonal driveways, and unified forecourts with clean GPU disposal', () => {
    let g = createEmptyGraph({ directed: false, weighted: true });
    const hub = unwrap(addVertex(g, { position: { x: 0, y: 0 }, orientation: 45 }));
    const n1 = unwrap(addVertex(hub.graph, { position: { x: -7, y: -5 }, orientation: 0 }));
    const n2 = unwrap(addVertex(n1.graph, { position: { x: 7, y: -5 }, orientation: 90 }));
    const n3 = unwrap(addVertex(n2.graph, { position: { x: 7, y: 5 }, orientation: 180 }));
    const n4 = unwrap(addVertex(n3.graph, { position: { x: -7, y: 5 }, orientation: 270 }));
    g = n4.graph;

    for (const target of [n1.value.id, n2.value.id, n3.value.id, n4.value.id]) {
      g = unwrap(addEdge(g, { sourceId: hub.value.id, targetId: target, weight: 4 })).graph;
    }

    const net = computeRoadNetwork(g);
    const group = createRoadNetworkGroup(net.routes, {
      directed: false,
      weighted: true,
      vertices: g.vertices,
      forecourts: net.forecourts,
    });

    expect(collectByPrefix(group, 'diagonal_threshold_apron').length).toBeGreaterThanOrEqual(1);
    expect(collectByPrefix(group, 'diagonal_driveway_asphalt').length).toBeGreaterThanOrEqual(1);
    expect(collectByPrefix(group, 'cardinal_threshold_apron').length).toBeGreaterThanOrEqual(1);

    const uniqueGeoms = new Set<THREE.BufferGeometry>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) uniqueGeoms.add(obj.geometry);
    });
    const spies = [...uniqueGeoms].map((geom) => vi.spyOn(geom, 'dispose'));
    disposeRoadGroup(group);
    expect(spies.every((s) => s.mock.calls.length > 0)).toBe(true);
  });

  it('connects overpass decks continuously to approach tiles via sloped ramps along upperAxis', () => {
    let g = createEmptyGraph({ directed: false, weighted: true });
    const coords = [
      { x: -11, y: 0 },
      { x: 11, y: 0 },
      { x: 0, y: -8 },
      { x: 0, y: 8 },
      { x: -5, y: -5 },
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
    g = unwrap(addEdge(g, { sourceId: ids[0]!, targetId: ids[1]!, weight: 4 })).graph;
    g = unwrap(addEdge(g, { sourceId: ids[2]!, targetId: ids[3]!, weight: 7 })).graph;

    const net = computeRoadNetwork(g);
    expect(net.crossingsByCell.size).toBe(1);
    const crossing = [...net.crossingsByCell.values()][0]!;
    expect(crossing.upperAxis).toBe('ns');
    expect(crossing.upperEdgeIds).toEqual(['e_2']);
    expect(crossing.lowerEdgeIds).toEqual(['e_1']);

    const group = createRoadNetworkGroup(net.routes, {
      directed: false,
      weighted: true,
      vertices: g.vertices,
      forecourts: net.forecourts,
    });

    const decks = collectByPrefix(group, 'road_overpass_deck');
    const ramps = collectByPrefix(group, 'road_overpass_ramp').filter(
      (obj) => obj.name === 'road_overpass_ramp',
    );
    const rails = collectByPrefix(group, 'road_overpass_ramp_rail');

    expect(decks).toHaveLength(1);
    expect(ramps).toHaveLength(2);
    expect(rails).toHaveLength(4);

    // Verify deck aligns with upperAxis ('ns' -> longer along Z, narrower along X)
    const deckBox = new THREE.Box3().setFromObject(decks[0]!);
    const deckSize = new THREE.Vector3();
    deckBox.getSize(deckSize);
    expect(deckSize.z).toBeCloseTo(1.0, 4);
    expect(deckSize.x).toBeCloseTo(0.76, 4);

    // Verify both ramps bridge from ground (y=0..0.055) up to deck top (0.445)
    for (const ramp of ramps) {
      const box = new THREE.Box3().setFromObject(ramp);
      expect(box.min.y).toBeCloseTo(0, 3);
      expect(box.max.y).toBeCloseTo(Y_OVERPASS_DECK + 0.025, 3);
    }

    // Verify lower road ground tile remains beneath the deck at (0,0)
    const crossingTile = group.getObjectByName(`tile_${crossing.cellKey}`);
    expect(crossingTile).toBeDefined();

    disposeRoadGroup(group);
  });

  it('composes dense K6 multi-crossing elevations without cliffs, scissor ramps, or forecourt ramp overlaps', () => {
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
    let w = 2;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        g = unwrap(addEdge(g, { sourceId: ids[i]!, targetId: ids[j]!, weight: w })).graph;
        w = (w % 9) + 1;
      }
    }

    const net = computeRoadNetwork(g);
    expect(net.crossingsByCell.size).toBeGreaterThanOrEqual(3);

    // Adjacent crossing cells traversed by any route must never flip lower<->upper
    for (const route of net.routes) {
      for (let i = 0; i < route.gridCells.length - 1; i++) {
        const a = route.gridCells[i]!;
        const b = route.gridCells[i + 1]!;
        const ca = net.crossingsByCell.get(`${a.gx},${a.gz}`);
        const cb = net.crossingsByCell.get(`${b.gx},${b.gz}`);
        if (ca && cb) {
          expect(ca.upperEdgeIds.includes(route.edgeId)).toBe(cb.upperEdgeIds.includes(route.edgeId));
        }
      }
    }

    const group = createRoadNetworkGroup(net.routes, {
      directed: false,
      weighted: true,
      vertices: g.vertices,
      forecourts: net.forecourts,
    });

    // 1-tile gap between same-axis crossings bridges with an elevated deck span rather than opposing ramps
    const spanDecks = collectByPrefix(group, 'road_overpass_span_deck');
    expect(spanDecks.length).toBeGreaterThanOrEqual(1);

    const forecourtKeys = new Set(
      net.forecourts.flatMap((fc) => fc.cells.map((c) => `${c.gx},${c.gz}`)),
    );
    const rampMeshes = collectByPrefix(group, 'road_overpass_ramp').filter(
      (obj) => obj.name === 'road_overpass_ramp',
    );
    expect(rampMeshes.length).toBeGreaterThan(0);

    const rampsByApproach = new Map<string, OverpassRampSpec[]>();
    for (const mesh of rampMeshes) {
      const spec = mesh.userData.ramp as OverpassRampSpec;
      expect(spec).toBeDefined();
      const ak = `${spec.approachCell.gx},${spec.approachCell.gz}`;
      const list = rampsByApproach.get(ak) ?? [];
      list.push(spec);
      rampsByApproach.set(ak, list);

      // No full-cell ramp may overwrite a forecourt tile
      if (spec.kind === 'full') {
        expect(forecourtKeys.has(ak)).toBe(false);
      }

      // Every ramp bridges continuously from ground up to overpass deck top
      const box = new THREE.Box3().setFromObject(mesh);
      expect(box.min.y).toBeCloseTo(0, 3);
      expect(box.max.y).toBeCloseTo(Y_OVERPASS_DECK + 0.025, 3);
    }

    // No approach tile receives opposing or duplicate ramps
    for (const list of rampsByApproach.values()) {
      expect(list.length).toBe(1);
    }

    disposeRoadGroup(group);
  });

  it('omits building-facing interior seam curbs symmetrically across all four cardinal forecourt directions', () => {
    const makeForecourt = (
      localSide: 'front' | 'back' | 'right' | 'left',
      normal: { x: number; y: number },
      cells: Array<{ gx: number; gz: number }>,
    ) => ({
      vertexId: `v_${localSide}`,
      localSide,
      isDiagonal: false,
      tier: '2x1' as const,
      cells,
      normal,
      anchor: { x: 0, y: 0 },
      buildingCenter: { x: 0, y: 0 },
      receivingCorner: null,
    });

    const frontMap = buildForecourtInteriorCornerMap([
      makeForecourt('front', { x: 0, y: 1 }, [{ gx: 0, gz: 2 }, { gx: 1, gz: 2 }]),
    ]);
    // Building is North (-Z): NE corner of (0,2) is building-facing (no outer curb), SE is street-facing (outer curb)
    expect((frontMap.get('0,2')!.outerCurbMask & DIAG_CORNER_NE) === 0).toBe(true);
    expect((frontMap.get('0,2')!.outerCurbMask & DIAG_CORNER_SE) !== 0).toBe(true);

    const backMap = buildForecourtInteriorCornerMap([
      makeForecourt('back', { x: 0, y: -1 }, [{ gx: 0, gz: -2 }, { gx: 1, gz: -2 }]),
    ]);
    // Building is South (+Z): SE corner of (0,-2) is building-facing (no outer curb), NE is street-facing (outer curb)
    expect((backMap.get('0,-2')!.outerCurbMask & DIAG_CORNER_SE) === 0).toBe(true);
    expect((backMap.get('0,-2')!.outerCurbMask & DIAG_CORNER_NE) !== 0).toBe(true);

    const rightMap = buildForecourtInteriorCornerMap([
      makeForecourt('right', { x: 1, y: 0 }, [{ gx: 2, gz: 0 }, { gx: 2, gz: 1 }]),
    ]);
    // Building is West (-X): SW corner of (2,0) is building-facing (no outer curb), SE is street-facing (outer curb)
    expect((rightMap.get('2,0')!.outerCurbMask & DIAG_CORNER_SW) === 0).toBe(true);
    expect((rightMap.get('2,0')!.outerCurbMask & DIAG_CORNER_SE) !== 0).toBe(true);

    const leftMap = buildForecourtInteriorCornerMap([
      makeForecourt('left', { x: -1, y: 0 }, [{ gx: -2, gz: 0 }, { gx: -2, gz: 1 }]),
    ]);
    // Building is East (+X): SE corner of (-2,0) is building-facing (no outer curb), SW is street-facing (outer curb)
    expect((leftMap.get('-2,0')!.outerCurbMask & DIAG_CORNER_SE) === 0).toBe(true);
    expect((leftMap.get('-2,0')!.outerCurbMask & DIAG_CORNER_SW) !== 0).toBe(true);
    expect((leftMap.get('-2,1')!.outerCurbMask & DIAG_CORNER_NE) === 0).toBe(true);
    expect((leftMap.get('-2,1')!.outerCurbMask & DIAG_CORNER_NW) !== 0).toBe(true);
  });
});

describe('T1.4a persistent edge identity, shared-tile selection, route highlights & ambiguity-aware labels', () => {
  it('formats canonical road labels for all modes and never emits double-headed arrows', () => {
    expect(formatEdgeLabel('A', 'B', 5, { directed: false, weighted: true })).toBe('A \u2013 B | 5');
    expect(formatEdgeLabel('A', 'B', 5, { directed: true, weighted: true })).toBe('A \u2192 B | 5');
    expect(formatEdgeLabel('A', 'B', 5, { directed: false, weighted: false })).toBe('A \u2013 B');
    expect(formatEdgeLabel('A', 'B', 5, { directed: true, weighted: false })).toBe('A \u2192 B');
    expect(formatEdgeLabel('A', 'B', 5, { directed: false, weighted: true, compact: true })).toBe('5');
    expect(formatEdgeLabel('A', 'B', 5, { directed: true, weighted: true, compact: true })).toBe('5');
    // Unweighted never collapses to numeric weight even if compact=true
    expect(formatEdgeLabel('A', 'B', 5, { directed: false, weighted: false, compact: true })).toBe('A \u2013 B');

    const allFormatted = [
      formatEdgeLabel('A', 'B', 5, { directed: false, weighted: true }),
      formatEdgeLabel('A', 'B', 5, { directed: true, weighted: true }),
      formatEdgeLabel('A', 'B', 5, { directed: false, weighted: false }),
      formatEdgeLabel('A', 'B', 5, { directed: true, weighted: false }),
    ];
    for (const s of allFormatted) {
      expect(s).not.toContain('\u2194');
    }
  });

  it('triggers full labels on fallback routes and alwaysShowFullEdgeLabels, with width-aware separation', () => {
    let g = createEmptyGraph({ directed: false, weighted: true });
    const a = unwrap(addVertex(g, { position: { x: -10, y: -6 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 10, y: -6 } }));
    const c = unwrap(addVertex(b.graph, { position: { x: 10, y: 6 } }));
    g = c.graph;

    const fallbackRoute: RoutedRoad = {
      edgeId: 'e_fallback',
      sourceId: a.value.id,
      targetId: b.value.id,
      weight: 12,
      directed: false,
      points: [{ x: -8, y: -6 }, { x: 8, y: -6 }],
      gridCells: [],
      crossings: [],
      laneOffset: 0,
      isFallback: true,
    };
    const [fbPlacement] = computeWeightSignPlacements([fallbackRoute], g.vertices);
    expect(fbPlacement!.isFullLabel).toBe(true);
    expect(fbPlacement!.ambiguityReason).toBe('fallback_route');
    expect(fbPlacement!.label).toBe('A \u2013 B | 12');

    // Two adjacent parallel exclusive routes with alwaysShowFullEdgeLabels=true must stay width-separated
    const r1: RoutedRoad = {
      edgeId: 'e_1',
      sourceId: a.value.id,
      targetId: b.value.id,
      weight: 15,
      directed: false,
      points: Array.from({ length: 7 }, (_, i) => ({ x: i - 3, y: 0 })),
      gridCells: Array.from({ length: 7 }, (_, i) => ({ gx: i - 3, gz: 0 })),
      crossings: [],
      laneOffset: 0,
      isFallback: false,
    };
    const r2: RoutedRoad = {
      edgeId: 'e_2',
      sourceId: b.value.id,
      targetId: c.value.id,
      weight: 22,
      directed: false,
      points: Array.from({ length: 7 }, (_, i) => ({ x: i - 3, y: 1 })),
      gridCells: Array.from({ length: 7 }, (_, i) => ({ gx: i - 3, gz: 1 })),
      crossings: [],
      laneOffset: 0,
      isFallback: false,
    };

    const fullPlacements = computeWeightSignPlacements([r1, r2], g.vertices, {
      alwaysShowFullEdgeLabels: true,
    });
    expect(fullPlacements.every((p) => p.isFullLabel && p.ambiguityReason === 'always_full')).toBe(true);
    const [p1, p2] = fullPlacements;
    const dist = Math.hypot(p1!.x - p2!.x, p1!.z - p2!.z);
    expect(dist).toBeGreaterThanOrEqual((p1!.plaqueWidth + p2!.plaqueWidth) / 2);
  });

  it('organizes road network into 3 layers with RoadNetworkIndex and explicit edgeId userData on K6', () => {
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
    let w = 2;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        g = unwrap(addEdge(g, { sourceId: ids[i]!, targetId: ids[j]!, weight: w })).graph;
        w = (w % 9) + 1;
      }
    }

    const net = computeRoadNetwork(g);
    const group = createRoadNetworkGroup(net.routes, {
      directed: false,
      weighted: true,
      vertices: g.vertices,
      forecourts: net.forecourts,
    });

    const pavement = group.getObjectByName('road_pavement');
    const markers = group.getObjectByName('road_edge_markers');
    const highlights = group.getObjectByName('road_highlights');
    expect(pavement).toBeDefined();
    expect(markers).toBeDefined();
    expect(highlights).toBeDefined();

    const index = group.userData.roadNetworkIndex as RoadNetworkIndex;
    expect(index).toBeDefined();
    expect(index.routesByEdgeId.size).toBe(15);

    // Every signpost in road_edge_markers carries explicit edgeId & selectableKind
    const signposts = collectByPrefix(markers!, 'edge_weight_signpost_');
    expect(signposts).toHaveLength(15);
    for (const sp of signposts) {
      expect(sp.userData.selectableKind).toBe('signpost');
      expect(typeof sp.userData.edgeId).toBe('string');
    }

    // Per-edge picking strips exist for all 15 edges
    const strips = collectByPrefix(markers!, 'edge_pick_strip_');
    expect(strips).toHaveLength(15);

    // Crossing cells in RoadNetworkIndex record upperEdgeIds as 'overpass' and lowerEdgeIds as 'ground'
    expect(index.crossings.size).toBeGreaterThanOrEqual(3);
    for (const [cellKey, crossing] of index.crossings) {
      const recs = index.tileToEdges.get(cellKey) ?? [];
      for (const upId of crossing.upperEdgeIds) {
        expect(recs.some((r) => r.edgeId === upId && r.elevationLayer === 'overpass')).toBe(true);
      }
      for (const lowId of crossing.lowerEdgeIds) {
        expect(recs.some((r) => r.edgeId === lowId && r.elevationLayer === 'ground')).toBe(true);
      }
    }

    disposeRoadGroup(group);
  });

  it('cycles shared-tile edges deterministically and resolves 3-tier layered picking priority', () => {
    expect(cycleSharedTileEdge(['e_3', 'e_1', 'e_2'], null)).toBe('e_1');
    expect(cycleSharedTileEdge(['e_3', 'e_1', 'e_2'], 'e_1')).toBe('e_2');
    expect(cycleSharedTileEdge(['e_3', 'e_1', 'e_2'], 'e_2')).toBe('e_3');
    expect(cycleSharedTileEdge(['e_3', 'e_1', 'e_2'], 'e_3')).toBe('e_1');

    // Tier 1 (signpost/arrow) beats Tier 2 (edge_strip) and Tier 3 (tile)
    const t1 = resolveRoadPickFromHits(
      [
        { userData: { selectableKind: 'tile', edgeIds: ['e_1', 'e_2'], cellKey: '0,0' }, distance: 5 },
        { userData: { selectableKind: 'edge_strip', edgeId: 'e_2' }, distance: 5.1 },
        { userData: { selectableKind: 'signpost', edgeId: 'e_1' }, distance: 5.5 },
      ],
      null,
      true,
    );
    expect(t1?.edgeId).toBe('e_1');
    expect(t1?.source).toBe('signpost');

    // Tier 2 (overpass strip closer than ground strip) picks upper edge directly
    const t2Overpass = resolveRoadPickFromHits(
      [
        { userData: { selectableKind: 'edge_strip', edgeId: 'e_upper', elevationLayer: 'overpass' }, distance: 4.0 },
        { userData: { selectableKind: 'edge_strip', edgeId: 'e_lower', elevationLayer: 'ground' }, distance: 4.5 },
      ],
      null,
      true,
    );
    expect(t2Overpass?.edgeId).toBe('e_upper');
    expect(t2Overpass?.kind).toBe('edge');

    // Tier 3 (shared tile fallback) cycles deterministically and exposes coLocatedEdgeIds
    const t3First = resolveRoadPickFromHits(
      [{ userData: { selectableKind: 'tile', edgeIds: ['e_b', 'e_a'], cellKey: '2,2' }, distance: 6 }],
      null,
      true,
    );
    expect(t3First?.edgeId).toBe('e_a');
    expect(t3First?.coLocatedEdgeIds).toEqual(['e_a', 'e_b']);
    expect(t3First?.kind).toBe('shared_tile');

    const t3Second = resolveRoadPickFromHits(
      [{ userData: { selectableKind: 'tile', edgeIds: ['e_b', 'e_a'], cellKey: '2,2' }, distance: 6 }],
      'e_a',
      true,
    );
    expect(t3Second?.edgeId).toBe('e_b');
  });

  it('updates road_highlights ribbons (preserving overpass elevation) with zero GPU leaks and untouched pavement', () => {
    let g = createEmptyGraph({ directed: false, weighted: true });
    const coords = [
      { x: -11, y: 0 },
      { x: 11, y: 0 },
      { x: 0, y: -8 },
      { x: 0, y: 8 },
      { x: -5, y: -5 },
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
    const eLower = unwrap(addEdge(g, { sourceId: ids[0]!, targetId: ids[1]!, weight: 4 }));
    g = eLower.graph;
    const eUpper = unwrap(addEdge(g, { sourceId: ids[2]!, targetId: ids[3]!, weight: 7 }));
    g = eUpper.graph;

    const net = computeRoadNetwork(g);
    const index = buildRoadNetworkIndex(net.routes, net.forecourts);
    const group = createRoadNetworkGroup(net.routes, {
      directed: false,
      weighted: true,
      vertices: g.vertices,
      forecourts: net.forecourts,
    });
    const pavement = group.getObjectByName('road_pavement')!;
    const markers = group.getObjectByName('road_edge_markers')!;
    const highlights = group.getObjectByName('road_highlights') as THREE.Group;
    const pavementChildrenBefore = pavement.children.length;
    const markerChildrenBefore = markers.children.length;

    // Select upper overpass edge
    updateRoadHighlights(highlights, index, {
      selectedEdgeId: eUpper.value.id,
      hoveredEdgeId: null,
      vertices: g.vertices,
      directed: false,
      weighted: true,
    });

    const upperSegs = collectByPrefix(highlights, `road_highlight_seg_${eUpper.value.id}`);
    expect(upperSegs.length).toBeGreaterThan(0);
    // At least one segment climbs onto overpass elevation
    expect(upperSegs.some((s) => s.position.y > Y_HIGHLIGHT_GROUND + 0.1)).toBe(true);
    expect(upperSegs.some((s) => s.position.y <= Y_HIGHLIGHT_OVERPASS + 0.01)).toBe(true);

    const badge = highlights.getObjectByName(`road_highlight_badge_${eUpper.value.id}`) as THREE.Sprite;
    expect(badge).toBeDefined();
    expect(badge.material.depthTest).toBe(false);
    expect(badge.userData.label).toBe('C \u2013 D | 7');

    // Spy on geometries/materials in highlights before switching selection to verify zero leaks
    const prevGeoms = new Set<THREE.BufferGeometry>();
    const prevMats = new Set<THREE.Material>();
    highlights.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        prevGeoms.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) prevMats.add(m);
      }
    });
    const geomSpies = [...prevGeoms].map((gm) => vi.spyOn(gm, 'dispose'));
    const matSpies = [...prevMats].map((m) => vi.spyOn(m, 'dispose'));

    // Switch highlight to lower edge
    updateRoadHighlights(highlights, index, {
      selectedEdgeId: eLower.value.id,
      hoveredEdgeId: null,
      vertices: g.vertices,
      directed: false,
      weighted: true,
    });

    for (const spy of geomSpies) expect(spy).toHaveBeenCalled();
    for (const spy of matSpies) expect(spy).toHaveBeenCalled();

    // Lower edge stays at ground highlight elevation
    const lowerSegs = collectByPrefix(highlights, `road_highlight_seg_${eLower.value.id}`);
    expect(lowerSegs.length).toBeGreaterThan(0);
    expect(lowerSegs.every((s) => Math.abs(s.position.y - Y_HIGHLIGHT_GROUND) < 0.02)).toBe(true);

    // Pavement and markers were never rebuilt
    expect(pavement.children.length).toBe(pavementChildrenBefore);
    expect(markers.children.length).toBe(markerChildrenBefore);

    // Full-surface overlay sits strictly below Y_MARKING so lane markings stay unobscured
    expect(Y_HIGHLIGHT_GROUND).toBeLessThan(Y_MARKING);

    // Overpass selection generates sloped ramp overlays bridging ground -> deck top
    updateRoadHighlights(highlights, index, {
      selectedEdgeId: eUpper.value.id,
      hoveredEdgeId: eLower.value.id,
      vertices: g.vertices,
      directed: false,
      weighted: true,
    });
    const upperOverlaySegs = collectByPrefix(highlights, `road_highlight_seg_${eUpper.value.id}`);
    const lowerOverlaySegs = collectByPrefix(highlights, `road_highlight_seg_${eLower.value.id}`);
    expect(upperOverlaySegs.some((s) => s.userData.isRamp === true)).toBe(true);
    expect(lowerOverlaySegs.some((s) => s.userData.isRamp === true)).toBe(false);

    // Simultaneous selected (cyan) and hovered (orange) remain distinct
    const upperRibbon = highlights.getObjectByName(`road_highlight_ribbon_${eUpper.value.id}`)!;
    const lowerRibbon = highlights.getObjectByName(`road_highlight_ribbon_${eLower.value.id}`)!;
    expect(upperRibbon.userData.isSelected).toBe(true);
    expect(lowerRibbon.userData.isSelected).toBe(false);

    disposeRoadGroup(group);
  });

  it('positions endpoint building highlights at ~50% of each building actual height', () => {
    const g = createEmptyGraph({ directed: false, weighted: true });
    const cottage = unwrap(
      addVertex(g, { position: { x: -4, y: 0 }, buildingStyleId: 'cottage_terracotta', orientation: 45 }),
    );
    const apartment = unwrap(
      addVertex(cottage.graph, { position: { x: 4, y: 0 }, buildingStyleId: 'brick_apartment', orientation: 0 }),
    );

    const cottageGroup = createBuildingGroup(cottage.value);
    const apartmentGroup = createBuildingGroup(apartment.value);
    const cottageHeight = Number(cottageGroup.userData.roofTopY);
    const apartmentHeight = Number(apartmentGroup.userData.roofTopY);
    expect(apartmentHeight).toBeGreaterThan(cottageHeight);

    const cottageRing = createBuildingHighlightRing(cottage.value, 0x06b6d4, cottageHeight);
    const apartmentRing = createBuildingHighlightRing(apartment.value, 0xf59e0b, apartmentHeight);

    expect(cottageRing.position.y).toBeCloseTo(cottageHeight * BUILDING_HIGHLIGHT_HEIGHT_RATIO, 4);
    expect(apartmentRing.position.y).toBeCloseTo(apartmentHeight * BUILDING_HIGHLIGHT_HEIGHT_RATIO, 4);
    expect(apartmentRing.position.y).toBeGreaterThan(cottageRing.position.y);
    expect(cottageRing.rotation.y).toBeCloseTo(THREE.MathUtils.degToRad(45), 4);

    disposeRoadGroup(cottageGroup);
    disposeRoadGroup(apartmentGroup);
    disposeRoadGroup(cottageRing);
    disposeRoadGroup(apartmentRing);
  });
});
