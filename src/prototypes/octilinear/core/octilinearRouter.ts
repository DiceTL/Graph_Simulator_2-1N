import type { Edge, GraphData, Point2D, Vertex } from '../../../core/graph/index.ts';
import { allocateVertexAccessPerimeter, type IncidentBundleRef } from './accessPerimeter.ts';
import {
  buildSegmentsWithOverpassSpans,
  computeMinNonCrossingSeparation,
  OVERPASS_FASCIA_EXTRA_HALF_WIDTH,
  OVERPASS_HORIZONTAL_CLEARANCE,
  resolveCrossingZones,
  type RawRoutedBundle,
} from './crossingZones.ts';
import {
  canonicalBundleKey,
  classifySegmentAxis,
  comparePoints,
  dist2D,
  intersectSegmentsStrict,
  pointKey,
  pointsEqual,
  pointToSegmentDistance,
  segmentIntersectsExpandedAABB,
  segmentToSegmentDistance,
  simplifyOctilinearWaypoints,
} from './geometry.ts';
import {
  BOARD_CONFIG_SPECS,
  INTERNAL_LATTICE_STEP,
  ROAD_ENVELOPE_SPECS,
  type BoardConfigSpec,
  type BoardPreset,
  type ClearanceReport,
  type EnvelopePreset,
  type ExperimentalRoutingResult,
  type OctilinearAxis,
  type OctilinearRoute,
  type PerimeterAttachment,
  type RoadEnvelopeSpec,
  type RouteStatus,
  type VertexAccessPerimeter,
} from './types.ts';

/** 8 octilinear directions on the 0.50-unit lattice: N, NE, E, SE, S, SW, W, NW. */
type OctDir = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

const OCT_DX: readonly number[] = [0, 1, 1, 1, 0, -1, -1, -1];
const OCT_DZ: readonly number[] = [-1, -1, 0, 1, 1, 1, 0, -1];
const OCT_STEP_COST: readonly number[] = [10, 14, 10, 14, 10, 14, 10, 14];
const OCT_AXIS: readonly OctilinearAxis[] = [
  'ns',
  'diag_ne_sw',
  'ew',
  'diag_nw_se',
  'ns',
  'diag_ne_sw',
  'ew',
  'diag_nw_se',
];

const MAX_ASTAR_EXPANSIONS = 3500;
const TURN_45_PENALTY = 3;
const TURN_90_PENALTY = 8;
const CROSSING_PENALTY = 32;

interface LatticeBounds {
  readonly minIx: number;
  readonly maxIx: number;
  readonly minIz: number;
  readonly maxIz: number;
}

interface PlacedSegment {
  readonly bundleKey: string;
  readonly p0: Point2D;
  readonly p1: Point2D;
  readonly axis: OctilinearAxis;
  readonly width: number;
  readonly elevation: 'ground' | 'overpass';
}

class SegmentSpatialIndex {
  private readonly cellSize = 2.0;
  private readonly buckets = new Map<string, PlacedSegment[]>();
  private readonly all: PlacedSegment[] = [];

  public add(seg: PlacedSegment): void {
    this.all.push(seg);
    const pad = seg.width + 0.8;
    const minBx = Math.floor((Math.min(seg.p0.x, seg.p1.x) - pad) / this.cellSize);
    const maxBx = Math.floor((Math.max(seg.p0.x, seg.p1.x) + pad) / this.cellSize);
    const minBz = Math.floor((Math.min(seg.p0.y, seg.p1.y) - pad) / this.cellSize);
    const maxBz = Math.floor((Math.max(seg.p0.y, seg.p1.y) + pad) / this.cellSize);
    for (let bx = minBx; bx <= maxBx; bx++) {
      for (let bz = minBz; bz <= maxBz; bz++) {
        const key = `${bx},${bz}`;
        let list = this.buckets.get(key);
        if (!list) {
          list = [];
          this.buckets.set(key, list);
        }
        list.push(seg);
      }
    }
  }

  public queryNear(p0: Point2D, p1: Point2D, margin: number): PlacedSegment[] {
    const minBx = Math.floor((Math.min(p0.x, p1.x) - margin) / this.cellSize);
    const maxBx = Math.floor((Math.max(p0.x, p1.x) + margin) / this.cellSize);
    const minBz = Math.floor((Math.min(p0.y, p1.y) - margin) / this.cellSize);
    const maxBz = Math.floor((Math.max(p0.y, p1.y) + margin) / this.cellSize);

    const seen = new Set<PlacedSegment>();
    const out: PlacedSegment[] = [];
    for (let bx = minBx; bx <= maxBx; bx++) {
      for (let bz = minBz; bz <= maxBz; bz++) {
        const list = this.buckets.get(`${bx},${bz}`);
        if (!list) continue;
        for (const seg of list) {
          if (!seen.has(seg)) {
            seen.add(seg);
            out.push(seg);
          }
        }
      }
    }
    return out;
  }

  public getAll(): readonly PlacedSegment[] {
    return this.all;
  }
}

interface HeapItem {
  readonly f: number;
  readonly g: number;
  readonly h: number;
  readonly ix: number;
  readonly iz: number;
  readonly dir: OctDir | -1;
  readonly lockStraight: 0 | 1;
}

class OctMinHeap {
  private readonly items: HeapItem[] = [];

