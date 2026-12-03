import type { Point2D } from '../../../core/graph/index.ts';
import {
  classifySegmentAxis,
  comparePoints,
  dist2D,
  intersectSegmentsStrict,
  pointKey,
  pointToSegmentDistance,
  segmentToSegmentDistance,
} from './geometry.ts';
import type {
  CrossingIntersectionPoint,
  CrossingZone,
  OctilinearAxis,
  OctilinearRoute,
  OctilinearSegment,
  RoadEnvelopeSpec,
} from './types.ts';

export const MAX_AT_GRADE_CROSSING_BUNDLES = 3;
export const MAX_AT_GRADE_CLUSTER_SPAN = 1.6;
export const OVERPASS_RAMP_LENGTH = 1.0;
export const OVERPASS_DECK_MARGIN = 0.65;
export const MAX_OVERPASS_LEVELS = 2;
export const OVERPASS_DECK_BASE_Y = 0.66;
export const OVERPASS_DECK_THICK = 0.14;
export const OVERPASS_LEVEL_STEP_Y = 0.78;
export const OVERPASS_PARAPET_HEIGHT = 0.13;
export const OVERPASS_CAP_HEIGHT = 0.025;
export const OVERPASS_FASCIA_EXTRA_HALF_WIDTH = 0.03;
export const OVERPASS_HORIZONTAL_CLEARANCE = 0.08;
export const OVERPASS_VERTICAL_CLEARANCE = 0.3;
export const OVERPASS_GROUND_CURB_TOP_Y = 0.086;

export function getOverpassDeckCenterY(elevationLevel = 1): number {
  return OVERPASS_DECK_BASE_Y + (Math.max(1, elevationLevel) - 1) * OVERPASS_LEVEL_STEP_Y;
}

export function getOverpassSegmentYRangeAt(
  seg: OctilinearSegment,
  t: number,
): { readonly yBot: number; readonly yTop: number } {
  const level = seg.elevationLevel ?? 1;
  const deckCenter = getOverpassDeckCenterY(level);
  const deckBot = deckCenter - OVERPASS_DECK_THICK / 2;
  const deckTop = deckCenter + OVERPASS_DECK_THICK / 2;
  const capTop = deckTop + OVERPASS_PARAPET_HEIGHT + OVERPASS_CAP_HEIGHT;
  if (!seg.isRamp) {
    return { yBot: deckBot, yTop: capTop };
  }
  const climbing = (seg.rampToY ?? 1) > (seg.rampFromY ?? 0);
  const groundTop = OVERPASS_GROUND_CURB_TOP_Y + OVERPASS_CAP_HEIGHT;
  const yTop0 = climbing ? groundTop : capTop;
  const yTop1 = climbing ? capTop : groundTop;
  const clampedT = Math.max(0, Math.min(1, t));
  return { yBot: 0, yTop: yTop0 + (yTop1 - yTop0) * clampedT };
}

export interface Overpass3DClearanceResult {
  readonly collides: boolean;
  readonly horizontalDistance: number;
  readonly verticalGap: number;
}

export function checkOverpassSegments3DClearance(
  segA: OctilinearSegment,
  widthA: number,
  segB: OctilinearSegment,
  widthB: number,
): Overpass3DClearanceResult {
  const reqHorizCenterDist =
    widthA / 2 +
    OVERPASS_FASCIA_EXTRA_HALF_WIDTH +
    widthB / 2 +
    OVERPASS_FASCIA_EXTRA_HALF_WIDTH +
    OVERPASS_HORIZONTAL_CLEARANCE;
  const d2D = segmentToSegmentDistance(segA.p0, segA.p1, segB.p0, segB.p1);
  if (d2D >= reqHorizCenterDist - 1e-5) {
    return { collides: false, horizontalDistance: d2D, verticalGap: Infinity };
  }

  if (!segA.isRamp && !segB.isRamp) {
    const rA = getOverpassSegmentYRangeAt(segA, 0.5);
    const rB = getOverpassSegmentYRangeAt(segB, 0.5);
    const vGap = Math.max(rA.yBot - rB.yTop, rB.yBot - rA.yTop);
    return {
      collides: vGap < OVERPASS_VERTICAL_CLEARANCE - 1e-5,
      horizontalDistance: d2D,
      verticalGap: vGap,
    };
  }

  const samples = 20;
  const samplePairs: Array<[number, number]> = [];
  const hit = intersectSegmentsStrict(segA.p0, segA.p1, segB.p0, segB.p1, -1e-4);
  if (hit) {
    samplePairs.push([hit.t, hit.u]);
  }
  for (let i = 0; i <= samples; i++) {
    const ta = i / samples;
    for (let j = 0; j <= samples; j++) {
      samplePairs.push([ta, j / samples]);
    }
  }

  let minVGap = Infinity;
  for (const [ta, tb] of samplePairs) {
    const pa: Point2D = {
      x: segA.p0.x + (segA.p1.x - segA.p0.x) * ta,
      y: segA.p0.y + (segA.p1.y - segA.p0.y) * ta,
    };
    const pb: Point2D = {
      x: segB.p0.x + (segB.p1.x - segB.p0.x) * tb,
      y: segB.p0.y + (segB.p1.y - segB.p0.y) * tb,
    };
    if (dist2D(pa, pb) < reqHorizCenterDist - 1e-5) {
      const rA = getOverpassSegmentYRangeAt(segA, ta);
      const rB = getOverpassSegmentYRangeAt(segB, tb);
      const vGap = Math.max(rA.yBot - rB.yTop, rB.yBot - rA.yTop);
      if (vGap < minVGap) minVGap = vGap;
      if (vGap < OVERPASS_VERTICAL_CLEARANCE - 1e-5) {
        return { collides: true, horizontalDistance: d2D, verticalGap: vGap };
      }
    }
  }

  return { collides: false, horizontalDistance: d2D, verticalGap: minVGap };
}

