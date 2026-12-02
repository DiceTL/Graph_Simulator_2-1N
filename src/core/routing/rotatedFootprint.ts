import type { Point2D } from '../graph/index.ts';
import type { GridCell } from './roadRouter.ts';
import { ROAD_GRID_CELL_SIZE } from './roadRouter.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  DEFAULT_BUILDABLE_AREA,
  type BuildableAreaDimensions,
} from './simpleRouter.ts';

/**
 * Eight discrete building orientations in degrees (ADR-011).
 * Arbitrary continuous rotations are forbidden.
 */
export const DISCRETE_ORIENTATIONS = [0, 45, 90, 135, 180, 225, 270, 315] as const;

export type DiscreteOrientation = (typeof DISCRETE_ORIENTATIONS)[number];

export type LocalAccessSide = 'front' | 'right' | 'back' | 'left';

export type WorldCompassDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type DiagonalCornerBit = 1 | 2 | 4 | 8;

export interface RotatedFootprintOBB {
  readonly center: Point2D;
  readonly orientation: DiscreteOrientation;
  readonly halfWidth: number;
  readonly halfDepth: number;
  /** World-space unit vector of local +X (Right). */
  readonly axisX: Point2D;
  /** World-space unit vector of local +Z (Front). */
  readonly axisZ: Point2D;
  /** Exact 4 footprint corners in deterministic CCW order in (x, y). */
  readonly corners: readonly [Point2D, Point2D, Point2D, Point2D];
}

export interface FootprintAABB {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
}

export interface BuildingAccessSideInfo {
  readonly localSide: LocalAccessSide;
  readonly worldDirection: WorldCompassDirection;
  readonly anchor: Point2D;
  readonly normal: Point2D;
  readonly tangent: Point2D;
  readonly edgeStart: Point2D;
  readonly edgeEnd: Point2D;
  readonly isDiagonal: boolean;
}

export interface AccessTransitionInfo {
  readonly side: BuildingAccessSideInfo;
  readonly receivingCell: GridCell;
  readonly receivingCorner: { readonly sx: -1 | 1; readonly sz: -1 | 1 } | null;
}

export interface BuildingPairClearanceResult {
  readonly footprintsOverlap: boolean;
  readonly aabbsOverlap: boolean;
  readonly distance: number;
  readonly meetsClearance: boolean;
}

export interface RotatedFootprintAnalysis {
  readonly footprint: RotatedFootprintOBB;
  readonly aabb: FootprintAABB;
  readonly aabbCells: readonly GridCell[];
  readonly centerInsideCells: readonly GridCell[];
  readonly areaIntersectingCells: readonly GridCell[];
  readonly areaOnlyCells: readonly GridCell[];
  readonly clearanceCells: readonly GridCell[];
  readonly clearanceMargin: number;
  readonly accessSides: readonly BuildingAccessSideInfo[];
}

export const DEFAULT_ROAD_CURB_CLEARANCE = 0.5;

const GEOM_EPS = 1e-9;

interface TrigEntry {
  readonly cos: number;
  readonly sin: number;
}

/** Exact trig lookup table for the 8 discrete angles so cardinals have zero FP noise. */
const DISCRETE_TRIG: Readonly<Record<DiscreteOrientation, TrigEntry>> = {
  0: { cos: 1, sin: 0 },
  45: { cos: Math.SQRT1_2, sin: Math.SQRT1_2 },
  90: { cos: 0, sin: 1 },
  135: { cos: -Math.SQRT1_2, sin: Math.SQRT1_2 },
  180: { cos: -1, sin: 0 },
  225: { cos: -Math.SQRT1_2, sin: -Math.SQRT1_2 },
  270: { cos: 0, sin: -1 },
  315: { cos: Math.SQRT1_2, sin: -Math.SQRT1_2 },
};

const COMPASS_MAP: Readonly<
  Record<DiscreteOrientation, Readonly<Record<LocalAccessSide, WorldCompassDirection>>>
> = {
  0: { front: 'S', right: 'E', back: 'N', left: 'W' },
  45: { front: 'SE', right: 'NE', back: 'NW', left: 'SW' },
  90: { front: 'E', right: 'N', back: 'W', left: 'S' },
  135: { front: 'NE', right: 'NW', back: 'SW', left: 'SE' },
  180: { front: 'N', right: 'W', back: 'S', left: 'E' },
  225: { front: 'NW', right: 'SW', back: 'SE', left: 'NE' },
  270: { front: 'W', right: 'S', back: 'E', left: 'N' },
  315: { front: 'SW', right: 'SE', back: 'NE', left: 'NW' },
};