  get length(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.compare(this.items[i]!, this.items[p]!) >= 0) break;
      const tmp = this.items[i]!;
      this.items[i] = this.items[p]!;
      this.items[p] = tmp;
      i = p;
    }
  }

  pop(): HeapItem | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0]!;
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const n = this.items.length;
      while (true) {
        const l = 2 * i + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && this.compare(this.items[l]!, this.items[smallest]!) < 0) smallest = l;
        if (r < n && this.compare(this.items[r]!, this.items[smallest]!) < 0) smallest = r;
        if (smallest === i) break;
        const tmp = this.items[i]!;
        this.items[i] = this.items[smallest]!;
        this.items[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }

  private compare(a: HeapItem, b: HeapItem): number {
    return (
      a.f - b.f ||
      a.h - b.h ||
      a.iz - b.iz ||
      a.ix - b.ix ||
      a.dir - b.dir ||
      a.lockStraight - b.lockStraight
    );
  }
}

function toLattice(p: Point2D): { readonly ix: number; readonly iz: number } {
  return {
    ix: Math.round(p.x / INTERNAL_LATTICE_STEP),
    iz: Math.round(p.y / INTERNAL_LATTICE_STEP),
  };
}

function fromLattice(ix: number, iz: number): Point2D {
  return {
    x: ix * INTERNAL_LATTICE_STEP,
    y: iz * INTERNAL_LATTICE_STEP,
  };
}

function octileHeuristic(ix: number, iz: number, gx: number, gz: number): number {
  const dx = Math.abs(ix - gx);
  const dz = Math.abs(iz - gz);
  const lo = Math.min(dx, dz);
  const hi = Math.max(dx, dz);
  return hi * 10 + lo * 4;
}

function normalToOctDir(n: Point2D): OctDir {
  const sx = Math.abs(n.x) > 0.25 ? Math.sign(n.x) : 0;
  const sy = Math.abs(n.y) > 0.25 ? Math.sign(n.y) : 0;
  if (sx === 0 && sy < 0) return 0; // N
  if (sx > 0 && sy < 0) return 1; // NE
  if (sx > 0 && sy === 0) return 2; // E
  if (sx > 0 && sy > 0) return 3; // SE
  if (sx === 0 && sy > 0) return 4; // S
  if (sx < 0 && sy > 0) return 5; // SW
  if (sx < 0 && sy === 0) return 6; // W
  return 7; // NW
}

function angleStepsBetween(d1: OctDir, d2: OctDir): number {
  const diff = Math.abs(d1 - d2);
  return Math.min(diff, 8 - diff);
}

interface BuildingObstacle {
  readonly center: Point2D;
  readonly coordKey: string;
  readonly lotHalfExtent: number;
}

function segmentHitsAnyBuilding(
  p0: Point2D,
  p1: Point2D,
  halfWidth: number,
  obstacles: readonly BuildingObstacle[],
): boolean {
  const margin = halfWidth + 0.04;
  for (const obs of obstacles) {
    if (segmentIntersectsExpandedAABB(p0, p1, obs.center.x, obs.center.y, obs.lotHalfExtent + margin)) {
      return true;
    }
  }
  return false;
}

interface StepEvaluation {
  readonly allowed: boolean;
  readonly extraCost: number;
  readonly lockNextStraight: boolean;
}

/**
 * Evaluate metric track clearance and crossing legality for one octilinear step `(p0 -> p1)`.
 * Enforces:
 * - Zero collinear/parallel overlap (`segmentToSegmentDistance >= (wA + wB)/2 + minGap`)
 * - Zero turns onto, at, or off a crossing with another bundle
 * - Zero grazing across another bundle's bend/endpoint
 */
function evaluateStepClearance(
  p0: Point2D,
  p1: Point2D,
  moveDir: OctDir,
  prevDir: OctDir | -1,
  trackWidth: number,
  minGap: number,
  elevation: 'ground' | 'overpass',
  spatialIndex: SegmentSpatialIndex,
  startPoint: Point2D,
  endPoint: Point2D,
): StepEvaluation {
  const myAxis = OCT_AXIS[moveDir]!;
  const nearby = spatialIndex.queryNear(p0, p1, trackWidth + 1.0);
  let crossingCount = 0;
  let lockNextStraight = false;
  const turnedHere = prevDir !== -1 && prevDir !== moveDir;

  for (const other of nearby) {
    if (other.elevation !== elevation) continue;

    if (other.axis === myAxis) {
      const reqSep =
        elevation === 'overpass'
          ? trackWidth / 2 +
            OVERPASS_FASCIA_EXTRA_HALF_WIDTH +
            other.width / 2 +
            OVERPASS_FASCIA_EXTRA_HALF_WIDTH +
            OVERPASS_HORIZONTAL_CLEARANCE
          : (trackWidth + other.width) / 2 + minGap;
      const d = segmentToSegmentDistance(p0, p1, other.p0, other.p1);
      if (d < reqSep - 1e-4) {
        return { allowed: false, extraCost: 0, lockNextStraight: false };
      }
      continue;
    }

    // Different axis: check whether this step genuinely crosses `other` or lands directly on `other`
    const hit = intersectSegmentsStrict(p0, p1, other.p0, other.p1, -1e-4);
    const p1DistToOther = pointToSegmentDistance(p1, other.p0, other.p1);
    const landsOnOther = p1DistToOther < 0.08;

    if (hit || landsOnOther) {
      // Never allow turning right into a crossing
      if (turnedHere) {
        return { allowed: false, extraCost: 0, lockNextStraight: false };
      }
      // Never cross right at the start/end launch points or right at a bend of `other`
      const hitPt = hit ? hit.point : p1;
      if (
        dist2D(hitPt, other.p0) < 0.32 ||
        dist2D(hitPt, other.p1) < 0.32 ||
        dist2D(hitPt, startPoint) < 0.2 ||
        dist2D(hitPt, endPoint) < 0.2
      ) {
        return { allowed: false, extraCost: 0, lockNextStraight: false };
      }
      // On the elevated overpass layer, forbid crossing another elevated bridge on the same deck
      if (elevation === 'overpass') {
        return { allowed: false, extraCost: 0, lockNextStraight: false };
      }
      // Charge crossing penalty strictly once per actual intersection (avoid charging on both arrival & departure)
      const startsOnOther = pointToSegmentDistance(p0, other.p0, other.p1) < 0.08;
      if (!startsOnOther) {
        crossingCount += 1;
      }
      // If landing directly on `other`, force the next step to continue straight through
      if (landsOnOther) {
        lockNextStraight = true;
      }
    }
  }

  return {
    allowed: true,
    extraCost: crossingCount * CROSSING_PENALTY,
    lockNextStraight,
  };
}

