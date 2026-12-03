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

/**
 * Build elevation-aware segments for a route whose bundle has one or more overpass crossing intervals.
 */
export function buildSegmentsWithOverpassSpans(
  waypoints: readonly Point2D[],
  baseElevation: 'ground' | 'overpass',
  elevatedPoints: readonly Point2D[],
): OctilinearSegment[] {
  if (waypoints.length < 2) return [];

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
      const rampLen = Math.min(OVERPASS_RAMP_LENGTH, len * (isFirst && isLast ? 0.25 : 0.4));

      let cur = p0;
      if (isFirst && rampLen > 0.15) {
        const rampEnd = { x: p0.x + ux * rampLen, y: p0.y + uy * rampLen };
        segs.push({ p0: cur, p1: rampEnd, axis, elevation: 'overpass', isRamp: true, rampFromY: 0, rampToY: 1 });
        cur = rampEnd;
      }
      if (isLast && rampLen > 0.15) {
        const rampStart = { x: p1.x - ux * rampLen, y: p1.y - uy * rampLen };
        if (dist2D(cur, rampStart) > 1e-4) {
          segs.push({ p0: cur, p1: rampStart, axis, elevation: 'overpass' });
        }
        segs.push({ p0: rampStart, p1, axis, elevation: 'overpass', isRamp: true, rampFromY: 1, rampToY: 0 });
      } else if (dist2D(cur, p1) > 1e-4) {
        segs.push({ p0: cur, p1, axis, elevation: 'overpass' });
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

    rawIntervals.sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [rawIntervals[0]!];
    for (let k = 1; k < rawIntervals.length; k++) {
      const prev = merged[merged.length - 1]!;
      const curr = rawIntervals[k]!;
      if (curr[0] <= prev[1] + OVERPASS_RAMP_LENGTH * 2 + 0.25) {
        prev[1] = Math.max(prev[1], curr[1]);
      } else {
        merged.push(curr);
      }
    }

    const ptAt = (d: number): Point2D => ({ x: p0.x + ux * d, y: p0.y + uy * d });
    let cursor = 0;
    for (const [deckLo, deckHi] of merged) {
      const rampUpStart = Math.max(cursor, deckLo - OVERPASS_RAMP_LENGTH);
      const rampDownEnd = Math.min(len, deckHi + OVERPASS_RAMP_LENGTH);

      if (rampUpStart > cursor + 1e-4) {
        segs.push({ p0: ptAt(cursor), p1: ptAt(rampUpStart), axis, elevation: 'ground' });
      }
      if (deckLo > rampUpStart + 1e-4) {
        segs.push({
          p0: ptAt(rampUpStart),
          p1: ptAt(deckLo),
          axis,
          elevation: 'overpass',
          isRamp: true,
          rampFromY: 0,
          rampToY: 1,
        });
      }
      segs.push({ p0: ptAt(deckLo), p1: ptAt(deckHi), axis, elevation: 'overpass' });
      if (rampDownEnd > deckHi + 1e-4) {
        segs.push({
          p0: ptAt(deckHi),
          p1: ptAt(rampDownEnd),
          axis,
          elevation: 'overpass',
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

/**
 * Detect exact geometric crossings across ground-layer bundles, cluster nearby intersections into
 * Crossing Zones, and resolve congested or >4-route clusters via deterministic overpass fallback.
 */
export function resolveCrossingZones(
  bundles: readonly RawRoutedBundle[],
  routes: readonly OctilinearRoute[],
  envelope: RoadEnvelopeSpec,
): {
  readonly crossingZones: readonly CrossingZone[];
  readonly updatedRoutes: readonly OctilinearRoute[];
  readonly pairwiseIntersectionCount: number;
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

  // Pre-seed elevated spans with Pass 3 full-route overpasses so Crossing Zone elevation avoids 2D deck collisions
  const existingElevatedSpans: Array<{ readonly bundleKey: string; readonly p0: Point2D; readonly p1: Point2D }> = [];
  for (const b of bundles) {
    if (b.elevation !== 'overpass') continue;
    for (let i = 0; i < b.waypoints.length - 1; i++) {
      const p0 = b.waypoints[i]!;
      const p1 = b.waypoints[i + 1]!;
      if (dist2D(p0, p1) > 1e-5) {
        existingElevatedSpans.push({ bundleKey: b.bundleKey, p0, p1 });
      }
    }
  }

  // Track elevated crossing points per bundle (for overpass fallback) and crossingZoneIds per edge
  const elevatedPointsByBundle = new Map<string, Point2D[]>();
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

      // Geometry-only deterministic elevation selection:
      // 1. Prefer candidates whose local elevated span does not collide in 2D with an existing overpass.
      // 2. Prefer elevating outlier/parallel-shifted bundles that do not pass through the densest core.
      // 3. Prefer bundles participating in more cluster intersection points, breaking ties by canonical bundleKey.
      const sortedPtsByDensity = [...cluster].sort(
        (a, b) => b.bundleKeys.length - a.bundleKeys.length || comparePoints(a.point, b.point),
      );
      const coreBundles = new Set(sortedPtsByDensity[0]?.bundleKeys ?? []);

      const hasElevatedCollision = (bk: string): boolean => {
        const b = bundleByKey.get(bk);
        if (!b) return false;
        const pts = cluster.filter((pt) => pt.bundleKeys.includes(bk)).map((pt) => pt.point);
        if (pts.length === 0) return false;
        const segs = buildSegmentsWithOverpassSpans(b.waypoints, 'ground', pts).filter(
          (s) => s.elevation === 'overpass',
        );
        for (const s of segs) {
          for (const ex of existingElevatedSpans) {
            if (ex.bundleKey === bk) continue;
            if (segmentToSegmentDistance(s.p0, s.p1, ex.p0, ex.p1) < 0.45) {
              return true;
            }
          }
        }
        return false;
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
        const candidates = [...remainingBundles].sort((a, b) => {
          const aColl = hasElevatedCollision(a) ? 1 : 0;
          const bColl = hasElevatedCollision(b) ? 1 : 0;
          if (aColl !== bColl) return aColl - bColl;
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
        remainingBundles.delete(pick);
        elevatedBundles.add(pick);

        const list = elevatedPointsByBundle.get(pick) ?? [];
        for (const pt of cluster) {
          if (pt.bundleKeys.includes(pick)) {
            list.push(pt.point);
          }
        }
        elevatedPointsByBundle.set(pick, list);

        const pickedBundle = bundleByKey.get(pick);
        if (pickedBundle) {
          const segs = buildSegmentsWithOverpassSpans(pickedBundle.waypoints, 'ground', list).filter(
            (s) => s.elevation === 'overpass',
          );
          for (const s of segs) {
            existingElevatedSpans.push({ bundleKey: pick, p0: s.p0, p1: s.p1 });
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

    const segments = buildSegmentsWithOverpassSpans(route.waypoints, 'ground', dedupElev);
    const nextStatus =
      route.status === 'unresolved_capacity' ? ('unresolved_capacity' as const) : ('grade_separated' as const);
    return {
      ...route,
      status: nextStatus,
      statusReason:
        route.status === 'unresolved_capacity'
          ? route.statusReason
          : 'Promoted to explicit overpass deck at congested Crossing Zone.',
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