const LOCAL_SIDE_DEFS: readonly {
  readonly localSide: LocalAccessSide;
  readonly lx: number;
  readonly lz: number;
  readonly tx: number;
  readonly tz: number;
}[] = [
  { localSide: 'front', lx: 0, lz: 1, tx: 1, tz: 0 },
  { localSide: 'right', lx: 1, lz: 0, tx: 0, tz: -1 },
  { localSide: 'back', lx: 0, lz: -1, tx: -1, tz: 0 },
  { localSide: 'left', lx: -1, lz: 0, tx: 0, tz: 1 },
];

export function isDiscreteOrientation(value: number): value is DiscreteOrientation {
  return (
    Number.isFinite(value) &&
    (DISCRETE_ORIENTATIONS as readonly number[]).includes(value)
  );
}

export function assertDiscreteOrientation(value: number): DiscreteOrientation {
  if (!isDiscreteOrientation(value)) {
    throw new RangeError(
      `Invalid building orientation "${String(value)}". Expected one of: ${DISCRETE_ORIENTATIONS.join(', ')}.`,
    );
  }
  return value;
}

export function isDiagonalOrientation(orientation: DiscreteOrientation): boolean {
  return orientation % 90 !== 0;
}

function localToWorld(
  center: Point2D,
  lx: number,
  lz: number,
  trig: TrigEntry,
): Point2D {
  return {
    x: center.x + lx * trig.cos + lz * trig.sin,
    y: center.y - lx * trig.sin + lz * trig.cos,
  };
}

function compareGridCells(a: GridCell, b: GridCell): number {
  return a.gz - b.gz || a.gx - b.gx;
}

function cellKey(cell: GridCell): string {
  return `${cell.gx},${cell.gz}`;
}

/**
 * Concept A: Exact 2D rotated building footprint polygon (OBB).
 * Matches Three.js `group.rotation.y = degToRad(orientation)` in the `(x, z)` ground plane.
 */
export function createRotatedFootprintOBB(
  center: Point2D,
  orientation: DiscreteOrientation,
  halfWidth = BUILDING_HALF_FOOTPRINT,
  halfDepth = BUILDING_HALF_FOOTPRINT,
): RotatedFootprintOBB {
  assertDiscreteOrientation(orientation);
  const trig = DISCRETE_TRIG[orientation];
  const axisX: Point2D = { x: trig.cos, y: -trig.sin };
  const axisZ: Point2D = { x: trig.sin, y: trig.cos };

  // Deterministic CCW order in (x, y): (+X,+Z), (+X,-Z), (-X,-Z), (-X,+Z)
  const corners: [Point2D, Point2D, Point2D, Point2D] = [
    localToWorld(center, halfWidth, halfDepth, trig),
    localToWorld(center, halfWidth, -halfDepth, trig),
    localToWorld(center, -halfWidth, -halfDepth, trig),
    localToWorld(center, -halfWidth, halfDepth, trig),
  ];

  return {
    center: { x: center.x, y: center.y },
    orientation,
    halfWidth,
    halfDepth,
    axisX,
    axisZ,
    corners,
  };
}

export function isPointInFootprint(
  point: Point2D,
  obb: RotatedFootprintOBB,
  includeBoundary = true,
): boolean {
  const dx = point.x - obb.center.x;
  const dy = point.y - obb.center.y;
  const projX = Math.abs(dx * obb.axisX.x + dy * obb.axisX.y);
  const projZ = Math.abs(dx * obb.axisZ.x + dy * obb.axisZ.y);
  const tol = includeBoundary ? GEOM_EPS : -GEOM_EPS;
  return projX <= obb.halfWidth + tol && projZ <= obb.halfDepth + tol;
}

/**
 * Concept B: Circumscribed axis-aligned bounding box (AABB) of the rotated footprint.
 * Used for broad-phase culling only — never as the actual occupied footprint.
 */
export function computeFootprintAABB(obb: RotatedFootprintOBB): FootprintAABB {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of obb.corners) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function doAABBsOverlap(
  a: FootprintAABB,
  b: FootprintAABB,
  includeTouching = false,
): boolean {
  if (includeTouching) {
    return (
      a.minX <= b.maxX + GEOM_EPS &&
      a.maxX >= b.minX - GEOM_EPS &&
      a.minY <= b.maxY + GEOM_EPS &&
      a.maxY >= b.minY - GEOM_EPS
    );
  }
  return (
    a.minX < b.maxX - GEOM_EPS &&
    a.maxX > b.minX + GEOM_EPS &&
    a.minY < b.maxY - GEOM_EPS &&
    a.maxY > b.minY + GEOM_EPS
  );
}

