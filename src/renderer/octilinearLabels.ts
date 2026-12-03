import type { GraphData, Point2D } from '../core/graph/index.ts';
import {
  comparePoints,
  dist2D,
  findOverpassGroundCrossings,
  pointToSegmentDistance,
  type OctilinearNetworkResult,
  type OctilinearRoute,
} from '../core/routing/index.ts';
import { estimateSignPlaqueWidth, formatEdgeLabel } from './roads.ts';

export interface ProductionSignpostPlacement {
  readonly edgeId: string;
  readonly label: string;
  readonly plaqueWidth: number;
  readonly x: number;
  readonly z: number;
}

export interface ProductionLabelPlan {
  readonly signposts: readonly ProductionSignpostPlacement[];
  readonly unplacedEdgeIds: readonly string[];
}

export interface PlaqueBox {
  readonly x: number;
  readonly z: number;
  readonly hx: number;
  readonly hz: number;
}

export function plaqueHalfExtents(plaqueWidth: number): { readonly hx: number; readonly hz: number } {
  return {
    hx: (plaqueWidth * 0.88) / 2 + 0.14,
    hz: 0.47,
  };
}

export function plaquesOverlap(a: PlaqueBox, b: PlaqueBox): boolean {
  return Math.abs(a.x - b.x) < a.hx + b.hx && Math.abs(a.z - b.z) < a.hz + b.hz;
}

export function boxIntersectsCircle(
  x: number,
  z: number,
  hx: number,
  hz: number,
  cx: number,
  cz: number,
  radius: number,
): boolean {
  const dx = Math.max(0, Math.abs(cx - x) - hx);
  const dy = Math.max(0, Math.abs(cz - z) - hz);
  return dx * dx + dy * dy < radius * radius;
}

export function boxIntersectsAABB(
  x: number,
  z: number,
  hx: number,
  hz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  return x + hx > minX && x - hx < maxX && z + hz > minZ && z - hz < maxZ;
}

interface RouteSample {
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly isRamp: boolean;
  readonly distToBend: number;
  readonly distToEndpoint: number;
  readonly centerBias: number;
}

function computeRouteLength(route: OctilinearRoute): number {
  let total = 0;
  for (const s of route.segments) {
    total += dist2D(s.p0, s.p1);
  }
  return total;
}

function sampleRoutePoints(route: OctilinearRoute, step = 0.45): RouteSample[] {
  const totalLen = computeRouteLength(route);
  const out: RouteSample[] = [];
  let accum = 0;

  for (let si = 0; si < route.segments.length; si++) {
    const seg = route.segments[si]!;
    const len = dist2D(seg.p0, seg.p1);
    if (len < 0.35) {
      accum += len;
      continue;
    }
    const tx = (seg.p1.x - seg.p0.x) / len;
    const tz = (seg.p1.y - seg.p0.y) / len;
    const endTrim = len > 3.0 ? 0.3 : len > 0.9 ? 0.15 : 0;
    const usableLen = Math.max(0.05, len - endTrim * 2);
    const count = len > 0.9 ? Math.max(2, Math.floor(usableLen / step) + 1) : 1;

    for (let i = 0; i < count; i++) {
      const localD = len > 0.9 ? endTrim + (usableLen * (i + 0.5)) / count : len * 0.5;
      const globalD = accum + localD;
      const distToBend = Math.min(localD, len - localD);
      const distToEndpoint = Math.min(globalD, totalLen - globalD);
      const centerBias = totalLen > 1e-4 ? Math.abs(globalD / totalLen - 0.5) * 2 : 0;
      out.push({
        x: seg.p0.x + tx * localD,
        z: seg.p0.y + tz * localD,
        tx,
        tz,
        isRamp: Boolean(seg.isRamp),
        distToBend,
        distToEndpoint,
        centerBias,
      });
    }
    accum += len;
  }

  out.sort((a, b) => a.centerBias - b.centerBias);
  return out;
}

/**
 * Production L2 label planner:
 * Places one canonical signpost per logical edge on a clear non-crossing segment with
 * exact AABB plaque separation, zero Crossing Zone/lot intrusion, and canonical ADR-012
 * notation (`A – B | 5`, `A – B`, `A → B | 5`, `A → B`, never `A ↔ B`).
 */
