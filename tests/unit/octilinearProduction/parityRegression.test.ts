import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  STARTER_BUILDING_STYLE_IDS,
  type GraphData,
  type Point2D,
} from '../../../src/core/graph/index.ts';
import {
  auditOverpassNetwork3DClearance,
  computeOctilinearNetwork,
  type OctilinearNetworkResult,
} from '../../../src/core/routing/index.ts';
import { createOctilinearRoadNetworkGroup } from '../../../src/renderer/octilinearRoads.ts';
import { disposeRoadGroup, resolveRoadPickFromHits, type SelectableRoadUserData } from '../../../src/renderer/roads.ts';

function buildFromPermutedIndices(
  nodes: readonly Point2D[],
  edges: readonly [number, number, number][],
  vertexOrder: readonly number[],
  edgeOrder: readonly number[],
): GraphData {
  let g = createEmptyGraph({ directed: false, weighted: true, neighborOrder: 'creation' });
  const idByOrigIdx = new Map<number, string>();
  for (const vi of vertexOrder) {
    const res = addVertex(g, {
      position: nodes[vi]!,
      buildingStyleId: STARTER_BUILDING_STYLE_IDS[vi % STARTER_BUILDING_STYLE_IDS.length],
    });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
    idByOrigIdx.set(vi, res.value.id);
  }
  for (const ei of edgeOrder) {
    const [a, b, w] = edges[ei]!;
    const res = addEdge(g, {
      sourceId: idByOrigIdx.get(a)!,
      targetId: idByOrigIdx.get(b)!,
      weight: w,
    });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
  }
  return g;
}

function networkSignature(net: OctilinearNetworkResult): string {
  const attachments = net.perimeters
    .map(
      (p) =>
        `${p.center.x},${p.center.y}:[${p.attachments
          .map((a) => `${a.bundleKey}@(${a.point.x},${a.point.y})`)
          .join(';')}]`,
    )
    .sort()
    .join('|');
  const routes = net.routes
    .map(
      (r) =>
        `${r.bundleKey}:${r.status}:[${r.waypoints.map((w) => `(${w.x},${w.y})`).join('->')}]`,
    )
    .sort()
    .join('|');
  const zones = net.crossingZones
    .map(
      (z) =>
        `${z.id}:${z.resolution}:elev=[${z.elevatedBundleKeys.join(',')}]:gnd=[${z.groundBundleKeys.join(',')}]`,
    )
    .sort()
    .join('|');
  return `${attachments}##${routes}##${zones}`;
}

