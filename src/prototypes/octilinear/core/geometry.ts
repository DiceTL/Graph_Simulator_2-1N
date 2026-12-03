import type { Point2D } from '../../../core/graph/index.ts';
import type { OctilinearAxis } from './types.ts';

export const GEOM_EPS = 1e-6;

export function quantizeCoord(v: number): number {
  return Math.round(v * 1000);
}

export function pointKey(p: Point2D): string {
  return `${quantizeCoord(p.x)},${quantizeCoord(p.y)}`;
}

/** Strictly geometry-based total order on 2D points (never depends on IDs or creation order). */
export function comparePoints(a: Point2D, b: Point2D): number {
  const dy = quantizeCoord(a.y) - quantizeCoord(b.y);
  if (dy !== 0) return dy;
  return quantizeCoord(a.x) - quantizeCoord(b.x);
}

/** Canonical unordered pair key derived purely from endpoint coordinates. */
export function canonicalBundleKey(pA: Point2D, pB: Point2D): string {
  return comparePoints(pA, pB) <= 0
    ? `${pointKey(pA)}<->${pointKey(pB)}`
    : `${pointKey(pB)}<->${pointKey(pA)}`;
}

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function pointsEqual(a: Point2D, b: Point2D, eps = 1e-5): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
}

export function classifySegmentAxis(p0: Point2D, p1: Point2D): OctilinearAxis {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  if (Math.abs(dy) <= GEOM_EPS) return 'ew';
  if (Math.abs(dx) <= GEOM_EPS) return 'ns';
  // In world (x, z), dx and dz same sign = NW-SE (\); opposite sign = NE-SW (/)
  return dx * dy > 0 ? 'diag_nw_se' : 'diag_ne_sw';
}

export function pointToSegmentDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= GEOM_EPS * GEOM_EPS) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

/** Exact 2D proper or touching segment intersection; returns null if disjoint or parallel. */
export function intersectSegmentsStrict(
  a0: Point2D,
  a1: Point2D,
  b0: Point2D,
  b1: Point2D,
  endpointMargin = 1e-4,
): { readonly point: Point2D; readonly t: number; readonly u: number } | null {
  const dax = a1.x - a0.x;
  const day = a1.y - a0.y;
  const dbx = b1.x - b0.x;
  const dby = b1.y - b0.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) <= 1e-9) {
    return null;
  }
  const rx = b0.x - a0.x;
  const ry = b0.y - a0.y;
  const t = (rx * dby - ry * dbx) / denom;
  const u = (rx * day - ry * dax) / denom;
  if (
    t < endpointMargin ||
    t > 1 - endpointMargin ||
    u < endpointMargin ||
    u > 1 - endpointMargin
  ) {
    return null;
  }
  return {
    point: { x: a0.x + t * dax, y: a0.y + t * day },
    t,
    u,
  };
}

/** Exact minimum Euclidean distance between two 2D closed line segments. */
export function segmentToSegmentDistance(
  a0: Point2D,
  a1: Point2D,
  b0: Point2D,
  b1: Point2D,
): number {
  const hit = intersectSegmentsStrict(a0, a1, b0, b1, -1e-9);
  if (hit) return 0;

  // Also check collinear overlap
  const dax = a1.x - a0.x;
  const day = a1.y - a0.y;
  const dbx = b1.x - b0.x;
  const dby = b1.y - b0.y;
  const cross = dax * dby - day * dbx;
  if (Math.abs(cross) <= 1e-9) {
    const lenSq = dax * dax + day * day;
    if (lenSq > 1e-9) {
      const crossB0 = (b0.x - a0.x) * day - (b0.y - a0.y) * dax;
      if (Math.abs(crossB0) <= 1e-7 * Math.sqrt(lenSq)) {
        const t0 = ((b0.x - a0.x) * dax + (b0.y - a0.y) * day) / lenSq;
        const t1 = ((b1.x - a0.x) * dax + (b1.y - a0.y) * day) / lenSq;
        const lo = Math.min(t0, t1);
        const hi = Math.max(t0, t1);
        if (hi >= -1e-7 && lo <= 1 + 1e-7) return 0;
      }
    }
  }

  return Math.min(
    pointToSegmentDistance(a0, b0, b1),
    pointToSegmentDistance(a1, b0, b1),
    pointToSegmentDistance(b0, a0, a1),
    pointToSegmentDistance(b1, a0, a1),
  );
}