/**
 * Enumerate integer-centered 1.0x1.0 grid cells whose physical square overlaps `aabb`.
 * Explicitly represents the naive AABB cell cover (e.g., 5x5 = 25 cells at 45°), NOT actual occupancy.
 */
export function getAABBCoveredCells(
  aabb: FootprintAABB,
  cellSize = ROAD_GRID_CELL_SIZE,
): readonly GridCell[] {
  const half = cellSize / 2;
  const minGx = Math.ceil((aabb.minX + GEOM_EPS - half) / cellSize);
  const maxGx = Math.floor((aabb.maxX - GEOM_EPS + half) / cellSize);
  const minGz = Math.ceil((aabb.minY + GEOM_EPS - half) / cellSize);
  const maxGz = Math.floor((aabb.maxY - GEOM_EPS + half) / cellSize);

  const cells: GridCell[] = [];
  for (let gz = minGz; gz <= maxGz; gz++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      cells.push({ gx, gz });
    }
  }
  return cells;
}

/** Project an OBB onto a unit axis and return half-extent radius. */
function obbRadiusOnAxis(obb: RotatedFootprintOBB, axis: Point2D): number {
  return (
    obb.halfWidth * Math.abs(obb.axisX.x * axis.x + obb.axisX.y * axis.y) +
    obb.halfDepth * Math.abs(obb.axisZ.x * axis.x + obb.axisZ.y * axis.y)
  );
}

/**
 * Exact 2D SAT overlap test between two rotated OBB footprints.
 * Performs broad-phase AABB rejection first, then tests all 4 SAT axes.
 */
export function doFootprintsOverlap(
  a: RotatedFootprintOBB,
  b: RotatedFootprintOBB,
  includeTouching = false,
): boolean {
  const aabbA = computeFootprintAABB(a);
  const aabbB = computeFootprintAABB(b);
  if (!doAABBsOverlap(aabbA, aabbB, includeTouching)) {
    return false;
  }

  const dx = b.center.x - a.center.x;
  const dy = b.center.y - a.center.y;
  const axes: readonly Point2D[] = [a.axisX, a.axisZ, b.axisX, b.axisZ];

  for (const axis of axes) {
    const centerDist = Math.abs(dx * axis.x + dy * axis.y);
    const radiusSum = obbRadiusOnAxis(a, axis) + obbRadiusOnAxis(b, axis);
    const gap = centerDist - radiusSum;
    if (includeTouching ? gap > GEOM_EPS : gap >= -GEOM_EPS) {
      return false;
    }
  }
  return true;
}

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < GEOM_EPS * GEOM_EPS) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

/**
 * Exact 2D Euclidean distance between two OBB footprints (0 if overlapping or touching).
 */
export function getFootprintDistance(
  a: RotatedFootprintOBB,
  b: RotatedFootprintOBB,
): number {
  if (doFootprintsOverlap(a, b, true)) {
    return 0;
  }
  let minDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const pA = a.corners[i]!;
    const pB = b.corners[i]!;
    for (let j = 0; j < 4; j++) {
      const b0 = b.corners[j]!;
      const b1 = b.corners[(j + 1) % 4]!;
      const d1 = pointToSegmentDist(pA, b0, b1);
      if (d1 < minDist) minDist = d1;

      const a0 = a.corners[j]!;
      const a1 = a.corners[(j + 1) % 4]!;
      const d2 = pointToSegmentDist(pB, a0, a1);
      if (d2 < minDist) minDist = d2;
    }
  }
  return minDist;
}

