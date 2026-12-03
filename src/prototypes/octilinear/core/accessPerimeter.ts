import type { Point2D, Vertex } from '../../../core/graph/index.ts';
import { comparePoints, pointKey } from './geometry.ts';
import {
  INTERNAL_LATTICE_STEP,
  type BoardConfigSpec,
  type PerimeterAttachment,
  type PerimeterSide,
  type RoadEnvelopeSpec,
  type VertexAccessPerimeter,
} from './types.ts';

export interface IncidentBundleRef {
  readonly bundleKey: string;
  readonly neighborCenter: Point2D;
  readonly isReciprocal: boolean;
}

const SIDES: readonly PerimeterSide[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const S2 = Math.SQRT1_2;

const SIDE_NORMALS: Readonly<Record<PerimeterSide, Point2D>> = {
  N: { x: 0, y: -1 },
  NE: { x: S2, y: -S2 },
  E: { x: 1, y: 0 },
  SE: { x: S2, y: S2 },
  S: { x: 0, y: 1 },
  SW: { x: -S2, y: S2 },
  W: { x: -1, y: 0 },
  NW: { x: -S2, y: -S2 },
};

const SIDE_TANGENTS: Readonly<Record<PerimeterSide, Point2D>> = {
  N: { x: 1, y: 0 },
  NE: { x: S2, y: S2 },
  E: { x: 0, y: 1 },
  SE: { x: -S2, y: S2 },
  S: { x: 1, y: 0 },
  SW: { x: -S2, y: -S2 },
  W: { x: 0, y: 1 },
  NW: { x: S2, y: -S2 },
};

const IS_DIAGONAL_SIDE: Readonly<Record<PerimeterSide, boolean>> = {
  N: false,
  NE: true,
  E: false,
  SE: true,
  S: false,
  SW: true,
  W: false,
  NW: true,
};

function snapToHalf(value: number): number {
  return Math.round(value / INTERNAL_LATTICE_STEP) * INTERNAL_LATTICE_STEP;
}

function sideBasePoint(center: Point2D, side: PerimeterSide, offset: number): Point2D {
  const n = SIDE_NORMALS[side];
  if (IS_DIAGONAL_SIDE[side]) {
    // Exact 0.50-lattice perimeter corner `(cx ± offset, cy ± offset)`
    const sx = n.x > 0 ? 1 : -1;
    const sy = n.y > 0 ? 1 : -1;
    return { x: center.x + sx * offset, y: center.y + sy * offset };
  }
  return { x: center.x + n.x * offset, y: center.y + n.y * offset };
}

function isSideObstructed(
  center: Point2D,
  side: PerimeterSide,
  board: BoardConfigSpec,
  allVertices: readonly Vertex[],
): boolean {
  const pt = sideBasePoint(center, side, board.attachmentOffset);
  const halfW = board.width / 2 - 0.5;
  const halfD = board.depth / 2 - 0.5;
  if (pt.x < -halfW || pt.x > halfW || pt.y < -halfD || pt.y > halfD) {
    return true;
  }
  const clearance = board.lotHalfExtent + 0.35;
  for (const other of allVertices) {
    if (pointKey(other.position) === pointKey(center)) continue;
    if (
      Math.abs(pt.x - other.position.x) < clearance &&
      Math.abs(pt.y - other.position.y) < clearance
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Compute rotation-invariant, geometry-deterministic adaptive perimeter attachments for one vertex
 * across 8 octilinear zones (4 cardinal faces + 4 diagonal corners).
 *
 * Guarantees:
 * - Completely independent of `vertex.orientation` (uses measured 8-orientation `lotHalfExtent`).
 * - Completely independent of `vertex.id`, `edge.id`, or creation order (sorts strictly by coordinates/angles).
 * - Never emits perimeter geometry on unused sides (no unnecessary ring road).
 * - Diagonal corners allow direct zero-bend 45° octilinear routes without off-axis jogs.
 */
export function allocateVertexAccessPerimeter(
  vertex: Vertex,
  incidentBundles: readonly IncidentBundleRef[],
  allVertices: readonly Vertex[],
  envelope: RoadEnvelopeSpec,
  board: BoardConfigSpec,
): VertexAccessPerimeter {
  const center = vertex.position;
  const sideSpans: Record<PerimeterSide, { readonly min: number; readonly max: number } | null> = {
    N: null,
    NE: null,
    E: null,
    SE: null,
    S: null,
    SW: null,
    W: null,
    NW: null,
  };

  if (incidentBundles.length === 0) {
    return {
      vertexId: vertex.id,
      center,
      lotHalfExtent: board.lotHalfExtent,
      attachmentOffset: board.attachmentOffset,
      activeSides: [],
      expandedSides: [],
      sideSpans,
      attachments: [],
      congestionLevel: 0,
    };
  }

  const sortedBundles = [...incidentBundles].sort((a, b) =>
    comparePoints(a.neighborCenter, b.neighborCenter),
  );

  const obstructed: Record<PerimeterSide, boolean> = {
    N: isSideObstructed(center, 'N', board, allVertices),
    NE: isSideObstructed(center, 'NE', board, allVertices),
    E: isSideObstructed(center, 'E', board, allVertices),
    SE: isSideObstructed(center, 'SE', board, allVertices),
    S: isSideObstructed(center, 'S', board, allVertices),
    SW: isSideObstructed(center, 'SW', board, allVertices),
    W: isSideObstructed(center, 'W', board, allVertices),
    NW: isSideObstructed(center, 'NW', board, allVertices),
  };

  const nominalPitch =
    envelope.totalWidth + envelope.minVisibleGap <= INTERNAL_LATTICE_STEP + 1e-6
      ? INTERNAL_LATTICE_STEP
      : 1.0;
  // Keep cardinal faces cleanly inside [-offset + 1.0, +offset - 1.0] when adjacent diagonal corners are active
  const baseCardinalHalfSpan = Math.max(1.0, board.attachmentOffset - 1.0);
  const fullCardinalHalfSpan = Math.max(1.5, board.attachmentOffset - 0.5);
  const cardinalCap = Math.floor((baseCardinalHalfSpan * 2) / nominalPitch) + 1;

  const buckets: Record<PerimeterSide, IncidentBundleRef[]> = {
    N: [],
    NE: [],
    E: [],
    SE: [],
    S: [],
    SW: [],
    W: [],
    NW: [],
  };

  // Assign each incident bundle to its sharpest octilinear direction (8-way angular alignment + load balance)
  const scored = sortedBundles.map((b) => {
    const dx = b.neighborCenter.x - center.x;
    const dy = b.neighborCenter.y - center.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const dots = SIDES.map((s) => ux * SIDE_NORMALS[s].x + uy * SIDE_NORMALS[s].y);
    const sortedDots = [...dots].sort((x, y) => y - x);
    const preferenceMargin = sortedDots[0]! - sortedDots[1]!;
    return { bundle: b, ux, uy, preferenceMargin };
  });

  scored.sort(
    (a, b) =>
      Math.round((b.preferenceMargin - a.preferenceMargin) * 1000) ||
      comparePoints(a.bundle.neighborCenter, b.bundle.neighborCenter),
  );

  for (const item of scored) {
    let bestSide: PerimeterSide = 'S';
    let bestCost = Infinity;

    for (const side of SIDES) {
      const n = SIDE_NORMALS[side];
      const dot = item.ux * n.x + item.uy * n.y;
      const load = buckets[side].length;
      const isDiag = IS_DIAGONAL_SIDE[side];
      const cap = isDiag ? 1 : cardinalCap;

      let cost = (1 - dot) * 100;
      if (obstructed[side]) cost += 1000;
      // Diagonal corners hold 1 clean direct diagonal route; overflow spills to adjacent cardinal faces
      if (isDiag && load >= 1) {
        cost += 90 + load * 60;
      } else if (load >= cap) {
        cost += 45 + (load - cap) * 35;
      } else {
        cost += load * 10;
      }

      if (cost < bestCost - 1e-9) {
        bestCost = cost;
        bestSide = side;
      }
    }
    buckets[bestSide].push(item.bundle);
  }

  const attachments: PerimeterAttachment[] = [];
  const activeSides: PerimeterSide[] = [];
  const expandedSides: PerimeterSide[] = [];
  let maxCongestion: 0 | 1 | 2 = 0;

  for (const side of SIDES) {
    const group = buckets[side];
    if (group.length === 0) continue;
    activeSides.push(side);

    const n = SIDE_NORMALS[side];
    const t = SIDE_TANGENTS[side];
    const isDiag = IS_DIAGONAL_SIDE[side];

    // Sort strictly along side tangent by neighbor projection to avoid immediate approach swaps
    group.sort((a, b) => {
      const dAx = a.neighborCenter.x - center.x;
      const dAy = a.neighborCenter.y - center.y;
      const dBx = b.neighborCenter.x - center.x;
      const dBy = b.neighborCenter.y - center.y;
      const projA = (dAx * t.x + dAy * t.y) / Math.max(0.1, Math.abs(dAx * n.x + dAy * n.y) + 0.5);
      const projB = (dBx * t.x + dBy * t.y) / Math.max(0.1, Math.abs(dBx * n.x + dBy * n.y) + 0.5);
      const diff = Math.round((projA - projB) * 10000);
      if (diff !== 0) return diff;
      return comparePoints(a.neighborCenter, b.neighborCenter);
    });

    const count = group.length;
    const basePt = sideBasePoint(center, side, board.attachmentOffset);

    if (isDiag) {
      // Diagonal corner slot(s): 1st sits exactly at the corner (cx ± offset, cy ± offset);
      // any overflow shifts along the diagonal tangent by 2 diagonal steps (1.0 along axis)
      const sx = n.x > 0 ? 1 : -1;
      const sy = n.y > 0 ? 1 : -1;
      const diagPitch = 1.0; // ±(0.5, -0.5) per slot -> 0.7071 perpendicular separation (clears W1/W2/W3!)
      let minOff = Infinity;
      let maxOff = -Infinity;

      for (let i = 0; i < count; i++) {
        const bundle = group[i]!;
        const stepIdx = count === 1 ? 0 : i - (count - 1) / 2;
        // Tangent step on 0.50 lattice: (tx, ty) = (±0.5, ∓0.5)
        const lx = Math.round(t.x * Math.SQRT2) * INTERNAL_LATTICE_STEP;
        const ly = Math.round(t.y * Math.SQRT2) * INTERNAL_LATTICE_STEP;
        const offSteps = Math.round(stepIdx * 2);
        const point: Point2D = {
          x: snapToHalf(basePt.x + lx * offSteps),
          y: snapToHalf(basePt.y + ly * offSteps),
        };
        const lotInnerPoint: Point2D = {
          x: center.x + sx * (board.lotHalfExtent - 0.05),
          y: center.y + sy * (board.lotHalfExtent - 0.05),
        };
        const launchPoint: Point2D = {
          x: snapToHalf(point.x + sx * INTERNAL_LATTICE_STEP),
          y: snapToHalf(point.y + sy * INTERNAL_LATTICE_STEP),
        };
        const offVal = offSteps * diagPitch * 0.5;
        minOff = Math.min(minOff, offVal);
        maxOff = Math.max(maxOff, offVal);

        attachments.push({
          vertexId: vertex.id,
          bundleKey: bundle.bundleKey,
          side,
          slotIndex: i,
          tangentOffset: offVal,
          point,
          lotInnerPoint,
          launchPoint,
          outwardNormal: n,
          trackWidth: bundle.isReciprocal ? envelope.reciprocalTotalWidth : envelope.totalWidth,
        });
      }
      sideSpans[side] = { min: minOff, max: maxOff };
      continue;
    }

    // Cardinal side (N, E, S, W)
    const hasReciprocal = group.some((b) => b.isReciprocal);
    let pitch = hasReciprocal ? Math.max(1.0, nominalPitch) : nominalPitch;

    // Check if adjacent diagonal corners are unused so this cardinal face can expand cleanly
    const adjDiags: readonly PerimeterSide[] =
      side === 'N'
        ? ['NW', 'NE']
        : side === 'E'
          ? ['NE', 'SE']
          : side === 'S'
            ? ['SW', 'SE']
            : ['NW', 'SW'];
    const adjDiagFree = adjDiags.every((d) => buckets[d].length === 0);
    let halfSpan = adjDiagFree ? fullCardinalHalfSpan : baseCardinalHalfSpan;

    // Escalation Step 1: Increase slot density along the perimeter side when crowded
    if (count > 1 && (count - 1) * pitch > halfSpan * 2 + 1e-6) {
      maxCongestion = Math.max(maxCongestion, 1) as 0 | 1 | 2;
      const densePitch = INTERNAL_LATTICE_STEP;
      if ((count - 1) * densePitch <= halfSpan * 2 + 1e-6) {
        pitch = densePitch;
      } else {
        // Escalation Step 2: Expand unobstructed cardinal side span on the 0.50 lattice
        pitch = densePitch;
        const neededHalf = snapToHalf(((count - 1) * pitch) / 2 + 0.001);
        const maxAllowedHalf = Math.min(fullCardinalHalfSpan + 1.5, board.attachmentOffset + 1.0);
        halfSpan = Math.min(neededHalf, maxAllowedHalf);
        if (halfSpan > fullCardinalHalfSpan + 1e-6) {
          expandedSides.push(side);
          maxCongestion = 2;
        }
      }
    }

    const totalNeeded = (count - 1) * pitch;
    const startOffset =
      count === 1 ? 0 : snapToHalf(-Math.min(totalNeeded / 2, halfSpan));
    const actualPitch =
      count === 1
        ? 0
        : totalNeeded <= halfSpan * 2 + 1e-6
          ? pitch
          : (halfSpan * 2) / (count - 1);

    let minOff = Infinity;
    let maxOff = -Infinity;

    for (let i = 0; i < count; i++) {
      const bundle = group[i]!;
      const raw = count === 1 ? 0 : startOffset + i * actualPitch;
      const off = totalNeeded <= halfSpan * 2 + 1e-6 ? snapToHalf(raw) : Number(raw.toFixed(3));
      minOff = Math.min(minOff, off);
      maxOff = Math.max(maxOff, off);

      const trackWidth = bundle.isReciprocal
        ? envelope.reciprocalTotalWidth
        : pitch < nominalPitch
          ? envelope.narrowedTotalWidth
          : envelope.totalWidth;

      const point: Point2D = {
        x: center.x + n.x * board.attachmentOffset + t.x * off,
        y: center.y + n.y * board.attachmentOffset + t.y * off,
      };
      const clampedLotOff = Math.max(
        -(board.lotHalfExtent - 0.25),
        Math.min(board.lotHalfExtent - 0.25, off),
      );
      const lotInnerPoint: Point2D = {
        x: center.x + n.x * board.lotHalfExtent + t.x * clampedLotOff,
        y: center.y + n.y * board.lotHalfExtent + t.y * clampedLotOff,
      };
      const launchPoint: Point2D = {
        x: snapToHalf(point.x + n.x * INTERNAL_LATTICE_STEP),
        y: snapToHalf(point.y + n.y * INTERNAL_LATTICE_STEP),
      };

      attachments.push({
        vertexId: vertex.id,
        bundleKey: bundle.bundleKey,
        side,
        slotIndex: i,
        tangentOffset: off,
        point,
        lotInnerPoint,
        launchPoint,
        outwardNormal: n,
        trackWidth,
      });
    }

    sideSpans[side] = { min: minOff, max: maxOff };
  }

  return {
    vertexId: vertex.id,
    center,
    lotHalfExtent: board.lotHalfExtent,
    attachmentOffset: board.attachmentOffset,
    activeSides,
    expandedSides,
    sideSpans,
    attachments,
    congestionLevel: maxCongestion,
  };
}
