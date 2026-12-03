import type { GraphData, Point2D } from '../../../core/graph/index.ts';
import { estimateSignPlaqueWidth, formatEdgeLabel } from '../../../renderer/roads.ts';
import {
  comparePoints,
  dist2D,
  findOverpassGroundCrossings,
  pointToSegmentDistance,
  type CrossingZone,
  type ExperimentalRoutingResult,
  type LabelStrategy,
  type OctilinearRoute,
} from '../core/index.ts';

export interface ExperimentalSignpostPlacement {
  readonly edgeId: string;
  readonly label: string;
  readonly plaqueWidth: number;
  readonly x: number;
  readonly z: number;
  readonly role: 'primary' | 'crossing_approach';
  readonly crossingZoneId?: string;
}

export interface FlushContinuationMarking {
  readonly edgeId: string;
  readonly label: string;
  readonly x: number;
  readonly z: number;
  /** World heading along segment travel direction in radians (`atan2(dx, dz)`). */
  readonly angleY: number;
  readonly crossingZoneId: string;
  readonly trackWidth: number;
}

export interface ExperimentalLabelPlan {
  readonly strategy: LabelStrategy;
  readonly signposts: readonly ExperimentalSignpostPlacement[];
  readonly continuationMarkings: readonly FlushContinuationMarking[];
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
  readonly elevated: boolean;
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
        elevated: seg.elevation === 'overpass',
        isRamp: Boolean(seg.isRamp),
        distToBend,
        distToEndpoint,
        centerBias,
      });
    }
    accum += len;
  }

  // Order middle-out so primary signs naturally favor the clear center of the road
  out.sort((a, b) => a.centerBias - b.centerBias);
  return out;
}

function findCrossingApproaches(
  route: OctilinearRoute,
  zone: CrossingZone,
  approachDistance: number,
): Array<{ readonly x: number; readonly z: number; readonly tx: number; readonly tz: number }> {
  let bestSeg = route.segments[0];
  let bestDist = Infinity;
  for (const seg of route.segments) {
    const d = pointToSegmentDistance(zone.center, seg.p0, seg.p1);
    if (d < bestDist) {
      bestDist = d;
      bestSeg = seg;
    }
  }
  if (!bestSeg) return [];

  const len = dist2D(bestSeg.p0, bestSeg.p1);
  if (len < 0.3) return [];
  const tx = (bestSeg.p1.x - bestSeg.p0.x) / len;
  const tz = (bestSeg.p1.y - bestSeg.p0.y) / len;
  const proj = (zone.center.x - bestSeg.p0.x) * tx + (zone.center.y - bestSeg.p0.y) * tz;

  const approaches: Array<{ x: number; z: number; tx: number; tz: number }> = [];
  const dBefore = proj - approachDistance;
  const dAfter = proj + approachDistance;

  if (dBefore >= 0.25 && dBefore <= len - 0.25) {
    approaches.push({
      x: bestSeg.p0.x + tx * dBefore,
      z: bestSeg.p0.y + tz * dBefore,
      tx,
      tz,
    });
  }
  if (dAfter >= 0.25 && dAfter <= len - 0.25) {
    approaches.push({
      x: bestSeg.p0.x + tx * dAfter,
      z: bestSeg.p0.y + tz * dAfter,
      tx,
      tz,
    });
  }
  return approaches;
}

/**
 * Pure deterministic label planner supporting L1, L2, and L3 with strict ADR-012 canonical notation:
 * - Undirected weighted: `A – B | 5`
 * - Undirected unweighted: `A – B`
 * - Directed weighted: `A → B | 5`
 * - Directed unweighted: `A → B`
 * Never emits `A ↔ B`.
 */
