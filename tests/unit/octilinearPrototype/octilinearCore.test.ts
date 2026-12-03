import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  DISCRETE_ORIENTATIONS,
  STARTER_BUILDING_STYLE_IDS,
  type GraphData,
  type Point2D,
} from '../../../src/core/graph/index.ts';
import { createDefaultAssetRegistry } from '../../../src/renderer/assets/AssetRegistry.ts';
import {
  BOARD_CONFIG_SPECS,
  computeExperimentalOctilinearNetwork,
  dist2D,
  getPrototypeFixture,
  pointToSegmentDistance,
  PROTOTYPE_FIXTURES,
  segmentsShareCollinearOverlap,
  type BoardPreset,
  type EnvelopePreset,
  type ExperimentalRoutingResult,
} from '../../../src/prototypes/octilinear/core/index.ts';

function normalizeResultForDeterminism(
  graph: GraphData,
  res: ExperimentalRoutingResult,
) {
  const posById = new Map(graph.vertices.map((v) => [v.id, v.position]));
  const normPt = (p: Point2D) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;

  const routes = res.routes
    .map((r) => {
      const sPos = posById.get(r.sourceId)!;
      const tPos = posById.get(r.targetId)!;
      return {
        bundleKey: r.bundleKey,
        src: normPt(sPos),
        tgt: normPt(tPos),
        directed: r.directed,
        weight: r.weight,
        isReciprocal: r.isReciprocal,
        laneOffset: Number(r.laneOffset.toFixed(4)),
        status: r.status,
        srcAtt: normPt(r.sourceAttachment.point),
        tgtAtt: normPt(r.targetAttachment.point),
        waypoints: r.waypoints.map(normPt),
        segments: r.segments.map((s) => ({
          p0: normPt(s.p0),
          p1: normPt(s.p1),
          axis: s.axis,
          elevation: s.elevation,
          isRamp: Boolean(s.isRamp),
        })),
        crossingZoneIds: [...r.crossingZoneIds],
      };
    })
    .sort((a, b) =>
      `${a.bundleKey}:${a.src}->${a.tgt}`.localeCompare(`${b.bundleKey}:${b.src}->${b.tgt}`),
    );

  const zones = res.crossingZones.map((z) => ({
    id: z.id,
    center: normPt(z.center),
    bundleKeys: [...z.bundleKeys],
    axes: [...z.axes],
    resolution: z.resolution,
    elevatedCount: z.elevatedEdgeIds.length,
    groundCount: z.groundEdgeIds.length,
  }));

  const perimeters = res.perimeters
    .map((p) => ({
      center: normPt(p.center),
      activeSides: [...p.activeSides],
      expandedSides: [...p.expandedSides],
      attachments: p.attachments.map((a) => ({
        bundleKey: a.bundleKey,
        side: a.side,
        point: normPt(a.point),
      })),
    }))
    .sort((a, b) => a.center.localeCompare(b.center));

  return { routes, zones, perimeters };
}

function rebuildGraphWithPermutedCreationOrder(
  original: GraphData,
  vertexOrder: readonly number[],
  edgeOrder: readonly number[],
): GraphData {
  let g = createEmptyGraph(original.settings);
  const oldToNewId = new Map<string, string>();
  for (const vi of vertexOrder) {
    const v = original.vertices[vi]!;
    const res = addVertex(g, {
      position: v.position,
      label: v.label,
      buildingStyleId: v.buildingStyleId,
      orientation: v.orientation,
    });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
    oldToNewId.set(v.id, res.value.id);
  }
  for (const ei of edgeOrder) {
    const e = original.edges[ei]!;
    const res = addEdge(g, {
      sourceId: oldToNewId.get(e.sourceId)!,
      targetId: oldToNewId.get(e.targetId)!,
      weight: e.weight,
    });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
  }
  return g;
}