function searchOctilinearPath(
  startAtt: PerimeterAttachment,
  endAtt: PerimeterAttachment,
  trackWidth: number,
  minGap: number,
  elevation: 'ground' | 'overpass',
  obstacles: readonly BuildingObstacle[],
  spatialIndex: SegmentSpatialIndex,
  bounds: LatticeBounds,
  reservedAttachments: readonly PerimeterAttachment[],
  currentBundleKey: string,
  exclusionZone?: { readonly center: Point2D; readonly radius: number },
): Point2D[] | null {
  const halfWidth = trackWidth / 2;
  const startNode = !segmentHitsAnyBuilding(startAtt.point, startAtt.launchPoint, halfWidth, obstacles)
    ? startAtt.launchPoint
    : startAtt.point;
  const endNode = !segmentHitsAnyBuilding(endAtt.point, endAtt.launchPoint, halfWidth, obstacles)
    ? endAtt.launchPoint
    : endAtt.point;

  // Validate start/end stub segments against already-placed same-axis tracks
  const startStubCheck = evaluateStepClearance(
    startAtt.point,
    startNode,
    normalToOctDir(startAtt.outwardNormal),
    -1,
    trackWidth,
    minGap,
    elevation,
    spatialIndex,
    startAtt.point,
    endAtt.point,
  );
  if (!startStubCheck.allowed && !pointsEqual(startAtt.point, startNode)) {
    return null;
  }

  const sLat = toLattice(startNode);
  const eLat = toLattice(endNode);

  if (sLat.ix === eLat.ix && sLat.iz === eLat.iz) {
    return simplifyOctilinearWaypoints([startAtt.point, startNode, endAtt.point]);
  }

  const startDir: OctDir | -1 = pointsEqual(startAtt.point, startNode)
    ? -1
    : normalToOctDir(startAtt.outwardNormal);
  const goalInDir: OctDir = normalToOctDir({
    x: -endAtt.outwardNormal.x,
    y: -endAtt.outwardNormal.y,
  });

  const spanX = bounds.maxIx - bounds.minIx + 1;
  const spanZ = bounds.maxIz - bounds.minIz + 1;
  const blockedNode = new Uint8Array(spanX * spanZ);
  const halfMargin = halfWidth + 0.04;
  for (const obs of obstacles) {
    const ext = obs.lotHalfExtent + halfMargin;
    const x0 = Math.max(bounds.minIx, Math.floor((obs.center.x - ext) / INTERNAL_LATTICE_STEP));
    const x1 = Math.min(bounds.maxIx, Math.ceil((obs.center.x + ext) / INTERNAL_LATTICE_STEP));
    const z0 = Math.max(bounds.minIz, Math.floor((obs.center.y - ext) / INTERNAL_LATTICE_STEP));
    const z1 = Math.min(bounds.maxIz, Math.ceil((obs.center.y + ext) / INTERNAL_LATTICE_STEP));
    for (let ix = x0; ix <= x1; ix++) {
      const wx = ix * INTERNAL_LATTICE_STEP;
      if (Math.abs(wx - obs.center.x) > ext) continue;
      for (let iz = z0; iz <= z1; iz++) {
        const wz = iz * INTERNAL_LATTICE_STEP;
        if (Math.abs(wz - obs.center.y) <= ext) {
          blockedNode[(ix - bounds.minIx) * spanZ + (iz - bounds.minIz)] = 1;
        }
      }
    }
  }
  // Reserve other bundles' perimeter attachment and launch nodes so routes never bend over another driveway mouth
  const markReserved = (pt: Point2D) => {
    const lat = toLattice(pt);
    if (lat.ix < bounds.minIx || lat.ix > bounds.maxIx || lat.iz < bounds.minIz || lat.iz > bounds.maxIz) {
      return;
    }
    blockedNode[(lat.ix - bounds.minIx) * spanZ + (lat.iz - bounds.minIz)] = 1;
  };
  for (const att of reservedAttachments) {
    if (att.bundleKey === currentBundleKey) continue;
    markReserved(att.point);
    markReserved(att.launchPoint);
  }
  if (exclusionZone) {
    const exR = exclusionZone.radius;
    const ex0 = Math.max(bounds.minIx, Math.floor((exclusionZone.center.x - exR) / INTERNAL_LATTICE_STEP));
    const ex1 = Math.min(bounds.maxIx, Math.ceil((exclusionZone.center.x + exR) / INTERNAL_LATTICE_STEP));
    const ez0 = Math.max(bounds.minIz, Math.floor((exclusionZone.center.y - exR) / INTERNAL_LATTICE_STEP));
    const ez1 = Math.min(bounds.maxIz, Math.ceil((exclusionZone.center.y + exR) / INTERNAL_LATTICE_STEP));
    for (let ix = ex0; ix <= ex1; ix++) {
      const wx = ix * INTERNAL_LATTICE_STEP;
      for (let iz = ez0; iz <= ez1; iz++) {
        const wz = iz * INTERNAL_LATTICE_STEP;
        if (Math.hypot(wx - exclusionZone.center.x, wz - exclusionZone.center.y) <= exR) {
          blockedNode[(ix - bounds.minIx) * spanZ + (iz - bounds.minIz)] = 1;
        }
      }
    }
  }

  // Never block the bundle's own start/end launch nodes
  blockedNode[(sLat.ix - bounds.minIx) * spanZ + (sLat.iz - bounds.minIz)] = 0;
  blockedNode[(eLat.ix - bounds.minIx) * spanZ + (eLat.iz - bounds.minIz)] = 0;

  const stateKey = (ix: number, iz: number, dir: OctDir | -1, lock: 0 | 1): string =>
    `${ix},${iz},${dir},${lock}`;

  const runAStar = (
    hWeight: number,
    maxExpansions: number,
  ): { readonly path: Point2D[] | null; readonly exhaustedBudget: boolean } => {
    const open = new OctMinHeap();
    const bestG = new Map<string, number>();
    const cameFrom = new Map<
      string,
      { readonly ix: number; readonly iz: number; readonly dir: OctDir | -1; readonly lock: 0 | 1 }
    >();

    const h0 = octileHeuristic(sLat.ix, sLat.iz, eLat.ix, eLat.iz);
    open.push({
      f: Math.round(h0 * hWeight),
      g: 0,
      h: h0,
      ix: sLat.ix,
      iz: sLat.iz,
      dir: startDir,
      lockStraight: 0,
    });
    bestG.set(stateKey(sLat.ix, sLat.iz, startDir, 0), 0);

    let expansions = 0;

    while (open.length > 0 && expansions < maxExpansions) {
      const cur = open.pop()!;
      expansions += 1;

      if (cur.ix === eLat.ix && cur.iz === eLat.iz) {
        const raw: Point2D[] = [];
        let cx = cur.ix;
        let cz = cur.iz;
        let cdir: OctDir | -1 = cur.dir;
        let clock: 0 | 1 = cur.lockStraight;
        raw.push(fromLattice(cx, cz));
        while (true) {
          const parent = cameFrom.get(stateKey(cx, cz, cdir, clock));
          if (!parent) break;
          cx = parent.ix;
          cz = parent.iz;
          cdir = parent.dir;
          clock = parent.lock;
          raw.push(fromLattice(cx, cz));
        }
        raw.reverse();
        return {
          path: simplifyOctilinearWaypoints([startAtt.point, ...raw, endAtt.point]),
          exhaustedBudget: false,
        };
      }

      const curKey = stateKey(cur.ix, cur.iz, cur.dir, cur.lockStraight);
      const recG = bestG.get(curKey);
      if (recG !== undefined && recG < cur.g) continue;

      const p0 = fromLattice(cur.ix, cur.iz);

      for (let d = 0; d < 8; d++) {
        const nextDir = d as OctDir;
        if (cur.dir !== -1) {
          const stepAngle = angleStepsBetween(cur.dir, nextDir);
          if (stepAngle >= 3) continue; // Disallow 135° hairpin turns and 180° reversals
          if (cur.lockStraight === 1 && nextDir !== cur.dir) continue;
        }

        const nix = cur.ix + OCT_DX[nextDir]!;
        const niz = cur.iz + OCT_DZ[nextDir]!;
        if (nix < bounds.minIx || nix > bounds.maxIx || niz < bounds.minIz || niz > bounds.maxIz) {
          continue;
        }

        if (blockedNode[(nix - bounds.minIx) * spanZ + (niz - bounds.minIz)] === 1) {
          continue;
        }
        const p1 = fromLattice(nix, niz);
        if (OCT_DX[nextDir] !== 0 && OCT_DZ[nextDir] !== 0) {
          // For 45° diagonal steps, verify midpoint doesn't clip a building lot corner
          const midX = (p0.x + p1.x) * 0.5;
          const midY = (p0.y + p1.y) * 0.5;
          let clipped = false;
          for (const obs of obstacles) {
            const ext = obs.lotHalfExtent + halfMargin;
            if (Math.abs(midX - obs.center.x) <= ext && Math.abs(midY - obs.center.y) <= ext) {
              clipped = true;
              break;
            }
          }
          if (
            !clipped &&
            exclusionZone &&
            Math.hypot(midX - exclusionZone.center.x, midY - exclusionZone.center.y) <= exclusionZone.radius
          ) {
            clipped = true;
          }
          if (clipped) continue;
        }

        const evalRes = evaluateStepClearance(
          p0,
          p1,
          nextDir,
          cur.dir,
          trackWidth,
          minGap,
          elevation,
          spatialIndex,
          startNode,
          endNode,
        );
        if (!evalRes.allowed) continue;

        let stepCost = OCT_STEP_COST[nextDir]! + evalRes.extraCost;
        if (cur.dir !== -1 && cur.dir !== nextDir) {
          const ang = angleStepsBetween(cur.dir, nextDir);
          stepCost += ang === 1 ? TURN_45_PENALTY : TURN_90_PENALTY;
        }
        // Small alignment bonus when arriving at goal along clean inward normal
        if (nix === eLat.ix && niz === eLat.iz && nextDir !== goalInDir) {
          const endAng = angleStepsBetween(nextDir, goalInDir);
          if (endAng >= 3) continue;
          stepCost += endAng === 1 ? TURN_45_PENALTY : TURN_90_PENALTY;
        }

        const nextLock: 0 | 1 = evalRes.lockNextStraight ? 1 : 0;
        const ng = cur.g + stepCost;
        const nk = stateKey(nix, niz, nextDir, nextLock);
        const prevBest = bestG.get(nk);
        if (prevBest !== undefined && prevBest <= ng) continue;

        bestG.set(nk, ng);
        cameFrom.set(nk, { ix: cur.ix, iz: cur.iz, dir: cur.dir, lock: cur.lockStraight });
        const nh = octileHeuristic(nix, niz, eLat.ix, eLat.iz);
        open.push({
          f: ng + Math.round(nh * hWeight),
          g: ng,
          h: nh,
          ix: nix,
          iz: niz,
          dir: nextDir,
          lockStraight: nextLock,
        });
      }
    }

    return {
      path: null,
      exhaustedBudget: open.length > 0 && expansions >= maxExpansions,
    };
  };

  const stage1 = runAStar(1.0, MAX_ASTAR_EXPANSIONS);
  if (stage1.path || !stage1.exhaustedBudget) {
    return stage1.path;
  }

  // Stage 2: only runs when Stage 1 hit the expansion limit on long-chord boards (e.g. B2)
  const manhattan = Math.abs(sLat.ix - eLat.ix) + Math.abs(sLat.iz - eLat.iz);
  const stage2Budget = Math.min(10000, Math.max(4500, manhattan * 140));
  return runAStar(1.35, stage2Budget).path;
}