export interface Overpass3DClearanceAudit {
  readonly valid: boolean;
  readonly collisions: ReadonlyArray<{
    readonly bundleA: string;
    readonly bundleB: string;
    readonly reason: string;
    readonly horizontalDistance: number;
    readonly verticalGap: number;
  }>;
}

export function auditOverpassNetwork3DClearance(
  routes: readonly OctilinearRoute[],
): Overpass3DClearanceAudit {
  const overSegs: Array<{ readonly bundleKey: string; readonly seg: OctilinearSegment; readonly width: number }> = [];
  const groundSegs: Array<{ readonly bundleKey: string; readonly seg: OctilinearSegment }> = [];
  const seenBundles = new Set<string>();

  for (const r of routes) {
    if (r.status === 'unresolved_capacity') continue;
    if (seenBundles.has(r.bundleKey)) continue;
    seenBundles.add(r.bundleKey);
    for (const s of r.segments) {
      if (s.elevation === 'overpass') {
        overSegs.push({ bundleKey: r.bundleKey, seg: s, width: r.envelopeWidth });
      } else {
        groundSegs.push({ bundleKey: r.bundleKey, seg: s });
      }
    }
  }

  const collisions: Array<{
    readonly bundleA: string;
    readonly bundleB: string;
    readonly reason: string;
    readonly horizontalDistance: number;
    readonly verticalGap: number;
  }> = [];

  for (let i = 0; i < overSegs.length; i++) {
    const a = overSegs[i]!;
    for (let j = i + 1; j < overSegs.length; j++) {
      const b = overSegs[j]!;
      if (a.bundleKey === b.bundleKey) continue;
      const res = checkOverpassSegments3DClearance(a.seg, a.width, b.seg, b.width);
      if (res.collides) {
        collisions.push({
          bundleA: a.bundleKey,
          bundleB: b.bundleKey,
          reason: `Overpass 3D clearance violation (d2D=${res.horizontalDistance.toFixed(3)}, vGap=${res.verticalGap.toFixed(3)})`,
          horizontalDistance: res.horizontalDistance,
          verticalGap: res.verticalGap,
        });
      }
    }
    if (a.seg.isRamp) {
      for (const g of groundSegs) {
        if (g.bundleKey === a.bundleKey) continue;
        if (intersectSegmentsStrict(a.seg.p0, a.seg.p1, g.seg.p0, g.seg.p1, -1e-4)) {
          collisions.push({
            bundleA: a.bundleKey,
            bundleB: g.bundleKey,
            reason: 'Overpass ramp embankment intersects distinct ground road segment',
            horizontalDistance: 0,
            verticalGap: 0,
          });
        }
      }
    }
  }

  return { valid: collisions.length === 0, collisions };
}

export interface RawRoutedBundle {
  readonly bundleKey: string;
  readonly edgeIds: readonly string[];
  readonly waypoints: readonly Point2D[];
  readonly elevation: 'ground' | 'overpass';
  readonly envelopeWidth: number;
}

interface IndexedSegment {
  readonly bundleKey: string;
  readonly edgeIds: readonly string[];
  readonly segIndex: number;
  readonly p0: Point2D;
  readonly p1: Point2D;
  readonly axis: OctilinearAxis;
}

interface RawPairIntersection {
  readonly point: Point2D;
  readonly bundleA: string;
  readonly bundleB: string;
  readonly edgeIdsA: readonly string[];
  readonly edgeIdsB: readonly string[];
  readonly axisA: OctilinearAxis;
  readonly axisB: OctilinearAxis;
}

function buildZoneId(center: Point2D): string {
  return `cz_${Math.round(center.x * 100)}_${Math.round(center.y * 100)}`;
}

/**
 * Measure exact minimum non-crossing separation between distinct non-reciprocal ground bundles
 * (used for `near_miss` verification and `ClearanceReport`).
 */
export function computeMinNonCrossingSeparation(
  bundles: readonly RawRoutedBundle[],
): number | null {
  const ground = bundles.filter((b) => b.elevation === 'ground' && b.waypoints.length >= 2);
  let minDist = Infinity;

  for (let i = 0; i < ground.length; i++) {
    const a = ground[i]!;
    for (let j = i + 1; j < ground.length; j++) {
      const b = ground[j]!;
      let intersects = false;
      let pairMin = Infinity;

      for (let sa = 0; sa < a.waypoints.length - 1; sa++) {
        const a0 = a.waypoints[sa]!;
        const a1 = a.waypoints[sa + 1]!;
        for (let sb = 0; sb < b.waypoints.length - 1; sb++) {
          const b0 = b.waypoints[sb]!;
          const b1 = b.waypoints[sb + 1]!;
          if (intersectSegmentsStrict(a0, a1, b0, b1, -1e-4)) {
            intersects = true;
            break;
          }
          const d = Math.min(
            pointToSegmentDistance(a0, b0, b1),
            pointToSegmentDistance(a1, b0, b1),
            pointToSegmentDistance(b0, a0, a1),
            pointToSegmentDistance(b1, a0, a1),
          );
          if (d < pairMin) pairMin = d;
        }
        if (intersects) break;
      }

      if (!intersects && pairMin < minDist) {
        minDist = pairMin;
      }
    }
  }

  return Number.isFinite(minDist) ? Number(minDist.toFixed(4)) : null;
}