/** Check whether two collinear segments share positive interior length (> minOverlap). */
export function segmentsShareCollinearOverlap(
  a0: Point2D,
  a1: Point2D,
  b0: Point2D,
  b1: Point2D,
  minOverlap = 1e-3,
): boolean {
  const dax = a1.x - a0.x;
  const day = a1.y - a0.y;
  const lenA = Math.hypot(dax, day);
  const dbx = b1.x - b0.x;
  const dby = b1.y - b0.y;
  const lenB = Math.hypot(dbx, dby);
  if (lenA <= 1e-6 || lenB <= 1e-6) return false;

  const crossNorm = Math.abs(dax * dby - day * dbx) / (lenA * lenB);
  if (crossNorm > 1e-4) return false;

  const ux = dax / lenA;
  const uy = day / lenA;
  const perpDist = Math.abs((b0.x - a0.x) * -uy + (b0.y - a0.y) * ux);
  if (perpDist > 1e-3) return false;

  const proj0 = (b0.x - a0.x) * ux + (b0.y - a0.y) * uy;
  const proj1 = (b1.x - a0.x) * ux + (b1.y - a0.y) * uy;
  const lo = Math.max(0, Math.min(proj0, proj1));
  const hi = Math.min(lenA, Math.max(proj0, proj1));
  return hi - lo > minOverlap;
}

/** Distance from segment [a0, a1] to an axis-aligned box [minX, maxX] x [minY, maxY]. */
export function segmentIntersectsExpandedAABB(
  a0: Point2D,
  a1: Point2D,
  cx: number,
  cy: number,
  halfExtent: number,
): boolean {
  const minX = cx - halfExtent;
  const maxX = cx + halfExtent;
  const minY = cy - halfExtent;
  const maxY = cy + halfExtent;

  // Slab test (Liang-Barsky)
  const dx = a1.x - a0.x;
  const dy = a1.y - a0.y;
  let tMin = 0;
  let tMax = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) <= 1e-12) {
      return q >= -1e-9;
    }
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };

  return (
    clip(-dx, a0.x - minX) &&
    clip(dx, maxX - a0.x) &&
    clip(-dy, a0.y - minY) &&
    clip(dy, maxY - a0.y) &&
    tMax >= tMin
  );
}

/** Collapse consecutive collinear waypoints while preserving exact turns and endpoints. */
export function simplifyOctilinearWaypoints(points: readonly Point2D[]): Point2D[] {
  if (points.length <= 2) return [...points];
  const deduped: Point2D[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    if (!pointsEqual(p, deduped[deduped.length - 1]!)) {
      deduped.push(p);
    }
  }
  if (deduped.length <= 2) return deduped;

  const out: Point2D[] = [deduped[0]!];
  for (let i = 1; i < deduped.length - 1; i++) {
    const prev = out[out.length - 1]!;
    const curr = deduped[i]!;
    const next = deduped[i + 1]!;
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 <= 1e-6 || len2 <= 1e-6) continue;
    const cross = Math.abs(dx1 * dy2 - dy1 * dx2) / (len1 * len2);
    const dot = (dx1 * dx2 + dy1 * dy2) / (len1 * len2);
    // Keep only non-collinear bends (or reversals)
    if (cross > 1e-4 || dot < 0) {
      out.push(curr);
    }
  }
  out.push(deduped[deduped.length - 1]!);
  return out;
}
