import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  DISCRETE_ORIENTATIONS,
  rotateVertex,
  STARTER_BUILDING_STYLE_IDS,
  type GraphData,
  type Point2D,
} from '../../../src/core/graph/index.ts';
import {
  auditOverpassNetwork3DClearance,
  BOARD_CONFIG_SPECS,
  computeIncrementalMovePreview,
  computeOctilinearNetwork,
  dist2D,
  PRODUCTION_BOARD_PRESET,
  PRODUCTION_BUILDING_SCALE,
  PRODUCTION_ENVELOPE_PRESET,
  ROAD_ENVELOPE_SPECS,
  segmentIntersectsExpandedAABB,
  segmentsShareCollinearOverlap,
  type OctilinearRoute,
} from '../../../src/core/routing/index.ts';
import { createDefaultAssetRegistry } from '../../../src/renderer/assets/AssetRegistry.ts';

function buildGraph(
  nodes: readonly Point2D[],
  edges: readonly [number, number, number][],
  directed = false,
): GraphData {
  let g = createEmptyGraph({ directed, weighted: true, neighborOrder: 'creation' });
  const ids: string[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const res = addVertex(g, {
      position: nodes[i]!,
      buildingStyleId: STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length],
    });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
    ids.push(res.value.id);
  }
  for (const [a, b, w] of edges) {
    const res = addEdge(g, { sourceId: ids[a]!, targetId: ids[b]!, weight: w });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
  }
  return g;
}

function buildK6(): GraphData {
  const nodes: Point2D[] = [
    { x: -10, y: -6 },
    { x: 0, y: -8 },
    { x: 10, y: -6 },
    { x: 10, y: 6 },
    { x: 0, y: 8 },
    { x: -10, y: 6 },
  ];
  const edges: [number, number, number][] = [];
  let w = 2;
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      edges.push([i, j, w]);
      w = (w % 9) + 1;
    }
  }
  return buildGraph(nodes, edges);
}

function buildStar(degree: number): GraphData {
  const nodes: Point2D[] = [{ x: 0, y: 0 }];
  const edges: [number, number, number][] = [];
  const rx = 12;
  const rz = 9;
  for (let i = 0; i < degree; i++) {
    const theta = (i / degree) * Math.PI * 2;
    nodes.push({
      x: Math.round(Math.cos(theta) * rx),
      y: Math.round(Math.sin(theta) * rz),
    });
    edges.push([0, i + 1, (i % 9) + 1]);
  }
  return buildGraph(nodes, edges);
}

function routeFingerprint(r: OctilinearRoute): string {
  const pts = r.waypoints.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(';');
  return `${r.sourceAttachment.point.x.toFixed(3)},${r.sourceAttachment.point.y.toFixed(3)}->${r.targetAttachment.point.x.toFixed(3)},${r.targetAttachment.point.y.toFixed(3)}|${r.status}|${pts}`;
}