export interface OverpassSpanClearanceObstacles {
  readonly lowerOverpassSpans?: ReadonlyArray<{
    readonly p0: Point2D;
    readonly p1: Point2D;
    readonly width: number;
  }>;
  readonly groundSegments?: ReadonlyArray<{
    readonly bundleKey: string;
    readonly p0: Point2D;
    readonly p1: Point2D;
  }>;
  readonly ownBundleKey?: string;
  readonly ownWidth?: number;
}

/**
 * Build elevation-aware segments for a route whose bundle has one or more overpass crossing intervals.
 */
export function buildSegmentsWithOverpassSpans(
  waypoints: readonly Point2D[],
  baseElevation: 'ground' | 'overpass',
  elevatedPoints: readonly Point2D[],
  elevationLevel = 1,
  clearanceObstacles?: OverpassSpanClearanceObstacles,
): OctilinearSegment[] {
  if (waypoints.length < 2) return [];

  const levelRampLen = OVERPASS_RAMP_LENGTH + (Math.max(1, elevationLevel) - 1) * 0.4;

  // Full-route elevated (from router Pass 3 horizontal saturation): add entry/exit ramps on first/last long segment
  if (baseElevation === 'overpass') {
    const segs: OctilinearSegment[] = [];
    for (let i = 0; i < waypoints.length - 1; i++) {
      const p0 = waypoints[i]!;
      const p1 = waypoints[i + 1]!;
      const len = dist2D(p0, p1);
      if (len <= 1e-5) continue;
      const axis = classifySegmentAxis(p0, p1);
      const ux = (p1.x - p0.x) / len;
      const uy = (p1.y - p0.y) / len;
      const isFirst = i === 0;
      const isLast = i === waypoints.length - 2;
      const rampLen = Math.min(levelRampLen, len * (isFirst && isLast ? 0.25 : 0.4));

      let cur = p0;
      if (isFirst && rampLen > 0.15) {
        const rampEnd = { x: p0.x + ux * rampLen, y: p0.y + uy * rampLen };
        segs.push({
          p0: cur,
          p1: rampEnd,
          axis,
          elevation: 'overpass',
          elevationLevel,
          isRamp: true,
          rampFromY: 0,
          rampToY: 1,
        });
        cur = rampEnd;
      }
      if (isLast && rampLen > 0.15) {
        const rampStart = { x: p1.x - ux * rampLen, y: p1.y - uy * rampLen };
        if (dist2D(cur, rampStart) > 1e-4) {
          segs.push({ p0: cur, p1: rampStart, axis, elevation: 'overpass', elevationLevel });
        }
        segs.push({
          p0: rampStart,
          p1,
          axis,
          elevation: 'overpass',
          elevationLevel,
          isRamp: true,
          rampFromY: 1,
          rampToY: 0,
        });
      } else if (dist2D(cur, p1) > 1e-4) {
        segs.push({ p0: cur, p1, axis, elevation: 'overpass', elevationLevel });
      }
    }
    return segs;
  }

  if (elevatedPoints.length === 0) {
    const segs: OctilinearSegment[] = [];
    for (let i = 0; i < waypoints.length - 1; i++) {
      const p0 = waypoints[i]!;
      const p1 = waypoints[i + 1]!;
      if (dist2D(p0, p1) <= 1e-5) continue;
      segs.push({ p0, p1, axis: classifySegmentAxis(p0, p1), elevation: 'ground' });
    }
    return segs;
  }

  const mergeIntervals = (intervals: Array<[number, number]>): Array<[number, number]> => {
    if (intervals.length === 0) return [];
    const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
    const out: Array<[number, number]> = [[sorted[0]![0], sorted[0]![1]]];
    for (let k = 1; k < sorted.length; k++) {
      const prev = out[out.length - 1]!;
      const curr = sorted[k]!;
      if (curr[0] <= prev[1] + levelRampLen * 2 + 0.25) {
        prev[1] = Math.max(prev[1], curr[1]);
      } else {
        out.push([curr[0], curr[1]]);
      }
    }
    return out;
  };

  // Project each elevated crossing point onto its matching straight segment and split cleanly into
  // ground -> up-ramp -> elevated deck -> down-ramp -> ground
  const segs: OctilinearSegment[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const p0 = waypoints[i]!;
    const p1 = waypoints[i + 1]!;
    const len = dist2D(p0, p1);
    if (len <= 1e-5) continue;
    const axis = classifySegmentAxis(p0, p1);
    const ux = (p1.x - p0.x) / len;
    const uy = (p1.y - p0.y) / len;

    // Collect merged elevated intervals [d0, d1] along this segment
    const rawIntervals: Array<[number, number]> = [];
    for (const ep of elevatedPoints) {
      if (pointToSegmentDistance(ep, p0, p1) > 0.12) continue;
      const proj = (ep.x - p0.x) * ux + (ep.y - p0.y) * uy;
      if (proj < -0.05 || proj > len + 0.05) continue;
      const deckLo = Math.max(0.15, proj - OVERPASS_DECK_MARGIN);
      const deckHi = Math.min(len - 0.15, proj + OVERPASS_DECK_MARGIN);
      if (deckHi > deckLo + 0.05) {
        rawIntervals.push([deckLo, deckHi]);
      }
    }

    if (rawIntervals.length === 0) {
      segs.push({ p0, p1, axis, elevation: 'ground' });
      continue;
    }

    let merged = mergeIntervals(rawIntervals);

    // Ensure upper-level decks clear lower overpass envelopes so ramps never descend onto lower decks
    if (clearanceObstacles?.lowerOverpassSpans?.length) {
      const ownWidth = clearanceObstacles.ownWidth ?? 0.6;
      const expanded = [...merged];
      for (const lo of clearanceObstacles.lowerOverpassSpans) {
        const hit = intersectSegmentsStrict(p0, p1, lo.p0, lo.p1, -1e-4);
        if (!hit) continue;
        const proj = hit.t * len;
        const loLen = dist2D(lo.p0, lo.p1);
        if (loLen <= 1e-5) continue;
        const lox = (lo.p1.x - lo.p0.x) / loLen;
        const loy = (lo.p1.y - lo.p0.y) / loLen;
        const sinAngle = Math.abs(ux * loy - uy * lox);
        const reqHoriz =
          ownWidth / 2 +
          OVERPASS_FASCIA_EXTRA_HALF_WIDTH +
          lo.width / 2 +
          OVERPASS_FASCIA_EXTRA_HALF_WIDTH +
          OVERPASS_HORIZONTAL_CLEARANCE;
        const projMargin = reqHoriz / Math.max(0.5, sinAngle) + 0.05;
        const nearElevated = expanded.some(
          ([a, b]) => proj >= a - levelRampLen - projMargin && proj <= b + levelRampLen + projMargin,
        );
        if (nearElevated) {
          const d0 = Math.max(0.15, proj - projMargin);
          const d1 = Math.min(len - 0.15, proj + projMargin);
          if (d1 > d0 + 0.05) expanded.push([d0, d1]);
        }
      }
      merged = mergeIntervals(expanded);
    }

    // Ensure ramps never cross a distinct ground road segment (expand deck over the ground crossing instead)
    if (clearanceObstacles?.groundSegments?.length) {
      const ptAtTmp = (d: number): Point2D => ({ x: p0.x + ux * d, y: p0.y + uy * d });
      const maxPasses = clearanceObstacles.groundSegments.length + 1;
      for (let pass = 0; pass < maxPasses; pass++) {
        let changed = false;
        let cursorTmp = 0;
        for (let idx = 0; idx < merged.length; idx++) {
          const [deckLo, deckHi] = merged[idx]!;
          const rampUpStart = Math.max(cursorTmp, deckLo - levelRampLen);
          const rampDownEnd = Math.min(len, deckHi + levelRampLen);
          for (const gr of clearanceObstacles.groundSegments) {
            if (gr.bundleKey === clearanceObstacles.ownBundleKey) continue;
            if (deckLo > rampUpStart + 1e-4) {
              const hitUp = intersectSegmentsStrict(ptAtTmp(rampUpStart), ptAtTmp(deckLo), gr.p0, gr.p1, -1e-4);
              if (hitUp) {
                const hitProj = rampUpStart + hitUp.t * (deckLo - rampUpStart);
                const newLo = Math.max(0.15, hitProj - OVERPASS_DECK_MARGIN);
                if (newLo < deckLo - 1e-4) {
                  merged[idx]![0] = newLo;
                  changed = true;
                }
              }
            }
            if (rampDownEnd > deckHi + 1e-4) {
              const hitDn = intersectSegmentsStrict(ptAtTmp(deckHi), ptAtTmp(rampDownEnd), gr.p0, gr.p1, -1e-4);
              if (hitDn) {
                const hitProj = deckHi + hitDn.t * (rampDownEnd - deckHi);
                const newHi = Math.min(len - 0.15, hitProj + OVERPASS_DECK_MARGIN);
                if (newHi > deckHi + 1e-4) {
                  merged[idx]![1] = newHi;
                  changed = true;
                }
              }
            }
          }
          cursorTmp = rampDownEnd;
        }
        if (!changed) break;
        merged = mergeIntervals(merged);
      }
    }

    const ptAt = (d: number): Point2D => ({ x: p0.x + ux * d, y: p0.y + uy * d });
    let cursor = 0;
    for (const [deckLo, deckHi] of merged) {
      const rampUpStart = Math.max(cursor, deckLo - levelRampLen);
      const rampDownEnd = Math.min(len, deckHi + levelRampLen);

      if (rampUpStart > cursor + 1e-4) {
        segs.push({ p0: ptAt(cursor), p1: ptAt(rampUpStart), axis, elevation: 'ground' });
      }
      if (deckLo > rampUpStart + 1e-4) {
        segs.push({
          p0: ptAt(rampUpStart),
          p1: ptAt(deckLo),
          axis,
          elevation: 'overpass',
          elevationLevel,
          isRamp: true,
          rampFromY: 0,
          rampToY: 1,
        });
      }
      segs.push({
        p0: ptAt(deckLo),
        p1: ptAt(deckHi),
        axis,
        elevation: 'overpass',
        elevationLevel,
      });
      if (rampDownEnd > deckHi + 1e-4) {
        segs.push({
          p0: ptAt(deckHi),
          p1: ptAt(rampDownEnd),
          axis,
          elevation: 'overpass',
          elevationLevel,
          isRamp: true,
          rampFromY: 1,
          rampToY: 0,
        });
      }
      cursor = rampDownEnd;
    }
    if (len > cursor + 1e-4) {
      segs.push({ p0: ptAt(cursor), p1: ptAt(len), axis, elevation: 'ground' });
    }
  }

  return segs;
}