export function computeProductionLabelPlacements(
  graph: GraphData,
  result: OctilinearNetworkResult,
): ProductionLabelPlan {
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const labelById = new Map(graph.vertices.map((v) => [v.id, v.label]));
  const overpassCrossings = findOverpassGroundCrossings(result.routes);
  const lotHalf = result.board.lotHalfExtent;
  const buildingScale = result.board.buildingScale;
  const halfFoot = (result.board.buildingFootprint / 2) * 1.05;

  const occlusionBoxes = graph.vertices.map((v) => ({
    minX: v.position.x - halfFoot - 0.55 * buildingScale,
    maxX: v.position.x + halfFoot + 0.15 * buildingScale,
    minZ: v.position.y - halfFoot - 2.75 * buildingScale,
    maxZ: v.position.y + halfFoot + 0.25,
  }));

  const placedSigns: PlaqueBox[] = [];
  const signposts: ProductionSignpostPlacement[] = [];
  const unplacedEdgeIds: string[] = [];

  const clearsAllSigns = (box: PlaqueBox): boolean =>
    placedSigns.every((p) => !plaquesOverlap(box, p));

  const clearsAllZones = (box: PlaqueBox, pad: number): boolean =>
    result.crossingZones.every(
      (cz) => !boxIntersectsCircle(box.x, box.z, box.hx, box.hz, cz.center.x, cz.center.y, cz.radius + pad),
    );

  const clearsAllBuildingLots = (box: PlaqueBox, halfExtent: number): boolean =>
    graph.vertices.every(
      (v) =>
        !boxIntersectsAABB(
          box.x,
          box.z,
          box.hx,
          box.hz,
          v.position.x - halfExtent,
          v.position.x + halfExtent,
          v.position.y - halfExtent,
          v.position.y + halfExtent,
        ),
    );

  const perspectiveOcclusionScore = (box: PlaqueBox): number => {
    let worstOverlap = 0;
    for (const ob of occlusionBoxes) {
      if (!boxIntersectsAABB(box.x, box.z, box.hx, box.hz, ob.minX, ob.maxX, ob.minZ, ob.maxZ)) {
        continue;
      }
      const ox = Math.min(box.x + box.hx, ob.maxX) - Math.max(box.x - box.hx, ob.minX);
      const oz = Math.min(box.z + box.hz, ob.maxZ) - Math.max(box.z - box.hz, ob.minZ);
      worstOverlap = Math.max(worstOverlap, ox * oz);
    }
    return worstOverlap === 0 ? 50 : -15 * worstOverlap;
  };

  const clearsOverpassCrossings = (box: PlaqueBox, radius: number): boolean =>
    overpassCrossings.every((pt) => !boxIntersectsCircle(box.x, box.z, box.hx, box.hz, pt.x, pt.y, radius));

  const clearsOtherRoutes = (box: PlaqueBox, ownBundleKey: string): boolean => {
    const center: Point2D = { x: box.x, y: box.z };
    for (const r of result.routes) {
      if (r.bundleKey === ownBundleKey || r.status === 'unresolved_capacity') continue;
      for (const seg of r.segments) {
        if (pointToSegmentDistance(center, seg.p0, seg.p1) < r.envelopeWidth / 2 + 0.32) {
          return false;
        }
      }
    }
    return true;
  };

  const orderedRoutes = [...result.routes].sort((a, b) => {
    const lenDiff = Math.round((computeRouteLength(a) - computeRouteLength(b)) * 1000);
    if (lenDiff !== 0) return lenDiff;
    if (a.bundleKey !== b.bundleKey) return a.bundleKey < b.bundleKey ? -1 : 1;
    const aSrc = vertexById.get(a.sourceId)?.position ?? a.sourceAttachment.point;
    const bSrc = vertexById.get(b.sourceId)?.position ?? b.sourceAttachment.point;
    return comparePoints(aSrc, bSrc);
  });

  for (const route of orderedRoutes) {
    const srcLabel = labelById.get(route.sourceId) ?? route.sourceId;
    const tgtLabel = labelById.get(route.targetId) ?? route.targetId;
    const fullLabel = formatEdgeLabel(srcLabel, tgtLabel, route.weight, {
      directed: graph.settings.directed,
      weighted: graph.settings.weighted,
      compact: false,
    });
    const plaqueWidth = estimateSignPlaqueWidth(fullLabel);
    const { hx, hz } = plaqueHalfExtents(plaqueWidth);
    const baseOffset = route.envelopeWidth / 2 + 0.42;
    const offsets = [baseOffset, baseOffset + 0.24];
    const samples = sampleRoutePoints(route);

    const findBest = (lotExtent: number): { x: number; z: number; score: number } | null => {
      let best: { x: number; z: number; score: number } | null = null;
      for (const s of samples) {
        const px = -s.tz;
        const pz = s.tx;
        const sideOrder: readonly (1 | -1)[] =
          Math.abs(s.tz) >= Math.abs(s.tx) && px < 0 ? [-1, 1] : [1, -1];

        for (let oi = 0; oi < offsets.length; oi++) {
          const offset = offsets[oi]!;
          for (const side of sideOrder) {
            const sx = s.x + px * side * offset;
            const sz = s.z + pz * side * offset;
            const box: PlaqueBox = { x: sx, z: sz, hx, hz };

            if (!clearsAllSigns(box)) continue;
            if (!clearsAllZones(box, 0.28)) continue;
            if (!clearsAllBuildingLots(box, lotExtent)) continue;

            let score = perspectiveOcclusionScore(box);
            if (clearsOverpassCrossings(box, 0.95)) score += 40;
            if (clearsOtherRoutes(box, route.bundleKey)) score += 35;
            if (clearsAllZones(box, 1.35)) score += 25;
            if (!s.isRamp && s.distToBend >= 0.65 && s.distToEndpoint >= 0.85) score += 15;
            if (oi === 0) score += 6;
            score -= s.centerBias * 2;

            if (!best || score > best.score) {
              best = { x: sx, z: sz, score };
            }
          }
        }
      }
      return best;
    };

    const picked = findBest(lotHalf) ?? findBest(Math.max(0.5, lotHalf - 0.15));
    if (!picked) {
      unplacedEdgeIds.push(route.edgeId);
      continue;
    }

    placedSigns.push({ x: picked.x, z: picked.z, hx, hz });
    signposts.push({
      edgeId: route.edgeId,
      label: fullLabel,
      plaqueWidth,
      x: picked.x,
      z: picked.z,
    });
  }

  return {
    signposts,
    unplacedEdgeIds,
  };
}