describe('T1.3d Production/Prototype Parity Regression — K4 Square & Cross4', () => {
  const k4Nodes: readonly Point2D[] = [
    { x: -7, y: -7 },
    { x: 7, y: -7 },
    { x: 7, y: 7 },
    { x: -7, y: 7 },
  ];
  const k4Edges: readonly [number, number, number][] = [
    [0, 1, 3],
    [1, 2, 4],
    [2, 3, 5],
    [3, 0, 6],
    [0, 2, 8],
    [1, 3, 2],
  ];

  const cross4Nodes: readonly Point2D[] = [
    { x: -11, y: 0 },
    { x: 11, y: 0 },
    { x: 0, y: -9 },
    { x: 0, y: 9 },
    { x: -9, y: -9 },
    { x: 9, y: 9 },
    { x: 9, y: -9 },
    { x: -9, y: 9 },
  ];
  const cross4Edges: readonly [number, number, number][] = [
    [0, 1, 4],
    [2, 3, 7],
    [4, 5, 5],
    [6, 7, 3],
  ];

  it('K4 Square: routes both opposite-corner diagonals as direct 45-degree straight lines with single at-grade Crossing Zone', () => {
    const g = buildFromPermutedIndices(k4Nodes, k4Edges, [0, 1, 2, 3], [0, 1, 2, 3, 4, 5]);
    const net = computeOctilinearNetwork(g);

    expect(net.routes).toHaveLength(6);
    expect(net.crossingZones).toHaveLength(1);
    expect(net.crossingZones[0]!.resolution).toBe('at_grade');
    expect(net.crossingZones[0]!.groundBundleKeys).toHaveLength(2);

    const diag1 = net.routes.find((r) => r.bundleKey === '-7000,-7000<->7000,7000');
    const diag2 = net.routes.find((r) => r.bundleKey === '7000,-7000<->-7000,7000');
    expect(diag1).toBeDefined();
    expect(diag2).toBeDefined();
    expect(diag1!.edgeId).not.toBe(diag2!.edgeId);

    // Direct 45-degree straight diagonal: exactly 2 waypoints, |dx| === |dy|
    expect(diag1!.waypoints).toHaveLength(2);
    expect(diag2!.waypoints).toHaveLength(2);
    expect(Math.abs(diag1!.waypoints[1]!.x - diag1!.waypoints[0]!.x)).toBe(
      Math.abs(diag1!.waypoints[1]!.y - diag1!.waypoints[0]!.y),
    );
    expect(Math.abs(diag2!.waypoints[1]!.x - diag2!.waypoints[0]!.x)).toBe(
      Math.abs(diag2!.waypoints[1]!.y - diag2!.waypoints[0]!.y),
    );
  });

  it('Cross4: enforces max-3 at-grade cap with explicit overpass fallback, 3D clearance, and independent edge picking', () => {
    const g = buildFromPermutedIndices(
      cross4Nodes,
      cross4Edges,
      [0, 1, 2, 3, 4, 5, 6, 7],
      [0, 1, 2, 3],
    );
    const net = computeOctilinearNetwork(g);

    expect(net.routes).toHaveLength(4);
    expect(net.crossingZones).toHaveLength(1);
    const cz = net.crossingZones[0]!;
    expect(cz.resolution).toBe('overpass_fallback');
    expect(cz.groundBundleKeys.length).toBeLessThanOrEqual(3);
    expect(cz.groundBundleKeys).toHaveLength(3);
    expect(cz.elevatedBundleKeys).toHaveLength(1);
    expect(cz.elevatedEdgeIds).toHaveLength(1);
    expect(cz.groundEdgeIds).toHaveLength(3);
    expect(auditOverpassNetwork3DClearance(net.routes).valid).toBe(true);

    const group = createOctilinearRoadNetworkGroup(g, net);
    const names: string[] = [];
    const stripHits: Array<{ userData: Record<string, unknown>; distance: number }> = [];
    group.traverse((obj) => {
      if (obj.name) names.push(obj.name);
      const ud = obj.userData as SelectableRoadUserData | undefined;
      if (ud?.selectableKind === 'edge_strip' && ud.edgeId) {
        stripHits.push({ userData: obj.userData, distance: 5 });
      }
    });

    expect(names.some((n) => n.startsWith('overpass_deck_'))).toBe(true);
    expect(names.some((n) => n.startsWith('overpass_ramp_'))).toBe(true);

    const pickedIds = new Set(
      stripHits.map((h) => resolveRoadPickFromHits([h], null, true)?.edgeId).filter(Boolean),
    );
    expect(pickedIds.size).toBe(4);
    disposeRoadGroup(group);
  });

  it('produces identical attachments, routes, Crossing Zones, overpass ownership, and rendered geometry across vertex/edge permutations', () => {
    const k4Perms: Array<{ v: number[]; e: number[] }> = [
      { v: [0, 1, 2, 3], e: [0, 1, 2, 3, 4, 5] },
      { v: [3, 2, 1, 0], e: [5, 4, 3, 2, 1, 0] },
      { v: [2, 0, 3, 1], e: [4, 1, 5, 0, 3, 2] },
    ];
    const k4Sigs = k4Perms.map((p) =>
      networkSignature(computeOctilinearNetwork(buildFromPermutedIndices(k4Nodes, k4Edges, p.v, p.e))),
    );
    expect(k4Sigs[1]).toBe(k4Sigs[0]);
    expect(k4Sigs[2]).toBe(k4Sigs[0]);

    const c4Perms: Array<{ v: number[]; e: number[] }> = [
      { v: [0, 1, 2, 3, 4, 5, 6, 7], e: [0, 1, 2, 3] },
      { v: [7, 6, 5, 4, 3, 2, 1, 0], e: [3, 2, 1, 0] },
      { v: [4, 1, 7, 2, 0, 6, 3, 5], e: [2, 0, 3, 1] },
    ];
    const c4Sigs = c4Perms.map((p) =>
      networkSignature(
        computeOctilinearNetwork(buildFromPermutedIndices(cross4Nodes, cross4Edges, p.v, p.e)),
      ),
    );
    expect(c4Sigs[1]).toBe(c4Sigs[0]);
    expect(c4Sigs[2]).toBe(c4Sigs[0]);
  });
});