export function isFootprintWithinBuildableArea(
  obb: RotatedFootprintOBB,
  area: BuildableAreaDimensions = DEFAULT_BUILDABLE_AREA,
): boolean {
  const halfW = area.width / 2;
  const halfD = area.depth / 2;
  for (const c of obb.corners) {
    if (
      c.x < -halfW - GEOM_EPS ||
      c.x > halfW + GEOM_EPS ||
      c.y < -halfD - GEOM_EPS ||
      c.y > halfD + GEOM_EPS
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Concept C: Grid cells whose centers `(gx * cellSize, gz * cellSize)` lie inside `obb`.
 * At 45° centered on (0,0), this produces the 13-cell diamond (not a complete collision boundary).
 */
export function getCenterInsideCells(
  obb: RotatedFootprintOBB,
  cellSize = ROAD_GRID_CELL_SIZE,
): readonly GridCell[] {
  const aabb = computeFootprintAABB(obb);
  const minGx = Math.floor((aabb.minX - GEOM_EPS) / cellSize);
  const maxGx = Math.ceil((aabb.maxX + GEOM_EPS) / cellSize);
  const minGz = Math.floor((aabb.minY - GEOM_EPS) / cellSize);
  const maxGz = Math.ceil((aabb.maxY + GEOM_EPS) / cellSize);

  const cells: GridCell[] = [];
  for (let gz = minGz; gz <= maxGz; gz++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      if (isPointInFootprint({ x: gx * cellSize, y: gz * cellSize }, obb, true)) {
        cells.push({ gx, gz });
      }
    }
  }
  cells.sort(compareGridCells);
  return cells;
}

/**
 * Exact 2D SAT intersection between `obb` and a single 1.0x1.0 grid cell centered at `(gx*s, gz*s)`.
 * When `includeTouching === false`, flush edge/corner contact returns `false`.
 */
export function doesFootprintIntersectCell(
  obb: RotatedFootprintOBB,
  cell: GridCell,
  cellSize = ROAD_GRID_CELL_SIZE,
  includeTouching = false,
): boolean {
  const halfCell = cellSize / 2;
  const cx = cell.gx * cellSize;
  const cy = cell.gz * cellSize;
  const dx = cx - obb.center.x;
  const dy = cy - obb.center.y;

  const axes: readonly Point2D[] = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    obb.axisX,
    obb.axisZ,
  ];

  for (const axis of axes) {
    const centerDist = Math.abs(dx * axis.x + dy * axis.y);
    const cellRadius = halfCell * (Math.abs(axis.x) + Math.abs(axis.y));
    const obbRadius = obbRadiusOnAxis(obb, axis);
    const gap = centerDist - (cellRadius + obbRadius);
    if (includeTouching ? gap > GEOM_EPS : gap >= -GEOM_EPS) {
      return false;
    }
  }
  return true;
}

/**
 * Concept D: Grid cells whose physical 1.0x1.0 areas intersect `obb`.
 * At 45° centered on (0,0), this produces 21 cells (13 center-inside + 8 edge-clipped),
 * strictly excluding the 4 diagonal corner cells (±2, ±2) and strictly smaller than the 5x5 AABB.
 */
export function getAreaIntersectingCells(
  obb: RotatedFootprintOBB,
  cellSize = ROAD_GRID_CELL_SIZE,
): readonly GridCell[] {
  const aabb = computeFootprintAABB(obb);
  const candidates = getAABBCoveredCells(aabb, cellSize);
  const cells = candidates.filter((cell) =>
    doesFootprintIntersectCell(obb, cell, cellSize, false),
  );
  cells.sort(compareGridCells);
  return cells;
}

/**
 * Concept E helper: Inflate an OBB footprint by `margin` on all 4 sides without changing center/orientation.
 */
export function inflateFootprint(
  obb: RotatedFootprintOBB,
  margin: number,
): RotatedFootprintOBB {
  return createRotatedFootprintOBB(
    obb.center,
    obb.orientation,
    Math.max(0, obb.halfWidth + margin),
    Math.max(0, obb.halfDepth + margin),
  );
}

/**
 * Concept E: Grid cells reserved for road/curb/forecourt clearance around `obb`,
 * strictly disjoint from `getAreaIntersectingCells(obb)`.
 */
export function getClearanceCells(
  obb: RotatedFootprintOBB,
  clearanceMargin = DEFAULT_ROAD_CURB_CLEARANCE,
  cellSize = ROAD_GRID_CELL_SIZE,
): readonly GridCell[] {
  if (clearanceMargin <= 0) return [];
  const occupied = new Set(getAreaIntersectingCells(obb, cellSize).map(cellKey));
  const inflated = inflateFootprint(obb, clearanceMargin);
  const inflatedCells = getAreaIntersectingCells(inflated, cellSize);
  const clearance = inflatedCells.filter((cell) => !occupied.has(cellKey(cell)));
  clearance.sort(compareGridCells);
  return clearance;
}

export function checkBuildingPairClearance(
  a: RotatedFootprintOBB,
  b: RotatedFootprintOBB,
  minClearance: number,
): BuildingPairClearanceResult {
  const aabbsOverlap = doAABBsOverlap(computeFootprintAABB(a), computeFootprintAABB(b), false);
  const footprintsOverlap = doFootprintsOverlap(a, b, false);
  const distance = getFootprintDistance(a, b);
  return {
    footprintsOverlap,
    aabbsOverlap,
    distance,
    meetsClearance: !footprintsOverlap && distance >= minClearance - GEOM_EPS,
  };
}

/**
 * Compute all 4 local physical access sides (front +Z, right +X, back -Z, left -X)
 * rotated by `orientation` into cardinal or diagonal world-space directions.
 */
export function getBuildingAccessSides(
  center: Point2D,
  orientation: DiscreteOrientation,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
): readonly BuildingAccessSideInfo[] {
  assertDiscreteOrientation(orientation);
  const trig = DISCRETE_TRIG[orientation];
  const compass = COMPASS_MAP[orientation];
  const diagonal = isDiagonalOrientation(orientation);

  return LOCAL_SIDE_DEFS.map((def) => {
    const anchor = localToWorld(center, def.lx * halfFootprint, def.lz * halfFootprint, trig);
    const normal = localToWorld({ x: 0, y: 0 }, def.lx, def.lz, trig);
    const tangent = localToWorld({ x: 0, y: 0 }, def.tx, def.tz, trig);
    const edgeStart = {
      x: anchor.x - tangent.x * halfFootprint,
      y: anchor.y - tangent.y * halfFootprint,
    };
    const edgeEnd = {
      x: anchor.x + tangent.x * halfFootprint,
      y: anchor.y + tangent.y * halfFootprint,
    };
    return {
      localSide: def.localSide,
      worldDirection: compass[def.localSide],
      anchor,
      normal,
      tangent,
      edgeStart,
      edgeEnd,
      isDiagonal: diagonal,
    };
  });
}

/**
 * Compute the receiving orthogonal road tile for any rotated local access side.
 */
export function computeAccessTransition(
  center: Point2D,
  orientation: DiscreteOrientation,
  localSide: LocalAccessSide,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
  cellSize = ROAD_GRID_CELL_SIZE,
): AccessTransitionInfo {
  const sides = getBuildingAccessSides(center, orientation, halfFootprint);
  const side = sides.find((s) => s.localSide === localSide)!;
  const baseGx = Math.round(center.x / cellSize);
  const baseGz = Math.round(center.y / cellSize);

  if (!side.isDiagonal) {
    const step = Math.ceil((halfFootprint + 0.25) / cellSize);
    const receivingCell: GridCell = {
      gx: baseGx + Math.round(side.normal.x) * step,
      gz: baseGz + Math.round(side.normal.y) * step,
    };
    return { side, receivingCell, receivingCorner: null };
  }

  const sx = side.normal.x > 0 ? 1 : -1;
  const sz = side.normal.y > 0 ? 1 : -1;
  const diagStep = Math.ceil((halfFootprint * Math.SQRT1_2 + 0.5) / cellSize);
  const receivingCell: GridCell = {
    gx: baseGx + sx * diagStep,
    gz: baseGz + sz * diagStep,
  };
  return {
    side,
    receivingCell,
    receivingCorner: { sx: (-sx) as -1 | 1, sz: (-sz) as -1 | 1 },
  };
}

/**
 * Compute all five distinguished spatial concepts plus rotated access sides in one deterministic call.
 */
export function analyzeRotatedFootprint(
  center: Point2D,
  orientation: DiscreteOrientation,
  options?: {
    readonly halfWidth?: number;
    readonly halfDepth?: number;
    readonly clearanceMargin?: number;
    readonly cellSize?: number;
  },
): RotatedFootprintAnalysis {
  const halfWidth = options?.halfWidth ?? BUILDING_HALF_FOOTPRINT;
  const halfDepth = options?.halfDepth ?? BUILDING_HALF_FOOTPRINT;
  const clearanceMargin = options?.clearanceMargin ?? DEFAULT_ROAD_CURB_CLEARANCE;
  const cellSize = options?.cellSize ?? ROAD_GRID_CELL_SIZE;

  const footprint = createRotatedFootprintOBB(center, orientation, halfWidth, halfDepth);
  const aabb = computeFootprintAABB(footprint);
  const aabbCells = getAABBCoveredCells(aabb, cellSize);
  const centerInsideCells = getCenterInsideCells(footprint, cellSize);
  const areaIntersectingCells = getAreaIntersectingCells(footprint, cellSize);
  const centerKeys = new Set(centerInsideCells.map(cellKey));
  const areaOnlyCells = areaIntersectingCells.filter((c) => !centerKeys.has(cellKey(c)));
  const clearanceCells = getClearanceCells(footprint, clearanceMargin, cellSize);
  const accessSides = getBuildingAccessSides(center, orientation, halfWidth);

  return {
    footprint,
    aabb,
    aabbCells,
    centerInsideCells,
    areaIntersectingCells,
    areaOnlyCells,
    clearanceCells,
    clearanceMargin,
    accessSides,
  };
}