function assertNoSharedNonReciprocalSegments(res: ExperimentalRoutingResult): void {
  const routes = res.routes;
  for (let i = 0; i < routes.length; i++) {
    const a = routes[i]!;
    if (a.status === 'unresolved_capacity') continue;
    for (let j = i + 1; j < routes.length; j++) {
      const b = routes[j]!;
      if (b.status === 'unresolved_capacity') continue;
      // Sole allowed shared corridor exception: reciprocal directed pair between exact same vertices
      if (a.bundleKey === b.bundleKey && a.isReciprocal && b.isReciprocal) continue;

      for (const sa of a.segments) {
        for (const sb of b.segments) {
          if (sa.elevation !== sb.elevation) continue;
          const overlaps = segmentsShareCollinearOverlap(sa.p0, sa.p1, sb.p0, sb.p1, 0.02);
          expect(
            overlaps,
            `Unexpected collinear segment sharing between ${a.edgeId} (${a.bundleKey}) and ${b.edgeId} (${b.bundleKey})`,
          ).toBe(false);
        }
      }
    }
  }
}

describe('T1.3c Experimental Octilinear Core — Graph & Route Invariants', () => {
  it('produces exactly one continuous route per logical edge with zero GraphData mutation across all fixtures', () => {
    for (const fixture of PROTOTYPE_FIXTURES) {
      const graph = fixture.build({ board: 'B1' });
      const snapshotBefore = JSON.stringify(graph);
      const res = computeExperimentalOctilinearNetwork(graph, { envelope: 'W2', board: 'B1' });

      expect(JSON.stringify(graph)).toBe(snapshotBefore);
      expect(res.routes).toHaveLength(graph.edges.length);

      for (const edge of graph.edges) {
        const route = res.routesByEdgeId.get(edge.id);
        expect(route, `Missing route for ${edge.id} in ${fixture.id}`).toBeDefined();
        expect(route!.sourceId).toBe(edge.sourceId);
        expect(route!.targetId).toBe(edge.targetId);
        expect(route!.weight).toBe(edge.weight);
        expect(route!.directed).toBe(graph.settings.directed);
        expect(route!.waypoints.length).toBeGreaterThanOrEqual(2);
        expect(route!.segments.length).toBeGreaterThanOrEqual(1);
        expect(dist2D(route!.waypoints[0]!, route!.sourceAttachment.point)).toBeLessThan(1e-4);
        expect(
          dist2D(route!.waypoints[route!.waypoints.length - 1]!, route!.targetAttachment.point),
        ).toBeLessThan(1e-4);
      }

      // Crossing zones never mutate graph vertices/edges
      expect(graph.vertices.length).toBe(JSON.parse(snapshotBefore).vertices.length);
      expect(graph.edges.length).toBe(JSON.parse(snapshotBefore).edges.length);
      assertNoSharedNonReciprocalSegments(res);
    }
  });

  it('keeps reciprocal directed pairs on separate offset lanes with independent identities', () => {
    const graph = getPrototypeFixture('directed_reciprocal_crossing').build();
    const res = computeExperimentalOctilinearNetwork(graph, { envelope: 'W2', board: 'B1' });
    expect(res.routes).toHaveLength(3);

    const reciprocal = res.routes.filter((r) => r.isReciprocal);
    expect(reciprocal).toHaveLength(2);
    expect(reciprocal[0]!.edgeId).not.toBe(reciprocal[1]!.edgeId);
    expect(reciprocal[0]!.sourceId).toBe(reciprocal[1]!.targetId);
    expect(reciprocal[0]!.targetId).toBe(reciprocal[1]!.sourceId);
    expect(reciprocal[0]!.laneOffset).toBeGreaterThan(0);
    expect(reciprocal[1]!.laneOffset).toBeGreaterThan(0);
    // Opposite travel directions with positive right-hand laneOffset yield opposite world-space lanes
    const d0x = reciprocal[0]!.waypoints[1]!.x - reciprocal[0]!.waypoints[0]!.x;
    const d1x = reciprocal[1]!.waypoints[1]!.x - reciprocal[1]!.waypoints[0]!.x;
    expect(Math.sign(d0x)).toBe(-Math.sign(d1x));

    // Must cross the single directed edge cleanly at (0, 0)
    expect(res.crossingZones).toHaveLength(1);
    expect(res.crossingZones[0]!.resolution).toBe('at_grade');
  });

  it('never caps logical degree and allocates >=9 / >=12 independent attachments for Star K1,9 and K1,12', () => {
    const g9 = getPrototypeFixture('star_k1_9').build({ board: 'B1' });
    expect(g9.vertices).toHaveLength(10);
    expect(g9.edges).toHaveLength(9);
    const res9 = computeExperimentalOctilinearNetwork(g9, { envelope: 'W2', board: 'B1' });
    const hub9 = res9.perimetersByVertexId.get(g9.vertices[0]!.id)!;
    expect(hub9.attachments).toHaveLength(9);
    const uniquePts9 = new Set(hub9.attachments.map((a) => `${a.point.x},${a.point.y}`));
    expect(uniquePts9.size).toBe(9);
    expect(res9.clearanceReport.unresolvedRouteCount).toBe(0);

    const g12 = getPrototypeFixture('star_k1_12').build({ board: 'B1' });
    expect(g12.vertices).toHaveLength(13);
    expect(g12.edges).toHaveLength(12);
    const res12 = computeExperimentalOctilinearNetwork(g12, { envelope: 'W2', board: 'B1' });
    const hub12 = res12.perimetersByVertexId.get(g12.vertices[0]!.id)!;
    expect(hub12.attachments).toHaveLength(12);
    const uniquePts12 = new Set(hub12.attachments.map((a) => `${a.point.x},${a.point.y}`));
    expect(uniquePts12.size).toBe(12);
    expect(res12.clearanceReport.unresolvedRouteCount).toBe(0);
  });

  it('never emits unnecessary paved ring roads on unused perimeter sides', () => {
    const g = getPrototypeFixture('cross2').build();
    const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W2', board: 'B1' });
    for (const p of res.perimeters) {
      expect(p.activeSides).toHaveLength(1);
      const nonNullSpans = Object.values(p.sideSpans).filter((s) => s !== null);
      expect(nonNullSpans).toHaveLength(1);
    }
  });
});