interface InternalBundle {
  readonly bundleKey: string;
  readonly loVertex: Vertex;
  readonly hiVertex: Vertex;
  readonly edges: readonly Edge[];
  readonly isReciprocal: boolean;
  readonly chordLength: number;
}

function registerBundleSegments(
  bundleKey: string,
  waypoints: readonly Point2D[],
  width: number,
  elevation: 'ground' | 'overpass',
  spatialIndex: SegmentSpatialIndex,
): void {
  for (let i = 0; i < waypoints.length - 1; i++) {
    const p0 = waypoints[i]!;
    const p1 = waypoints[i + 1]!;
    if (dist2D(p0, p1) <= 1e-5) continue;
    spatialIndex.add({
      bundleKey,
      p0,
      p1,
      axis: classifySegmentAxis(p0, p1),
      width,
      elevation,
    });
  }
}

export interface ExperimentalRouteOptions {
  readonly envelope?: EnvelopePreset;
  readonly board?: BoardPreset;
}

/**
 * Pure experimental octilinear non-merging router + rotation-invariant adaptive perimeter
 * + Crossing Zone & overpass resolver.
 *
 * Strictly zero Three.js/React imports; zero GraphData mutation; zero dependence on vertex/edge IDs
 * or creation/insertion order for geometry.
 */