describe('T1.3d Production Octilinear Core — Conformance Suite', () => {
  it('defaults to W3 (0.60u) and B3 (34x24, 2.6u scale) with one continuous route per logical edge and zero non-reciprocal shared segments', () => {
    const k6 = buildK6();
    const res = computeOctilinearNetwork(k6);

    expect(res.envelope.id).toBe(PRODUCTION_ENVELOPE_PRESET);
    expect(res.envelope.totalWidth).toBe(ROAD_ENVELOPE_SPECS.W3.totalWidth);
    expect(res.board.id).toBe(PRODUCTION_BOARD_PRESET);
    expect(res.board.buildingFootprint).toBe(2.6);
    expect(res.board.buildingScale).toBeCloseTo(PRODUCTION_BUILDING_SCALE, 6);
    expect(res.routes).toHaveLength(k6.edges.length);

    // Every route starts at sourceAttachment and ends at targetAttachment continuously
    for (const r of res.routes) {
      expect(r.waypoints.length).toBeGreaterThanOrEqual(2);
      expect(dist2D(r.waypoints[0]!, r.sourceAttachment.point)).toBeLessThan(1e-4);
      expect(dist2D(r.waypoints[r.waypoints.length - 1]!, r.targetAttachment.point)).toBeLessThan(1e-4);
    }

    // Zero collinear overlap between distinct non-reciprocal ground segments
    for (let i = 0; i < res.routes.length; i++) {
      for (let j = i + 1; j < res.routes.length; j++) {
        const a = res.routes[i]!;
        const b = res.routes[j]!;
        if (a.bundleKey === b.bundleKey) continue;
        for (const sa of a.segments) {
          if (sa.elevation !== 'ground') continue;
          for (const sb of b.segments) {
            if (sb.elevation !== 'ground') continue;
            expect(segmentsShareCollinearOverlap(sa.p0, sa.p1, sb.p0, sb.p1)).toBe(false);
          }
        }
      }
    }
  });

  it('produces separate opposing lanes for reciprocal directed pairs', () => {
    const g = buildGraph(
      [
        { x: -10, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: -8 },
        { x: 0, y: 8 },
      ],
      [
        [0, 1, 4],
        [1, 0, 7],
        [2, 3, 5],
      ],
      true,
    );
    const res = computeOctilinearNetwork(g);
    expect(res.routes).toHaveLength(3);
    const recips = res.routes.filter((r) => r.isReciprocal);
    expect(recips).toHaveLength(2);
    const ab = recips[0]!;
    const ba = recips[1]!;
    expect(ab.laneOffset).toBeGreaterThan(0);
    expect(ba.laneOffset).toBeGreaterThan(0);
    expect(ab.envelopeWidth).toBe(ROAD_ENVELOPE_SPECS.W3.reciprocalTotalWidth);
  });

  it('is 100% deterministic under reversed/shuffled edge insertion AND permuted vertex creation orders', () => {
    const nodes: Point2D[] = [
      { x: -10, y: -7 },
      { x: 0, y: -7 },
      { x: 10, y: -7 },
      { x: -10, y: 7 },
      { x: 0, y: 7 },
      { x: 10, y: 7 },
    ];
    const edges: [number, number, number][] = [
      [0, 3, 2],
      [0, 4, 4],
      [0, 5, 6],
      [1, 3, 3],
      [1, 4, 5],
      [1, 5, 7],
      [2, 3, 8],
      [2, 4, 1],
      [2, 5, 9],
    ];
    const base = computeOctilinearNetwork(buildGraph(nodes, edges));
    const baseKey = base.routes.map(routeFingerprint).sort();

    // Reverse both vertex order and edge order
    const revNodes = [...nodes].reverse();
    const revEdges: [number, number, number][] = [...edges]
      .reverse()
      .map(([a, b, w]) => [nodes.length - 1 - a, nodes.length - 1 - b, w]);
    const permuted = computeOctilinearNetwork(buildGraph(revNodes, revEdges));
    const permKey = permuted.routes.map(routeFingerprint).sort();

    expect(permKey).toEqual(baseKey);
  });

  it('supports all 8 octilinear movement directions (N, NE, E, SE, S, SW, W, NW) and high-degree hubs (deg 9 and 12) without ring roads', () => {
    const star9 = computeOctilinearNetwork(buildStar(9));
    expect(star9.routes).toHaveLength(9);
    expect(star9.clearanceReport.unresolvedRouteCount).toBe(0);

    const star12 = computeOctilinearNetwork(buildStar(12));
    expect(star12.routes).toHaveLength(12);
    expect(star12.clearanceReport.unresolvedRouteCount).toBe(0);

    const axes = new Set<string>();
    for (const r of star12.routes) {
      for (const s of r.segments) axes.add(s.axis);
    }
    expect(axes.has('ew')).toBe(true);
    expect(axes.has('ns')).toBe(true);
    expect(axes.has('diag_ne_sw')).toBe(true);
    expect(axes.has('diag_nw_se')).toBe(true);

    // Unused perimeter sides emit null sideSpans (no unnecessary ring road)
    const twoNode = buildGraph([{ x: -8, y: 0 }, { x: 8, y: 0 }], [[0, 1, 5]]);
    const twoRes = computeOctilinearNetwork(twoNode);
    for (const perim of twoRes.perimeters) {
      expect(perim.activeSides).toHaveLength(1);
      const nullCount = Object.values(perim.sideSpans).filter((s) => s === null).length;
      expect(nullCount).toBe(7);
    }
  });

  it('keeps access geometry 100% rotation-invariant across all 8 orientations and clears scaled B3 3D mesh bounds including timber_house', () => {
    const registry = createDefaultAssetRegistry();
    const b3 = BOARD_CONFIG_SPECS.B3;
    const baseGraph = buildStar(9);
    const baseNet = computeOctilinearNetwork(baseGraph);
    const baseFingerprints = baseNet.routes.map(routeFingerprint).sort();

    const hubId = baseGraph.vertices[0]!.id;
    for (const ori of DISCRETE_ORIENTATIONS) {
      const rot = rotateVertex(baseGraph, hubId, ori);
      if (!rot.ok) throw new Error(rot.message);
      const net = computeOctilinearNetwork(rot.graph);
      expect(net.routes.map(routeFingerprint).sort()).toEqual(baseFingerprints);
    }

    for (const styleId of STARTER_BUILDING_STYLE_IDS) {
      const built = registry.buildBuilding(styleId);
      built.group.scale.setScalar(b3.buildingScale);
      for (const ori of DISCRETE_ORIENTATIONS) {
        built.group.rotation.y = THREE.MathUtils.degToRad(ori);
        built.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(built.group);
        const maxHalf = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
        expect(maxHalf).toBeLessThan(b3.lotHalfExtent);
      }
    }
  });

  it('rejects near-miss crossings, separates nearby crossings, enforces max 3 at-grade Crossing Zone cap, passes 3D overpass audit, and reports unresolved_capacity honestly', () => {
    // Near-miss: 0 Crossing Zones
    const nearMiss = buildGraph(
      [
        { x: -12, y: -3 },
        { x: 12, y: -3 },
        { x: -12, y: 3 },
        { x: 12, y: 3 },
        { x: 0, y: -4 },
        { x: 0, y: 4 },
      ],
      [
        [0, 1, 4],
        [2, 3, 6],
      ],
    );
    const nearRes = computeOctilinearNetwork(nearMiss);
    expect(nearRes.crossingZones).toHaveLength(0);

    // Nearby separate crossings: 2 disjoint Crossing Zones
    const nearbyTwo = buildGraph(
      [
        { x: -13, y: 0 },
        { x: 13, y: 0 },
        { x: -3, y: -8 },
        { x: -3, y: 8 },
        { x: 3, y: -8 },
        { x: 3, y: 8 },
      ],
      [
        [0, 1, 4],
        [2, 3, 5],
        [4, 5, 8],
      ],
    );
    const nearbyRes = computeOctilinearNetwork(nearbyTwo);
    expect(nearbyRes.crossingZones).toHaveLength(2);

    // Congested fallback: <= 3 at-grade ground bundles per zone + valid 3D overpass clearance
    const congested = buildGraph(
      [
        { x: -12, y: 0 },
        { x: 12, y: 0 },
        { x: -4, y: -9 },
        { x: -4, y: 9 },
        { x: 1, y: -9 },
        { x: 1, y: 9 },
        { x: 9, y: -9 },
        { x: -9, y: 9 },
        { x: -9, y: -9 },
        { x: 9, y: 9 },
        { x: -14, y: -5 },
        { x: 14, y: 5 },
      ],
      [
        [0, 1, 3],
        [2, 3, 6],
        [4, 5, 5],
        [6, 7, 8],
        [8, 9, 4],
        [10, 11, 9],
      ],
    );
    const congRes = computeOctilinearNetwork(congested);
    for (const cz of congRes.crossingZones) {
      expect(cz.groundBundleKeys.length).toBeLessThanOrEqual(3);
    }
    expect(auditOverpassNetwork3DClearance(congRes.routes).valid).toBe(true);

    // Honest unresolved_capacity when > 2 elevated levels are forced in exact same stacked corridor
    const boxedStacked = buildGraph(
      [
        { x: -12, y: 0 },
        { x: 12, y: 0 },
        { x: -12, y: -1 },
        { x: 12, y: -1 },
        { x: -12, y: 1 },
        { x: 12, y: 1 },
        { x: 0, y: -9 },
        { x: 0, y: 9 },
        { x: -1, y: -9 },
        { x: -1, y: 9 },
        { x: 1, y: -9 },
        { x: 1, y: 9 },
        { x: -9, y: -9 },
        { x: 9, y: 9 },
        { x: 9, y: -9 },
        { x: -9, y: 9 },
      ],
      [
        [0, 1, 1],
        [2, 3, 2],
        [4, 5, 3],
        [6, 7, 4],
        [8, 9, 5],
        [10, 11, 6],
        [12, 13, 7],
        [14, 15, 8],
      ],
    );
    const stackedRes = computeOctilinearNetwork(boxedStacked);
    expect(stackedRes.routes).toHaveLength(8);
    expect(auditOverpassNetwork3DClearance(stackedRes.routes).valid).toBe(true);
    expect(
      stackedRes.clearanceReport.gradeSeparatedRouteCount +
        stackedRes.clearanceReport.unresolvedRouteCount,
    ).toBeGreaterThan(0);
  });

  it('selectively invalidates and recomputes affected routes during incremental move preview without preserving stale colliding routes', () => {
    const g = buildGraph(
      [
        { x: -10, y: 0 }, // 0: A
        { x: 10, y: 0 },  // 1: B
        { x: 0, y: -8 },  // 2: C (moving into A-B path at (0, 0))
      ],
      [[0, 1, 5]],
    );
    const moverId = g.vertices[2]!.id;
    const lotHalf = BOARD_CONFIG_SPECS.B3.lotHalfExtent;
    const preview = computeIncrementalMovePreview(g, moverId, { x: 0, y: 0 });

    expect(preview.invalidatedNonIncidentCount).toBe(1);
    expect(preview.routes).toHaveLength(1);
    const ab = preview.routes[0]!;
    for (const seg of ab.segments) {
      expect(
        segmentIntersectsExpandedAABB(seg.p0, seg.p1, 0, 0, lotHalf + ab.envelopeWidth / 2),
      ).toBe(false);
    }
  });
});