export function computeExperimentalLabelPlacements(
  graph: GraphData,
  result: ExperimentalRoutingResult,
  strategy: LabelStrategy,
): ExperimentalLabelPlan {
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const labelById = new Map(graph.vertices.map((v) => [v.id, v.label]));
  const zoneById = new Map(result.crossingZones.map((z) => [z.id, z]));
  const overpassCrossings = findOverpassGroundCrossings(result.routes);
  const lotHalf = result.board.lotHalfExtent;
  const buildingScale = result.board.buildingScale;
  const halfFoot = (result.board.buildingFootprint / 2) * 1.05;

  // Perspective camera (azimuth 14.4 deg, elevation 48.8 deg) projects tall building roofs slightly north-west
  const occlusionBoxes = graph.vertices.map((v) => ({
    minX: v.position.x - halfFoot - 0.55 * buildingScale,
    maxX: v.position.x + halfFoot + 0.15 * buildingScale,
    minZ: v.position.y - halfFoot - 2.75 * buildingScale,
    maxZ: v.position.y + halfFoot + 0.25,
  }));

  const placedSigns: PlaqueBox[] = [];
  const signposts: ExperimentalSignpostPlacement[] = [];
  const continuationMarkings: FlushContinuationMarking[] = [];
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

  const placePrimaryL2OrL3Sign = (
    route: OctilinearRoute,
    samples: readonly RouteSample[],
    label: string,
    plaqueWidth: number,
  ): boolean => {
    const { hx, hz } = plaqueHalfExtents(plaqueWidth);
    const baseOffset = route.envelopeWidth / 2 + 0.42;
    const offsets = [baseOffset, baseOffset + 0.24];

    const findBest = (lotExtent: number): { x: number; z: number; score: number } | null => {
      let best: { x: number; z: number; score: number } | null = null;
      for (const s of samples) {
        const px = -s.tz;
        const pz = s.tx;
        // Prefer east (+X) side first for N-S roads to stay out of NW building roof shadows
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
      return false;
    }

    placedSigns.push({ x: picked.x, z: picked.z, hx, hz });
    signposts.push({
      edgeId: route.edgeId,
      label,
      plaqueWidth,
      x: picked.x,
      z: picked.z,
      role: 'primary',
    });
    return true;
  };

  const placeApproachSignL1 = (
    candidates: ReadonlyArray<{ readonly x: number; readonly z: number; readonly tx: number; readonly tz: number }>,
    edgeId: string,
    label: string,
    plaqueWidth: number,
    curbOffset: number,
    role: 'primary' | 'crossing_approach',
    crossingZoneId?: string,
  ): void => {
    const { hx, hz } = plaqueHalfExtents(plaqueWidth);
    let best: { x: number; z: number; score: number } | null = null;
    for (const c of candidates) {
      const px = -c.tz;
      const pz = c.tx;
      for (const side of [1, -1] as const) {
        const sx = c.x + px * side * curbOffset;
        const sz = c.z + pz * side * curbOffset;
        const box: PlaqueBox = { x: sx, z: sz, hx, hz };
        const bClear = clearsAllBuildingLots(box, lotHalf);
        const zClear = clearsAllZones(box, 0.25);
        const sClear = clearsAllSigns(box);
        const score = (bClear ? 4 : 0) + (zClear ? 3 : 0) + (sClear ? 2 : 0);
        if (!best || score > best.score) {
          best = { x: sx, z: sz, score };
        }
        if (score === 9) break;
      }
      if (best && best.score === 9) break;
    }
    if (best) {
      placedSigns.push({ x: best.x, z: best.z, hx, hz });
      signposts.push({
        edgeId,
        label,
        plaqueWidth,
        x: best.x,
        z: best.z,
        role,
        crossingZoneId,
      });
    }
  };

  // Sort routes deterministically (most-constrained / shortest first, coordinate tie-break)
  // so plaque placement is 100% independent of edge/vertex insertion order.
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
    const compactEndpointLabel = formatEdgeLabel(srcLabel, tgtLabel, route.weight, {
      directed: graph.settings.directed,
      weighted: false,
      compact: false,
    });
    const plaqueWidth = estimateSignPlaqueWidth(fullLabel);
    const curbOffset = route.envelopeWidth / 2 + 0.42;
    const samples = sampleRoutePoints(route);

    if (strategy === 'L1') {
      if (route.crossingZoneIds.length === 0) {
        placeApproachSignL1(samples, route.edgeId, fullLabel, plaqueWidth, curbOffset, 'primary');
      } else {
        for (const zid of route.crossingZoneIds) {
          const zone = zoneById.get(zid);
          if (!zone) continue;
          const approaches = findCrossingApproaches(route, zone, zone.radius + 0.95);
          if (approaches.length === 0) {
            placeApproachSignL1(samples, route.edgeId, fullLabel, plaqueWidth, curbOffset, 'crossing_approach', zid);
          } else {
            for (const app of approaches) {
              placeApproachSignL1([app], route.edgeId, fullLabel, plaqueWidth, curbOffset, 'crossing_approach', zid);
            }
          }
        }
      }
    } else if (strategy === 'L2') {
      placePrimaryL2OrL3Sign(route, samples, fullLabel, plaqueWidth);
    } else {
      placePrimaryL2OrL3Sign(route, samples, fullLabel, plaqueWidth);

      for (const zid of route.crossingZoneIds) {
        const zone = zoneById.get(zid);
        if (!zone) continue;
        const approaches = findCrossingApproaches(route, zone, zone.radius + 0.65);
        for (const app of approaches) {
          const rx = -app.tz * route.laneOffset;
          const rz = app.tx * route.laneOffset;
          const angleY = Math.atan2(app.tx, app.tz);
          continuationMarkings.push({
            edgeId: route.edgeId,
            label: compactEndpointLabel,
            x: app.x + rx,
            z: app.z + rz,
            angleY,
            crossingZoneId: zid,
            trackWidth: route.asphaltWidth,
          });
        }
      }
    }
  }

  return {
    strategy,
    signposts,
    continuationMarkings,
    unplacedEdgeIds,
  };
}