export function computeExperimentalOctilinearNetwork(
  graph: GraphData,
  options?: ExperimentalRouteOptions,
): ExperimentalRoutingResult {
  const envelope: RoadEnvelopeSpec = ROAD_ENVELOPE_SPECS[options?.envelope ?? 'W2'];
  const board: BoardConfigSpec = BOARD_CONFIG_SPECS[options?.board ?? 'B1'];
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const directed = graph.settings.directed;

  // 1. Group logical edges into canonical geometric bundles (never keyed by vertex.id or edge.id!)
  const bundleMap = new Map<
    string,
    { loVertex: Vertex; hiVertex: Vertex; edges: Edge[] }
  >();

  for (const edge of graph.edges) {
    if (edge.sourceId === edge.targetId) continue;
    const u = vertexById.get(edge.sourceId);
    const v = vertexById.get(edge.targetId);
    if (!u || !v) continue;
    const key = canonicalBundleKey(u.position, v.position);
    const [loVertex, hiVertex] = comparePoints(u.position, v.position) <= 0 ? [u, v] : [v, u];
    let entry = bundleMap.get(key);
    if (!entry) {
      entry = { loVertex, hiVertex, edges: [] };
      bundleMap.set(key, entry);
    }
    entry.edges.push(edge);
  }

  // Sort bundles strictly by geometry: shorter chords first, then canonical endpoint coordinates
  const bundles: InternalBundle[] = [...bundleMap.entries()]
    .map(([bundleKey, b]) => {
      // Deterministic edge order inside reciprocal bundle: lo->hi first, then hi->lo
      const sortedEdges = [...b.edges].sort((ea, eb) => {
        const aForward = ea.sourceId === b.loVertex.id ? 0 : 1;
        const bForward = eb.sourceId === b.loVertex.id ? 0 : 1;
        return aForward - bForward;
      });
      return {
        bundleKey,
        loVertex: b.loVertex,
        hiVertex: b.hiVertex,
        edges: sortedEdges,
        isReciprocal: directed && sortedEdges.length === 2,
        chordLength: dist2D(b.loVertex.position, b.hiVertex.position),
      };
    })
    .sort((a, b) => {
      const lenDiff = Math.round((a.chordLength - b.chordLength) * 1000);
      if (lenDiff !== 0) return lenDiff;
      const loCmp = comparePoints(a.loVertex.position, b.loVertex.position);
      if (loCmp !== 0) return loCmp;
      return comparePoints(a.hiVertex.position, b.hiVertex.position);
    });

  // 2. Build incident bundle lists per vertex (purely coordinate-sorted)
  const incidentByVertexId = new Map<string, IncidentBundleRef[]>();
  for (const v of graph.vertices) {
    incidentByVertexId.set(v.id, []);
  }
  for (const bundle of bundles) {
    incidentByVertexId.get(bundle.loVertex.id)?.push({
      bundleKey: bundle.bundleKey,
      neighborCenter: bundle.hiVertex.position,
      isReciprocal: bundle.isReciprocal,
    });
    incidentByVertexId.get(bundle.hiVertex.id)?.push({
      bundleKey: bundle.bundleKey,
      neighborCenter: bundle.loVertex.position,
      isReciprocal: bundle.isReciprocal,
    });
  }

  // 3. Allocate rotation-invariant adaptive perimeters (sorted strictly by vertex coordinates)
  const sortedVertices = [...graph.vertices].sort((a, b) => comparePoints(a.position, b.position));
  const perimeters: VertexAccessPerimeter[] = [];
  const perimetersByVertexId = new Map<string, VertexAccessPerimeter>();
  const attachmentLookup = new Map<string, PerimeterAttachment>();

  for (const v of sortedVertices) {
    const perim = allocateVertexAccessPerimeter(
      v,
      incidentByVertexId.get(v.id) ?? [],
      sortedVertices,
      envelope,
      board,
    );
    perimeters.push(perim);
    perimetersByVertexId.set(v.id, perim);
    for (const att of perim.attachments) {
      attachmentLookup.set(`${v.id}::${att.bundleKey}`, att);
    }
  }

  // 4. Build lattice bounds & rotation-invariant building obstacles
  const halfW = board.width / 2;
  const halfD = board.depth / 2;
  const bounds: LatticeBounds = {
    minIx: Math.ceil((-halfW + 0.5) / INTERNAL_LATTICE_STEP),
    maxIx: Math.floor((halfW - 0.5) / INTERNAL_LATTICE_STEP),
    minIz: Math.ceil((-halfD + 0.5) / INTERNAL_LATTICE_STEP),
    maxIz: Math.floor((halfD - 0.5) / INTERNAL_LATTICE_STEP),
  };

  const obstacles: BuildingObstacle[] = sortedVertices.map((v) => ({
    center: v.position,
    coordKey: pointKey(v.position),
    lotHalfExtent: board.lotHalfExtent,
  }));

  // 5. Route each bundle independently with strict non-merging metric clearance reservation
  const allAttachments: PerimeterAttachment[] = [];
  for (const perim of perimeters) {
    allAttachments.push(...perim.attachments);
  }
  const spatialIndex = new SegmentSpatialIndex();
  const rawBundles: RawRoutedBundle[] = [];
  const initialRoutes: OctilinearRoute[] = [];

  for (const bundle of bundles) {
    const loAtt = attachmentLookup.get(`${bundle.loVertex.id}::${bundle.bundleKey}`);
    const hiAtt = attachmentLookup.get(`${bundle.hiVertex.id}::${bundle.bundleKey}`);
    if (!loAtt || !hiAtt) continue;

    const nominalWidth = bundle.isReciprocal ? envelope.reciprocalTotalWidth : envelope.totalWidth;
    const nominalAsphalt = bundle.isReciprocal
      ? envelope.reciprocalLaneAsphaltWidth * 2 + envelope.reciprocalDividerWidth
      : envelope.asphaltWidth;
    const nominalCurb = envelope.curbWidth;

    const narrowedWidth = bundle.isReciprocal
      ? Math.max(0.56, envelope.reciprocalTotalWidth - 0.1)
      : envelope.narrowedTotalWidth;
    const narrowedAsphalt = bundle.isReciprocal
      ? Math.max(0.44, nominalAsphalt - 0.08)
      : envelope.narrowedAsphaltWidth;
    const narrowedCurb = envelope.narrowedCurbWidth;

    const perimeterNarrowed =
      !bundle.isReciprocal &&
      (loAtt.trackWidth < envelope.totalWidth - 1e-4 || hiAtt.trackWidth < envelope.totalWidth - 1e-4);

    let chosenPath: Point2D[] | null = null;
    let status: RouteStatus = 'nominal';
    let statusReason = 'Independent non-merging ground route at nominal width.';
    let usedWidth = nominalWidth;
    let usedAsphalt = nominalAsphalt;
    let usedCurb = nominalCurb;
    let elevation: 'ground' | 'overpass' = 'ground';

    // Pass 1: Nominal width on ground
    if (!perimeterNarrowed) {
      chosenPath = searchOctilinearPath(
        loAtt,
        hiAtt,
        nominalWidth,
        envelope.minVisibleGap,
        'ground',
        obstacles,
        spatialIndex,
        bounds,
        allAttachments,
        bundle.bundleKey,
      );
    }

    // Pass 2 (Escalation Step 3): Narrowed width while preserving visible separation
    if (!chosenPath) {
      chosenPath = searchOctilinearPath(
        loAtt,
        hiAtt,
        narrowedWidth,
        envelope.narrowedMinGap,
        'ground',
        obstacles,
        spatialIndex,
        bounds,
        allAttachments,
        bundle.bundleKey,
      );
      if (chosenPath) {
        status = 'narrowed';
        statusReason = perimeterNarrowed
          ? 'Escalation Step 1/3: perimeter congestion narrowed independent track while maintaining visible gap.'
          : 'Escalation Step 3: corridor congestion narrowed independent track while maintaining visible gap.';
        usedWidth = narrowedWidth;
        usedAsphalt = narrowedAsphalt;
        usedCurb = narrowedCurb;
      }
    }

    // Pass 3 (Escalation Step 5): Explicit grade-separated overpass when ground horizontal capacity is full
    if (!chosenPath) {
      chosenPath = searchOctilinearPath(
        loAtt,
        hiAtt,
        narrowedWidth,
        envelope.narrowedMinGap,
        'overpass',
        obstacles,
        spatialIndex,
        bounds,
        allAttachments,
        bundle.bundleKey,
      );
      if (chosenPath) {
        status = 'grade_separated';
        statusReason = 'Escalation Step 5: ground corridor capacity saturated; routed independently on elevated overpass.';
        usedWidth = narrowedWidth;
        usedAsphalt = narrowedAsphalt;
        usedCurb = narrowedCurb;
        elevation = 'overpass';
      }
    }

    // Pass 4: Explicit unresolved physical capacity failure (NEVER merge silently!)
    if (!chosenPath) {
      status = 'unresolved_capacity';
      statusReason =
        'Physical capacity exhausted on board without violating non-merging separation; logical edge preserved.';
      chosenPath = [loAtt.point, loAtt.launchPoint, hiAtt.launchPoint, hiAtt.point];
      usedWidth = narrowedWidth;
      usedAsphalt = narrowedAsphalt;
      usedCurb = narrowedCurb;
      elevation = 'overpass';
    } else {
      registerBundleSegments(bundle.bundleKey, chosenPath, usedWidth, elevation, spatialIndex);
    }

    rawBundles.push({
      bundleKey: bundle.bundleKey,
      edgeIds: bundle.edges.map((e) => e.id),
      waypoints: chosenPath,
      elevation,
      envelopeWidth: usedWidth,
    });

    const laneCenterShift = bundle.isReciprocal
      ? envelope.reciprocalLaneAsphaltWidth / 2 + envelope.reciprocalDividerWidth / 2
      : 0;

    for (const edge of bundle.edges) {
      const forward = edge.sourceId === bundle.loVertex.id;
      const edgeWaypoints = forward ? chosenPath : [...chosenPath].reverse();
      const srcAtt = forward ? loAtt : hiAtt;
      const tgtAtt = forward ? hiAtt : loAtt;
      // Right-hand driving lane offset in each edge's own travel direction -> always opposite physical lanes
      const laneOffset = bundle.isReciprocal ? laneCenterShift : 0;
      const segments = buildSegmentsWithOverpassSpans(edgeWaypoints, elevation, []);

      initialRoutes.push({
        edgeId: edge.id,
        bundleKey: bundle.bundleKey,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        weight: edge.weight,
        directed,
        isReciprocal: bundle.isReciprocal,
        laneOffset,
        envelopeWidth: usedWidth,
        asphaltWidth: usedAsphalt,
        curbWidth: usedCurb,
        status,
        statusReason,
        sourceAttachment: srcAtt,
        targetAttachment: tgtAtt,
        waypoints: edgeWaypoints,
        segments,
        crossingZoneIds: [],
      });
    }
  }

  // 6. Resolve Crossing Zones & congested overpass fallbacks (with bounded ground-detour option)
  const bundleRouteMeta = new Map<
    string,
    {
      readonly loAtt: PerimeterAttachment;
      readonly hiAtt: PerimeterAttachment;
      readonly usedWidth: number;
      readonly usedMinGap: number;
    }
  >();
  for (let i = 0; i < rawBundles.length; i++) {
    const rb = rawBundles[i]!;
    const routeSample = initialRoutes.find((r) => r.bundleKey === rb.bundleKey);
    const bMeta = bundles[i]!;
    const loAtt = attachmentLookup.get(`${bMeta.loVertex.id}::${rb.bundleKey}`)!;
    const hiAtt = attachmentLookup.get(`${bMeta.hiVertex.id}::${rb.bundleKey}`)!;
    bundleRouteMeta.set(rb.bundleKey, {
      loAtt,
      hiAtt,
      usedWidth: rb.envelopeWidth,
      usedMinGap: routeSample?.status === 'narrowed' ? envelope.narrowedMinGap : envelope.minVisibleGap,
    });
  }

  const polylineLength = (pts: readonly Point2D[]): number => {
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) total += dist2D(pts[i]!, pts[i + 1]!);
    return total;
  };

  const countGroundCrossingsFor = (
    bk: string,
    waypoints: readonly Point2D[],
    others: readonly RawRoutedBundle[],
  ): number => {
    let count = 0;
    for (const o of others) {
      if (o.bundleKey === bk || o.elevation !== 'ground') continue;
      for (let i = 0; i < waypoints.length - 1; i++) {
        for (let j = 0; j < o.waypoints.length - 1; j++) {
          if (intersectSegmentsStrict(waypoints[i]!, waypoints[i + 1]!, o.waypoints[j]!, o.waypoints[j + 1]!, 1e-4)) {
            count += 1;
          }
        }
      }
    }
    return count;
  };

  const detouredBundles = new Set<string>();
  const tryGroundDetour = (
    bundleKey: string,
    zoneCenter: Point2D,
    zoneRadius: number,
  ): readonly Point2D[] | null => {
    if (detouredBundles.has(bundleKey)) return null;
    const rb = rawBundles.find((b) => b.bundleKey === bundleKey);
    const meta = bundleRouteMeta.get(bundleKey);
    if (!rb || !meta || rb.elevation !== 'ground') return null;

    const tempIndex = new SegmentSpatialIndex();
    for (const other of rawBundles) {
      if (other.bundleKey === bundleKey) continue;
      registerBundleSegments(other.bundleKey, other.waypoints, other.envelopeWidth, other.elevation, tempIndex);
    }

    const detourPath = searchOctilinearPath(
      meta.loAtt,
      meta.hiAtt,
      meta.usedWidth,
      meta.usedMinGap,
      'ground',
      obstacles,
      tempIndex,
      bounds,
      allAttachments,
      bundleKey,
      { center: zoneCenter, radius: zoneRadius + envelope.totalWidth + 0.35 },
    );
    if (!detourPath) return null;

    const origLen = polylineLength(rb.waypoints);
    const detLen = polylineLength(detourPath);
    if (detLen > origLen * 1.15 + 1e-4) return null;

    const origCross = countGroundCrossingsFor(bundleKey, rb.waypoints, rawBundles);
    const detCross = countGroundCrossingsFor(bundleKey, detourPath, rawBundles);
    if (detCross > origCross) return null;

    const baselineCz = resolveCrossingZones(rawBundles, initialRoutes, envelope);
    const candidateBundles = rawBundles.map((b) =>
      b.bundleKey === bundleKey ? { ...b, waypoints: detourPath } : b,
    );
    const candidateRoutes = initialRoutes.map((r) => {
      if (r.bundleKey !== bundleKey) return r;
      const forward = r.sourceId === bundles.find((b) => b.bundleKey === bundleKey)!.loVertex.id;
      const edgeWaypoints = forward ? detourPath : [...detourPath].reverse();
      return {
        ...r,
        waypoints: edgeWaypoints,
        segments: buildSegmentsWithOverpassSpans(edgeWaypoints, 'ground', []),
      };
    });
    const candidateCz = resolveCrossingZones(candidateBundles, candidateRoutes, envelope);
    const candFallbackZones = candidateCz.crossingZones.filter((z) => z.resolution === 'overpass_fallback').length;
    const baseFallbackZones = baselineCz.crossingZones.filter((z) => z.resolution === 'overpass_fallback').length;
    const candUnresolved = candidateCz.updatedRoutes.filter((r) => r.status === 'unresolved_capacity').length;
    if (candUnresolved > 0 || candFallbackZones > baseFallbackZones) return null;

    detouredBundles.add(bundleKey);
    return detourPath;
  };

  let czResult = resolveCrossingZones(rawBundles, initialRoutes, envelope, { tryGroundDetour });
  while (czResult.detourApplied) {
    const { bundleKey, waypoints } = czResult.detourApplied;
    const bundleEntry = bundles.find((b) => b.bundleKey === bundleKey)!;
    for (let i = 0; i < rawBundles.length; i++) {
      if (rawBundles[i]!.bundleKey === bundleKey) {
        rawBundles[i] = { ...rawBundles[i]!, waypoints };
      }
    }
    for (let i = 0; i < initialRoutes.length; i++) {
      const r = initialRoutes[i]!;
      if (r.bundleKey !== bundleKey) continue;
      const forward = r.sourceId === bundleEntry.loVertex.id;
      const edgeWaypoints = forward ? waypoints : [...waypoints].reverse();
      initialRoutes[i] = {
        ...r,
        waypoints: edgeWaypoints,
        segments: buildSegmentsWithOverpassSpans(edgeWaypoints, 'ground', []),
      };
    }
    czResult = resolveCrossingZones(rawBundles, initialRoutes, envelope, { tryGroundDetour });
  }
  const { crossingZones, updatedRoutes, pairwiseIntersectionCount } = czResult;

  const routesByEdgeId = new Map(updatedRoutes.map((r) => [r.edgeId, r]));

  // 7. Compute honest geometric clearance diagnostics report
  const minOrthogonalSteps = Math.ceil((envelope.totalWidth + envelope.minVisibleGap) / INTERNAL_LATTICE_STEP);
  const minOrthogonalPitch = Number((minOrthogonalSteps * INTERNAL_LATTICE_STEP).toFixed(4));
  const diagStepPerp = INTERNAL_LATTICE_STEP * Math.SQRT1_2;
  const minDiagonalSteps = Math.ceil((envelope.totalWidth + envelope.minVisibleGap) / diagStepPerp);
  const minDiagonalPitch = Number((minDiagonalSteps * diagStepPerp).toFixed(4));

  const unresolvedEdgeIds = updatedRoutes
    .filter((r) => r.status === 'unresolved_capacity')
    .map((r) => r.edgeId);

  const clearanceReport: ClearanceReport = {
    latticeStep: INTERNAL_LATTICE_STEP,
    envelopeId: envelope.id,
    boardId: board.id,
    nominalTrackWidth: envelope.totalWidth,
    nominalAsphaltWidth: envelope.asphaltWidth,
    nominalCurbWidth: envelope.curbWidth,
    reciprocalTotalWidth: envelope.reciprocalTotalWidth,
    minOrthogonalPitch,
    minDiagonalPitch,
    effectiveOrthogonalGap: Number((minOrthogonalPitch - envelope.totalWidth).toFixed(4)),
    effectiveDiagonalGap: Number((minDiagonalPitch - envelope.totalWidth).toFixed(4)),
    buildingClearanceMargin: Number(
      (board.lotHalfExtent - board.maxRotatedBuildingHalfExtent).toFixed(4),
    ),
    routeCount: updatedRoutes.length,
    nominalRouteCount: updatedRoutes.filter((r) => r.status === 'nominal').length,
    narrowedRouteCount: updatedRoutes.filter((r) => r.status === 'narrowed').length,
    gradeSeparatedRouteCount: updatedRoutes.filter((r) => r.status === 'grade_separated').length,
    unresolvedRouteCount: unresolvedEdgeIds.length,
    unresolvedEdgeIds,
    crossingZoneCount: crossingZones.length,
    atGradeZoneCount: crossingZones.filter((z) => z.resolution === 'at_grade').length,
    overpassFallbackZoneCount: crossingZones.filter((z) => z.resolution === 'overpass_fallback').length,
    pairwiseIntersectionCount,
    minNonCrossingSeparation: computeMinNonCrossingSeparation(rawBundles),
  };

  return {
    envelope,
    board,
    perimeters,
    perimetersByVertexId,
    routes: updatedRoutes,
    routesByEdgeId,
    crossingZones,
    clearanceReport,
  };
}