describe('T1.3c Experimental Octilinear Core — Determinism & Rotation Invariance', () => {
  it('produces identical geometry across reversed/shuffled edge insertion AND permuted vertex creation orders', () => {
    const testFixtures = ['cross4', 'cross5', 'k4_square', 'k5', 'star_k1_9', 'directed_reciprocal_crossing'] as const;

    for (const fid of testFixtures) {
      const base = getPrototypeFixture(fid).build({ board: 'B1' });
      const baseRes = computeExperimentalOctilinearNetwork(base, { envelope: 'W2', board: 'B1' });
      const baseNorm = normalizeResultForDeterminism(base, baseRes);

      const nV = base.vertices.length;
      const nE = base.edges.length;
      const idV = Array.from({ length: nV }, (_, i) => i);
      const revV = [...idV].reverse();
      const shufV = [...idV].sort((a, b) => ((a * 7 + 3) % nV) - ((b * 7 + 3) % nV));
      const idE = Array.from({ length: nE }, (_, i) => i);
      const revE = [...idE].reverse();
      const shufE = [...idE].sort((a, b) => ((a * 5 + 2) % nE) - ((b * 5 + 2) % nE));

      const variants: Array<[readonly number[], readonly number[]]> = [
        [idV, revE],
        [idV, shufE],
        [revV, idE],
        [shufV, shufE],
      ];

      for (const [vOrder, eOrder] of variants) {
        const perm = rebuildGraphWithPermutedCreationOrder(base, vOrder, eOrder);
        const permRes = computeExperimentalOctilinearNetwork(perm, { envelope: 'W2', board: 'B1' });
        const permNorm = normalizeResultForDeterminism(perm, permRes);
        expect(permNorm, `Determinism mismatch on ${fid}`).toEqual(baseNorm);
      }
    }
  });

  it('keeps attachment points and route geometry 100% invariant across all 8 discrete building orientations and clears real 3D mesh bounds including timber_house', () => {
    const registry = createDefaultAssetRegistry();
    const measuredHalfExtents: number[] = [];

    for (const styleId of STARTER_BUILDING_STYLE_IDS) {
      const built = registry.buildBuilding(styleId);
      for (const deg of DISCRETE_ORIENTATIONS) {
        built.group.rotation.y = THREE.MathUtils.degToRad(deg);
        built.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(built.group);
        measuredHalfExtents.push(
          Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)),
        );
      }
    }
    const maxMeasured = Math.max(...measuredHalfExtents);
    // Verify B1/B2 lotHalfExtent strictly clears all 6 styles x 8 orientations (including timber_house overhang)
    expect(BOARD_CONFIG_SPECS.B1.lotHalfExtent).toBeGreaterThan(maxMeasured);
    expect(BOARD_CONFIG_SPECS.B3.lotHalfExtent).toBeGreaterThan(
      maxMeasured * BOARD_CONFIG_SPECS.B3.buildingScale,
    );

    const baseGraph = getPrototypeFixture('town12').build({ board: 'B1', buildingRotation: 0 });
    const baseRes = computeExperimentalOctilinearNetwork(baseGraph, { envelope: 'W2', board: 'B1' });
    const baseNorm = normalizeResultForDeterminism(baseGraph, baseRes);

    for (const deg of DISCRETE_ORIENTATIONS) {
      const rotatedGraph = getPrototypeFixture('town12').build({
        board: 'B1',
        buildingRotation: deg,
      });
      const rotRes = computeExperimentalOctilinearNetwork(rotatedGraph, {
        envelope: 'W2',
        board: 'B1',
      });
      expect(normalizeResultForDeterminism(rotatedGraph, rotRes)).toEqual(baseNorm);

      // Verify zero route segment enters any rotated building's actual mesh envelope
      for (const route of rotRes.routes) {
        if (route.status === 'unresolved_capacity') continue;
        const halfRoad = route.envelopeWidth / 2;
        for (const v of rotatedGraph.vertices) {
          for (const seg of route.segments) {
            const dCenter = pointToSegmentDistance(v.position, seg.p0, seg.p1);
            expect(dCenter).toBeGreaterThan(maxMeasured + halfRoad - 0.05);
          }
        }
      }
    }
  });
});