export interface ResolveCrossingZonesOptions {
  readonly tryGroundDetour?: (
    bundleKey: string,
    zoneCenter: Point2D,
    zoneRadius: number,
    activeBundleKeys: ReadonlySet<string>,
  ) => readonly Point2D[] | null;
}

/**
 * Detect exact geometric crossings across ground-layer bundles, cluster nearby intersections into
 * Crossing Zones, and resolve congested or >4-route clusters via deterministic 3D-clear overpass fallback.
 */
export function resolveCrossingZones(
  bundles: readonly RawRoutedBundle[],
  routes: readonly OctilinearRoute[],
  envelope: RoadEnvelopeSpec,
  options?: ResolveCrossingZonesOptions,
): {
  readonly crossingZones: readonly CrossingZone[];
  readonly updatedRoutes: readonly OctilinearRoute[];
  readonly pairwiseIntersectionCount: number;
  readonly detourApplied?: {
    readonly bundleKey: string;
    readonly waypoints: readonly Point2D[];
  };
} {
  const groundSegments: IndexedSegment[] = [];
  const bundleByKey = new Map<string, RawRoutedBundle>();
  for (const b of bundles) {
    bundleByKey.set(b.bundleKey, b);
    if (b.elevation !== 'ground') continue;
    for (let i = 0; i < b.waypoints.length - 1; i++) {
      const p0 = b.waypoints[i]!;
      const p1 = b.waypoints[i + 1]!;
      if (dist2D(p0, p1) <= 1e-5) continue;
      groundSegments.push({
        bundleKey: b.bundleKey,
        edgeIds: b.edgeIds,
        segIndex: i,
        p0,
        p1,
        axis: classifySegmentAxis(p0, p1),
      });
    }
  }

  const rawIntersections: RawPairIntersection[] = [];
  for (let i = 0; i < groundSegments.length; i++) {
    const a = groundSegments[i]!;
    for (let j = i + 1; j < groundSegments.length; j++) {
      const b = groundSegments[j]!;
      if (a.bundleKey === b.bundleKey) continue;
      const hit = intersectSegmentsStrict(a.p0, a.p1, b.p0, b.p1, 1e-4);
      if (!hit) continue;
      rawIntersections.push({
        point: hit.point,
        bundleA: a.bundleKey,
        bundleB: b.bundleKey,
        edgeIdsA: a.edgeIds,
        edgeIdsB: b.edgeIds,
        axisA: a.axis,
        axisB: b.axis,
      });
    }
  }

  if (rawIntersections.length === 0) {
    return {
      crossingZones: [],
      updatedRoutes: routes,
      pairwiseIntersectionCount: 0,
    };
  }

  // Merge exact coincident intersections (e.g., 3-way or 4-way at (0, 0)) into distinct intersection points
  const pointMap = new Map<
    string,
    {
      point: Point2D;
      bundleKeys: Set<string>;
      edgeIds: Set<string>;
      axes: Set<OctilinearAxis>;
    }
  >();

  for (const hit of rawIntersections) {
    // Snap to 0.05 world units for coincident point grouping
    const key = `${Math.round(hit.point.x * 20)},${Math.round(hit.point.y * 20)}`;
    let entry = pointMap.get(key);
    if (!entry) {
      entry = {
        point: {
          x: Number(hit.point.x.toFixed(4)),
          y: Number(hit.point.y.toFixed(4)),
        },
        bundleKeys: new Set(),
        edgeIds: new Set(),
        axes: new Set(),
      };
      pointMap.set(key, entry);
    }
    entry.bundleKeys.add(hit.bundleA);
    entry.bundleKeys.add(hit.bundleB);
    for (const id of hit.edgeIdsA) entry.edgeIds.add(id);
    for (const id of hit.edgeIdsB) entry.edgeIds.add(id);
    entry.axes.add(hit.axisA);
    entry.axes.add(hit.axisB);
  }

  const uniquePoints: CrossingIntersectionPoint[] = [...pointMap.values()]
    .map((e) => ({
      point: e.point,
      bundleKeys: [...e.bundleKeys].sort(),
      edgeIds: [...e.edgeIds].sort(),
      axes: [...e.axes].sort(),
    }))
    .sort((a, b) => comparePoints(a.point, b.point));

  // Single-linkage geometric clustering into Crossing Zones.
  // Threshold keeps genuinely distinct crossings (e.g., nearby_two >= 3.0u apart) strictly separate,
  // while grouping tight parallel-shifted clusters (e.g., cross5 at 1.0u spacing) into one zone.
  const clusterMergeRadius = Math.max(1.25, envelope.totalWidth * 2.4);
  const visited = new Array<boolean>(uniquePoints.length).fill(false);
  const clusters: CrossingIntersectionPoint[][] = [];

  for (let i = 0; i < uniquePoints.length; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const queue = [i];
    const cluster: CrossingIntersectionPoint[] = [];
    for (let head = 0; head < queue.length; head++) {
      const idx = queue[head]!;
      const p = uniquePoints[idx]!;
      cluster.push(p);
      for (let j = 0; j < uniquePoints.length; j++) {
        if (visited[j]) continue;
        if (dist2D(p.point, uniquePoints[j]!.point) <= clusterMergeRadius + 1e-6) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }
    cluster.sort((a, b) => comparePoints(a.point, b.point));
    clusters.push(cluster);
  }

  // Maintain exact per-bundle segment lists across all bundles so partially-elevated bundles
  // preserve their ground sub-segments and never drift when finalized.
  const currentSegmentsByBundle = new Map<string, OctilinearSegment[]>();
  const existingOverpassSegments: Array<{
    readonly bundleKey: string;
    readonly seg: OctilinearSegment;
    readonly width: number;
    readonly level: number;
  }> = [];
  for (const b of bundles) {
    const segs = buildSegmentsWithOverpassSpans(
      b.waypoints,
      b.elevation,
      [],
      b.elevation === 'overpass' ? 1 : 1,
    );
    currentSegmentsByBundle.set(b.bundleKey, segs);
    if (b.elevation === 'overpass') {
      for (const s of segs) {
        if (s.elevation === 'overpass') {
          existingOverpassSegments.push({
            bundleKey: b.bundleKey,
            seg: s,
            width: b.envelopeWidth,
            level: s.elevationLevel ?? 1,
          });
        }
      }
    }
  }

  // Track elevated crossing points, chosen elevation level, and unresolved bundles
  const elevatedPointsByBundle = new Map<string, Point2D[]>();
  const elevationLevelByBundle = new Map<string, number>();
  const unresolvedBundles = new Set<string>();
  const zoneIdsByBundle = new Map<string, Set<string>>();
  const crossingZones: CrossingZone[] = [];

  for (const cluster of clusters) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const bundleSet = new Set<string>();
    const edgeSet = new Set<string>();
    const axisSet = new Set<OctilinearAxis>();

    for (const pt of cluster) {
      minX = Math.min(minX, pt.point.x);
      maxX = Math.max(maxX, pt.point.x);
      minY = Math.min(minY, pt.point.y);
      maxY = Math.max(maxY, pt.point.y);
      for (const bk of pt.bundleKeys) bundleSet.add(bk);
      for (const eid of pt.edgeIds) edgeSet.add(eid);
      for (const ax of pt.axes) axisSet.add(ax);
    }

    const center: Point2D = {
      x: Number(((minX + maxX) / 2).toFixed(4)),
      y: Number(((minY + maxY) / 2).toFixed(4)),
    };
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const maxSpan = Math.max(spanX, spanY);
    const padMargin = Math.max(0.55, envelope.totalWidth * 1.15);
    const radius = Math.max(padMargin, Math.hypot(spanX / 2, spanY / 2) + padMargin * 0.72);
    const id = buildZoneId(center);

    const allBundleKeys = [...bundleSet].sort();
    const allEdgeIds = [...edgeSet].sort();
    const allAxes = [...axisSet].sort();

    // Determine whether this cluster stays at-grade or triggers explicit overpass fallback
    const exceedsRouteCap = allBundleKeys.length > MAX_AT_GRADE_CROSSING_BUNDLES;
    const exceedsSpanCap = maxSpan > MAX_AT_GRADE_CLUSTER_SPAN;
    const needsFallback = exceedsRouteCap || exceedsSpanCap;

    const elevatedBundles = new Set<string>();
    let resolutionReason = 'Compact <= 3-route crossing with clear straight-through continuity.';

    const remainingBundles = new Set(allBundleKeys);
    if (needsFallback) {
      resolutionReason = exceedsRouteCap
        ? `Cluster has ${allBundleKeys.length} crossing routes (> ${MAX_AT_GRADE_CROSSING_BUNDLES} at-grade cap); promoted overflow route(s) to overpass.`
        : `Cluster span (${maxSpan.toFixed(2)}u) exceeds compact at-grade limit (${MAX_AT_GRADE_CLUSTER_SPAN}u); promoted crossing route(s) to overpass.`;

      const sortedPtsByDensity = [...cluster].sort(
        (a, b) => b.bundleKeys.length - a.bundleKeys.length || comparePoints(a.point, b.point),
      );
      const coreBundles = new Set(sortedPtsByDensity[0]?.bundleKeys ?? []);

      const buildCandidateObstacles = (bk: string, level: number): OverpassSpanClearanceObstacles => {
        const b = bundleByKey.get(bk);
        const lowerOverpassSpans: Array<{ readonly p0: Point2D; readonly p1: Point2D; readonly width: number }> = [];
        const activeGroundSegs: Array<{ readonly bundleKey: string; readonly p0: Point2D; readonly p1: Point2D }> = [];
        for (const [otherBk, segs] of currentSegmentsByBundle) {
          if (otherBk === bk || unresolvedBundles.has(otherBk)) continue;
          const otherBundle = bundleByKey.get(otherBk);
          const otherWidth = otherBundle?.envelopeWidth ?? envelope.totalWidth;
          for (const s of segs) {
            if (s.elevation === 'ground') {
              activeGroundSegs.push({ bundleKey: otherBk, p0: s.p0, p1: s.p1 });
            } else if ((s.elevationLevel ?? 1) < level) {
              lowerOverpassSpans.push({ p0: s.p0, p1: s.p1, width: otherWidth });
            }
          }
        }
        return {
          lowerOverpassSpans,
          groundSegments: activeGroundSegs,
          ownBundleKey: bk,
          ownWidth: b?.envelopeWidth ?? envelope.totalWidth,
        };
      };

      const evaluateCandidateAtLevel = (
        bk: string,
        level: number,
      ): { readonly clear: boolean; readonly allSegs: OctilinearSegment[]; readonly overpassSegs: OctilinearSegment[] } => {
        const b = bundleByKey.get(bk);
        if (!b) return { clear: false, allSegs: [], overpassSegs: [] };
        const combinedPts = [
          ...(elevatedPointsByBundle.get(bk) ?? []),
          ...cluster.filter((pt) => pt.bundleKeys.includes(bk)).map((pt) => pt.point),
        ];
        if (combinedPts.length === 0) return { clear: false, allSegs: [], overpassSegs: [] };
        const obstacles = buildCandidateObstacles(bk, level);
        const allSegs = buildSegmentsWithOverpassSpans(
          b.waypoints,
          'ground',
          combinedPts,
          level,
          obstacles,
        );
        const overpassSegs = allSegs.filter((s) => s.elevation === 'overpass');
        if (overpassSegs.length === 0) return { clear: false, allSegs, overpassSegs: [] };

        for (const s of overpassSegs) {
          for (const ex of existingOverpassSegments) {
            if (ex.bundleKey === bk) continue;
            if (checkOverpassSegments3DClearance(s, b.envelopeWidth, ex.seg, ex.width).collides) {
              return { clear: false, allSegs, overpassSegs };
            }
          }
          if (s.isRamp && obstacles.groundSegments) {
            for (const g of obstacles.groundSegments) {
              if (g.bundleKey === bk) continue;
              if (intersectSegmentsStrict(s.p0, s.p1, g.p0, g.p1, -1e-4)) {
                return { clear: false, allSegs, overpassSegs };
              }
            }
          }
        }
        return { clear: true, allSegs, overpassSegs };
      };

      const findMinClearLevel = (
        bk: string,
      ): { readonly level: number | null; readonly allSegs: OctilinearSegment[]; readonly overpassSegs: OctilinearSegment[] } => {
        const minAllowed = elevationLevelByBundle.get(bk) ?? 1;
        for (let lvl = minAllowed; lvl <= MAX_OVERPASS_LEVELS; lvl++) {
          const res = evaluateCandidateAtLevel(bk, lvl);
          if (res.clear) return { level: lvl, allSegs: res.allSegs, overpassSegs: res.overpassSegs };
        }
        return { level: null, allSegs: [], overpassSegs: [] };
      };

      const countRemainingSpan = (): number => {
        const activePts = cluster.filter((pt) => {
          const active = pt.bundleKeys.filter((bk) => remainingBundles.has(bk));
          return active.length >= 2;
        });
        if (activePts.length <= 1) return 0;
        let x0 = Infinity;
        let x1 = -Infinity;
        let y0 = Infinity;
        let y1 = -Infinity;
        for (const p of activePts) {
          x0 = Math.min(x0, p.point.x);
          x1 = Math.max(x1, p.point.x);
          y0 = Math.min(y0, p.point.y);
          y1 = Math.max(y1, p.point.y);
        }
        return Math.max(x1 - x0, y1 - y0);
      };

      while (
        remainingBundles.size > MAX_AT_GRADE_CROSSING_BUNDLES ||
        countRemainingSpan() > MAX_AT_GRADE_CLUSTER_SPAN
      ) {
        const activeList = [...remainingBundles];
        const levelInfo = new Map<
          string,
          { readonly level: number | null; readonly allSegs: OctilinearSegment[]; readonly overpassSegs: OctilinearSegment[] }
        >();
        for (const bk of activeList) {
          levelInfo.set(bk, findMinClearLevel(bk));
        }

        // Hierarchy Step 1: If no candidate clears at Level 1, try a clean bounded ground-level detour first
        const hasLevel1Candidate = activeList.some((bk) => levelInfo.get(bk)?.level === 1);
        if (!hasLevel1Candidate && options?.tryGroundDetour) {
          const detourOrder = [...activeList].sort((a, b) => {
            const aInCore = coreBundles.has(a) ? 1 : 0;
            const bInCore = coreBundles.has(b) ? 1 : 0;
            if (aInCore !== bInCore) return aInCore - bInCore;
            const aPts = cluster.filter((pt) => pt.bundleKeys.includes(a)).length;
            const bPts = cluster.filter((pt) => pt.bundleKeys.includes(b)).length;
            if (aPts !== bPts) return bPts - aPts;
            return a < b ? -1 : a > b ? 1 : 0;
          });
          for (const bk of detourOrder) {
            const detourWaypoints = options.tryGroundDetour(bk, center, radius, remainingBundles);
            if (detourWaypoints) {
              return {
                crossingZones: [],
                updatedRoutes: routes,
                pairwiseIntersectionCount: rawIntersections.length,
                detourApplied: { bundleKey: bk, waypoints: detourWaypoints },
              };
            }
          }
        }

        const candidates = [...activeList].sort((a, b) => {
          const aLvl = levelInfo.get(a)?.level ?? Number.POSITIVE_INFINITY;
          const bLvl = levelInfo.get(b)?.level ?? Number.POSITIVE_INFINITY;
          if (aLvl !== bLvl) return aLvl - bLvl;
          const aInCore = coreBundles.has(a) ? 1 : 0;
          const bInCore = coreBundles.has(b) ? 1 : 0;
          if (aInCore !== bInCore) return aInCore - bInCore; // Elevate non-core shifted tracks first
          const aPts = cluster.filter((pt) => pt.bundleKeys.includes(a)).length;
          const bPts = cluster.filter((pt) => pt.bundleKeys.includes(b)).length;
          if (aPts !== bPts) return bPts - aPts;
          return a < b ? -1 : a > b ? 1 : 0;
        });

        const pick = candidates[0];
        if (!pick) break;
        const pickedInfo = levelInfo.get(pick)!;
        remainingBundles.delete(pick);

        if (pickedInfo.level === null) {
          unresolvedBundles.add(pick);
          continue;
        }

        elevatedBundles.add(pick);
        elevationLevelByBundle.set(pick, pickedInfo.level);
        currentSegmentsByBundle.set(pick, pickedInfo.allSegs);

        const list = elevatedPointsByBundle.get(pick) ?? [];
        for (const pt of cluster) {
          if (pt.bundleKeys.includes(pick)) {
            list.push(pt.point);
          }
        }
        elevatedPointsByBundle.set(pick, list);

        // Replace any prior overpass segments for `pick` with the updated level-aware segments
        for (let k = existingOverpassSegments.length - 1; k >= 0; k--) {
          if (existingOverpassSegments[k]!.bundleKey === pick) {
            existingOverpassSegments.splice(k, 1);
          }
        }
        const pickedBundle = bundleByKey.get(pick);
        if (pickedBundle) {
          for (const s of pickedInfo.overpassSegs) {
            existingOverpassSegments.push({
              bundleKey: pick,
              seg: s,
              width: pickedBundle.envelopeWidth,
              level: pickedInfo.level,
            });
          }
        }
      }
    }

    const elevatedEdgeIds: string[] = [];
    const groundEdgeIds: string[] = [];
    for (const bk of allBundleKeys) {
      let zSet = zoneIdsByBundle.get(bk);
      if (!zSet) {
        zSet = new Set();
        zoneIdsByBundle.set(bk, zSet);
      }
      zSet.add(id);

      const bundle = bundleByKey.get(bk);
      const bEdges = bundle ? bundle.edgeIds : [];
      if (elevatedBundles.has(bk)) {
        elevatedEdgeIds.push(...bEdges);
      } else {
        groundEdgeIds.push(...bEdges);
      }
    }

    crossingZones.push({
      id,
      center,
      bounds: {
        minX: minX - padMargin,
        maxX: maxX + padMargin,
        minY: minY - padMargin,
        maxY: maxY + padMargin,
      },
      radius,
      bundleKeys: allBundleKeys,
      edgeIds: allEdgeIds,
      axes: allAxes,
      intersections: cluster,
      resolution: needsFallback ? 'overpass_fallback' : 'at_grade',
      resolutionReason,
      elevatedEdgeIds: elevatedEdgeIds.sort(),
      groundEdgeIds: groundEdgeIds.sort(),
      elevatedBundleKeys: [...elevatedBundles].sort(),
      groundBundleKeys: [...remainingBundles].sort(),
    });
  }

  crossingZones.sort((a, b) => comparePoints(a.center, b.center));

  const updatedRoutes = routes.map((route) => {
    const zIds = [...(zoneIdsByBundle.get(route.bundleKey) ?? [])].sort();
    if (unresolvedBundles.has(route.bundleKey)) {
      return {
        ...route,
        status: 'unresolved_capacity' as const,
        statusReason:
          'Overpass 3D structural clearance exhausted across levels 1-2; logical edge preserved.',
        crossingZoneIds: zIds,
      };
    }

    const elevPts = elevatedPointsByBundle.get(route.bundleKey) ?? [];
    if (elevPts.length === 0) {
      return zIds.length > 0 ? { ...route, crossingZoneIds: zIds } : route;
    }

    const dedupElev: Point2D[] = [];
    const seen = new Set<string>();
    for (const p of elevPts) {
      const k = pointKey(p);
      if (!seen.has(k)) {
        seen.add(k);
        dedupElev.push(p);
      }
    }

    const level = elevationLevelByBundle.get(route.bundleKey) ?? 1;
    const bundle = bundleByKey.get(route.bundleKey);
    const verifiedSegs = currentSegmentsByBundle.get(route.bundleKey);
    let segments: OctilinearSegment[];
    if (verifiedSegs && bundle && bundle.waypoints.length > 0 && route.waypoints.length > 0) {
      const sameDir =
        dist2D(route.waypoints[0]!, bundle.waypoints[0]!) < 1e-4 &&
        dist2D(route.waypoints[route.waypoints.length - 1]!, bundle.waypoints[bundle.waypoints.length - 1]!) < 1e-4;
      segments = sameDir
        ? verifiedSegs
        : [...verifiedSegs].reverse().map((s) => ({
            ...s,
            p0: s.p1,
            p1: s.p0,
            rampFromY: s.isRamp ? s.rampToY : s.rampFromY,
            rampToY: s.isRamp ? s.rampFromY : s.rampToY,
          }));
    } else {
      segments = buildSegmentsWithOverpassSpans(route.waypoints, 'ground', dedupElev, level);
    }
    const nextStatus =
      route.status === 'unresolved_capacity' ? ('unresolved_capacity' as const) : ('grade_separated' as const);
    return {
      ...route,
      status: nextStatus,
      statusReason:
        route.status === 'unresolved_capacity'
          ? route.statusReason
          : `Promoted to explicit Level-${level} overpass deck at congested Crossing Zone.`,
      segments,
      crossingZoneIds: zIds,
    };
  });

  return {
    crossingZones,
    updatedRoutes,
    pairwiseIntersectionCount: rawIntersections.length,
  };
}

