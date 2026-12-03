import type { GraphData, Vertex } from '../../../core/graph/index.ts';
import { estimateSignPlaqueWidth, formatEdgeLabel } from '../../../renderer/roads.ts';
import {
  dist2D,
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
}

function isNearAnyBuilding(x: number, z: number, vertices: readonly Vertex[], clearance: number): boolean {
  for (const v of vertices) {
    if (Math.abs(x - v.position.x) < clearance && Math.abs(z - v.position.y) < clearance) {
      return true;
    }
  }
  return false;
}

function isInsideAnyCrossingZone(x: number, z: number, zones: readonly CrossingZone[], pad = 0.25): boolean {
  for (const cz of zones) {
    if (dist2D({ x, y: z }, cz.center) <= cz.radius + pad) {
      return true;
    }
  }
  return false;
}

function sampleRoutePoints(
  route: OctilinearRoute,
  step = 0.85,
): Array<{ readonly x: number; readonly z: number; readonly tx: number; readonly tz: number; readonly elevated: boolean }> {
  const out: Array<{ x: number; z: number; tx: number; tz: number; elevated: boolean }> = [];
  for (const seg of route.segments) {
    const len = dist2D(seg.p0, seg.p1);
    if (len < 0.2) continue;
    const tx = (seg.p1.x - seg.p0.x) / len;
    const tz = (seg.p1.y - seg.p0.y) / len;
    const count = Math.max(1, Math.floor(len / step));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      out.push({
        x: seg.p0.x + (seg.p1.x - seg.p0.x) * t,
        z: seg.p0.y + (seg.p1.y - seg.p0.y) * t,
        tx,
        tz,
        elevated: seg.elevation === 'overpass',
      });
    }
  }
  // Order middle-out so primary signs naturally favor the clear center of the road
  const mid = Math.floor(out.length / 2);
  const ordered: typeof out = [];
  for (let d = 0; d < out.length; d++) {
    if (mid + d < out.length) ordered.push(out[mid + d]!);
    if (d > 0 && mid - d >= 0) ordered.push(out[mid - d]!);
  }
  return ordered;
}

function findCrossingApproaches(
  route: OctilinearRoute,
  zone: CrossingZone,
  approachDistance: number,
): Array<{ readonly x: number; readonly z: number; readonly tx: number; readonly tz: number }> {
  // Find the segment of `route` passing closest to `zone.center`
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
  const labelById = new Map(graph.vertices.map((v) => [v.id, v.label]));
  const zoneById = new Map(result.crossingZones.map((z) => [z.id, z]));
  const buildingClearance = result.board.lotHalfExtent + 0.55;
  const placedSigns: Array<{ x: number; z: number; width: number }> = [];
  const signposts: ExperimentalSignpostPlacement[] = [];
  const continuationMarkings: FlushContinuationMarking[] = [];

  const placeSignNear = (
    candidates: ReadonlyArray<{ readonly x: number; readonly z: number; readonly tx: number; readonly tz: number }>,
    edgeId: string,
    label: string,
    plaqueWidth: number,
    curbOffset: number,
    preferredSide: 1 | -1,
    role: 'primary' | 'crossing_approach',
    crossingZoneId?: string,
  ): void => {
    const sides: readonly (1 | -1)[] = preferredSide > 0 ? [1, -1] : [-1, 1];
    let best: { x: number; z: number; score: number } | null = null;

    for (const c of candidates) {
      // Perpendicular normal pointing to the right of travel direction
      const px = -c.tz;
      const pz = c.tx;

      for (const side of sides) {
        const sx = c.x + px * side * curbOffset;
        const sz = c.z + pz * side * curbOffset;
        const bClear = !isNearAnyBuilding(sx, sz, graph.vertices, buildingClearance);
        const zClear = !isInsideAnyCrossingZone(sx, sz, result.crossingZones, 0.25);
        const sClear = placedSigns.every((p) => {
          const minSep = Math.max(1.15, (plaqueWidth + p.width) / 2 + 0.2);
          return Math.hypot(sx - p.x, sz - p.z) >= minSep;
        });
        const score = (bClear ? 4 : 0) + (zClear ? 3 : 0) + (sClear ? 2 : 0);
        if (!best || score > best.score) {
          best = { x: sx, z: sz, score };
        }
        if (score === 9) break;
      }
      if (best && best.score === 9) break;
    }

    if (best) {
      placedSigns.push({ x: best.x, z: best.z, width: plaqueWidth });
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

  for (const route of result.routes) {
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
    const preferredSide: 1 | -1 = route.isReciprocal ? 1 : 1;

    const samples = sampleRoutePoints(route);

    if (strategy === 'L1') {
      // L1: Matching canonical labels on BOTH entry & exit approaches of every crossing
      if (route.crossingZoneIds.length === 0) {
        placeSignNear(samples, route.edgeId, fullLabel, plaqueWidth, curbOffset, preferredSide, 'primary');
      } else {
        for (const zid of route.crossingZoneIds) {
          const zone = zoneById.get(zid);
          if (!zone) continue;
          const approaches = findCrossingApproaches(route, zone, zone.radius + 0.95);
          if (approaches.length === 0) {
            placeSignNear(samples, route.edgeId, fullLabel, plaqueWidth, curbOffset, preferredSide, 'crossing_approach', zid);
          } else {
            for (const app of approaches) {
              placeSignNear([app], route.edgeId, fullLabel, plaqueWidth, curbOffset, preferredSide, 'crossing_approach', zid);
            }
          }
        }
      }
    } else if (strategy === 'L2') {
      // L2: Exactly ONE canonical signpost per edge on a clear non-crossing open arm
      const farClearSamples = samples.filter(
        (s) => !isInsideAnyCrossingZone(s.x, s.z, result.crossingZones, 2.2),
      );
      const midClearSamples =
        farClearSamples.length > 0
          ? farClearSamples
          : samples.filter((s) => !isInsideAnyCrossingZone(s.x, s.z, result.crossingZones, 1.1));
      const clearSamples =
        midClearSamples.length > 0
          ? midClearSamples
          : samples.filter((s) => !isInsideAnyCrossingZone(s.x, s.z, result.crossingZones, 0.55));
      placeSignNear(
        clearSamples.length > 0 ? clearSamples : samples,
        route.edgeId,
        fullLabel,
        plaqueWidth,
        curbOffset,
        preferredSide,
        'primary',
      );
    } else {
      // L3: One primary canonical signpost per edge + flush pavement/curb continuation markings near crossings
      const farClearSamples = samples.filter(
        (s) => !isInsideAnyCrossingZone(s.x, s.z, result.crossingZones, 2.2),
      );
      const midClearSamples =
        farClearSamples.length > 0
          ? farClearSamples
          : samples.filter((s) => !isInsideAnyCrossingZone(s.x, s.z, result.crossingZones, 1.1));
      const clearSamples =
        midClearSamples.length > 0
          ? midClearSamples
          : samples.filter((s) => !isInsideAnyCrossingZone(s.x, s.z, result.crossingZones, 0.55));
      placeSignNear(
        clearSamples.length > 0 ? clearSamples : samples,
        route.edgeId,
        fullLabel,
        plaqueWidth,
        curbOffset,
        preferredSide,
        'primary',
      );

      for (const zid of route.crossingZoneIds) {
        const zone = zoneById.get(zid);
        if (!zone) continue;
        const approaches = findCrossingApproaches(route, zone, zone.radius + 0.65);
        for (const app of approaches) {
          // Shift onto the edge's own lane if reciprocal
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
  };
}