describe('T1.3c Experimental Octilinear Core — Crossing Zones & Geometry Verification', () => {
  it('Planar K4 produces zero crossings and zero Crossing Zones', () => {
    const g = getPrototypeFixture('planar_k4').build({ board: 'B1' });
    const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W2', board: 'B1' });
    expect(res.crossingZones).toHaveLength(0);
    expect(res.clearanceReport.pairwiseIntersectionCount).toBe(0);
    expect(res.clearanceReport.unresolvedRouteCount).toBe(0);
  });

  it('K4 Square produces exactly one 2-route at-grade Crossing Zone at (0, 0)', () => {
    const g = getPrototypeFixture('k4_square').build({ board: 'B1' });
    const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W2', board: 'B1' });
    expect(res.crossingZones).toHaveLength(1);
    expect(res.crossingZones[0]!.resolution).toBe('at_grade');
    expect(res.crossingZones[0]!.edgeIds).toHaveLength(2);
    expect(dist2D(res.crossingZones[0]!.center, { x: 0, y: 0 })).toBeLessThan(0.5);
  });

  it('near_miss creates zero Crossing Zones while keeping visible separation > 0', () => {
    const g = getPrototypeFixture('near_miss').build({ board: 'B1' });
    const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W2', board: 'B1' });
    expect(res.crossingZones).toHaveLength(0);
    expect(res.clearanceReport.minNonCrossingSeparation).not.toBeNull();
    expect(res.clearanceReport.minNonCrossingSeparation!).toBeGreaterThanOrEqual(
      res.envelope.totalWidth + res.envelope.minVisibleGap - 0.05,
    );
  });

  it('nearby_two produces two strictly separate disjoint Crossing Zones', () => {
    const g = getPrototypeFixture('nearby_two').build({ board: 'B1' });
    const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W2', board: 'B1' });
    expect(res.crossingZones).toHaveLength(2);
    expect(res.crossingZones[0]!.resolution).toBe('at_grade');
    expect(res.crossingZones[1]!.resolution).toBe('at_grade');
    const sep = dist2D(res.crossingZones[0]!.center, res.crossingZones[1]!.center);
    expect(sep).toBeGreaterThanOrEqual(3.0);
  });

  it('cross2, cross3, cross4 produce compact at-grade Crossing Zones with 2, 3, and 4 axes respectively', () => {
    for (const [id, count] of [
      ['cross2', 2],
      ['cross3', 3],
      ['cross4', 4],
    ] as const) {
      const g = getPrototypeFixture(id).build({ board: 'B1' });
      const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W2', board: 'B1' });
      expect(res.crossingZones, `${id} zone count`).toHaveLength(1);
      expect(res.crossingZones[0]!.resolution).toBe('at_grade');
      expect(res.crossingZones[0]!.edgeIds).toHaveLength(count);
      expect(res.crossingZones[0]!.axes).toHaveLength(count);
    }
  });

  it('cross5 and congested_fallback deterministically trigger explicit overpass fallback with zero heading change inside crossings', () => {
    for (const id of ['cross5', 'congested_fallback'] as const) {
      const g = getPrototypeFixture(id).build({ board: 'B1' });
      const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W2', board: 'B1' });
      expect(res.clearanceReport.unresolvedRouteCount, `${id} unresolved`).toBe(0);
      const hasOverpass =
        res.crossingZones.some((z) => z.resolution === 'overpass_fallback') ||
        res.routes.some((r) => r.status === 'grade_separated');
      expect(hasOverpass, `${id} should trigger overpass fallback`).toBe(true);

      // Verify no route changes heading at an intersection point
      for (const zone of res.crossingZones) {
        for (const inter of zone.intersections) {
          for (const eid of inter.edgeIds) {
            const route = res.routesByEdgeId.get(eid)!;
            const interiorCorners = route.waypoints.slice(1, -1);
            for (const corner of interiorCorners) {
              expect(
                dist2D(corner, inter.point),
                `${id} route ${eid} turned at crossing ${inter.point.x},${inter.point.y}`,
              ).toBeGreaterThan(0.2);
            }
          }
        }
      }
    }
  });

  it('reports honest metric clearances across W1/W2/W3 and B1/B2/B3', () => {
    const envelopes: EnvelopePreset[] = ['W1', 'W2', 'W3'];
    const boards: BoardPreset[] = ['B1', 'B2', 'B3'];
    const g = getPrototypeFixture('k5').build({ board: 'B1' });

    for (const env of envelopes) {
      for (const brd of boards) {
        const res = computeExperimentalOctilinearNetwork(g, { envelope: env, board: brd });
        const rep = res.clearanceReport;
        expect(rep.latticeStep).toBe(0.5);
        expect(rep.effectiveOrthogonalGap).toBeGreaterThanOrEqual(0.08 - 1e-6);
        expect(rep.effectiveDiagonalGap).toBeGreaterThanOrEqual(0.08 - 1e-6);
        expect(rep.buildingClearanceMargin).toBeGreaterThan(0);
      }
    }
  });
});