/**
 * Returns true iff at least two remaining ground bundles intersect at grade inside `zone`
 * (including `overpass_fallback` zones where 2–3 ground routes still cross underneath an elevated route).
 */
export function zoneHasAtGradeGroundCrossing(zone: CrossingZone): boolean {
  const groundSet = new Set(zone.groundBundleKeys);
  return zone.intersections.some(
    (pt) => pt.bundleKeys.filter((bk) => groundSet.has(bk)).length >= 2,
  );
}

/**
 * Find all deduplicated geometric intersection points where an elevated overpass segment
 * crosses a ground-level segment of a distinct bundle.
 */
export function findOverpassGroundCrossings(routes: readonly OctilinearRoute[]): Point2D[] {
  const seen = new Set<string>();
  const out: Point2D[] = [];
  const groundSegs: Array<{ readonly bundleKey: string; readonly p0: Point2D; readonly p1: Point2D }> = [];
  const overSegs: Array<{ readonly bundleKey: string; readonly p0: Point2D; readonly p1: Point2D }> = [];

  for (const r of routes) {
    if (r.status === 'unresolved_capacity') continue;
    for (const s of r.segments) {
      if (s.elevation === 'ground') {
        groundSegs.push({ bundleKey: r.bundleKey, p0: s.p0, p1: s.p1 });
      } else {
        overSegs.push({ bundleKey: r.bundleKey, p0: s.p0, p1: s.p1 });
      }
    }
  }

  for (const ov of overSegs) {
    for (const gr of groundSegs) {
      if (ov.bundleKey === gr.bundleKey) continue;
      const hit = intersectSegmentsStrict(ov.p0, ov.p1, gr.p0, gr.p1, -1e-4);
      if (!hit) continue;
      const key = `${Math.round(hit.point.x * 20)},${Math.round(hit.point.y * 20)}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          x: Number(hit.point.x.toFixed(4)),
          y: Number(hit.point.y.toFixed(4)),
        });
      }
    }
  }

  out.sort(comparePoints);
  return out;
}
