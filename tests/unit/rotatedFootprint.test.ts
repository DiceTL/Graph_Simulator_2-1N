import { describe, expect, it } from 'vitest';
import {
  analyzeRotatedFootprint,
  assertDiscreteOrientation,
  BUILDING_HALF_FOOTPRINT,
  checkBuildingPairClearance,
  computeAccessTransition,
  computeFootprintAABB,
  createRotatedFootprintOBB,
  DEFAULT_ROAD_CURB_CLEARANCE,
  DISCRETE_ORIENTATIONS,
  doAABBsOverlap,
  doesFootprintIntersectCell,
  doFootprintsOverlap,
  getAABBCoveredCells,
  getAreaIntersectingCells,
  getBuildingAccessSides,
  getCenterInsideCells,
  getClearanceCells,
  getFootprintDistance,
  isDiscreteOrientation,
  isFootprintWithinBuildableArea,
  isPointInFootprint,
  type DiscreteOrientation,
} from '../../src/core/routing/index.ts';

function cellKeys(cells: readonly { readonly gx: number; readonly gz: number }[]): Set<string> {
  return new Set(cells.map((c) => `${c.gx},${c.gz}`));
}

function polygonArea(corners: readonly { readonly x: number; readonly y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

describe('T1.3a Rotated-Footprint OBB/SAT Geometry (ADR-011)', () => {
  it('accepts only the 8 discrete orientations and rejects arbitrary continuous angles', () => {
    expect(DISCRETE_ORIENTATIONS).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    for (const deg of DISCRETE_ORIENTATIONS) {
      expect(isDiscreteOrientation(deg)).toBe(true);
      expect(assertDiscreteOrientation(deg)).toBe(deg);
    }
    for (const invalid of [22.5, 30, -45, 360, Number.NaN, 15]) {
      expect(isDiscreteOrientation(invalid)).toBe(false);
      expect(() => assertDiscreteOrientation(invalid)).toThrow(RangeError);
    }
  });

  it('computes exact 3.0x3.0 rotated polygon corners and preserves area across 0°, 45°, 90°, 135°, 315°', () => {
    const testAngles: readonly DiscreteOrientation[] = [0, 45, 90, 135, 315];
    for (const deg of testAngles) {
      const obb = createRotatedFootprintOBB({ x: 0, y: 0 }, deg);
      expect(obb.corners).toHaveLength(4);
      expect(polygonArea(obb.corners)).toBeCloseTo(9.0, 9);
      for (const c of obb.corners) {
        expect(Math.hypot(c.x, c.y)).toBeCloseTo(BUILDING_HALF_FOOTPRINT * Math.SQRT2, 9);
      }
    }

    // 45° rotated diamond corners lie strictly on the cardinal axes at ±(1.5 * sqrt(2))
    const obb45 = createRotatedFootprintOBB({ x: 0, y: 0 }, 45);
    const tip = BUILDING_HALF_FOOTPRINT * Math.SQRT2;
    const sortedX = [...obb45.corners].map((c) => c.x).sort((a, b) => a - b);
    expect(sortedX[0]).toBeCloseTo(-tip, 9);
    expect(sortedX[1]).toBeCloseTo(0, 9);
    expect(sortedX[2]).toBeCloseTo(0, 9);
    expect(sortedX[3]).toBeCloseTo(tip, 9);
  });

  it('distinguishes AABB (4.24x4.24 / 25-cell 5x5) from actual OBB collision via SAT', () => {
    const aabb45 = computeFootprintAABB(createRotatedFootprintOBB({ x: 0, y: 0 }, 45));
    expect(aabb45.width).toBeCloseTo(3 * Math.SQRT2, 6);
    expect(aabb45.height).toBeCloseTo(3 * Math.SQRT2, 6);
    expect(getAABBCoveredCells(aabb45)).toHaveLength(25);

    // Place two 45° buildings diagonally offset by (3.5, 3.5):
    // Their AABBs overlap (3.5 < 4.2426), yet their actual rotated footprints are separated!
    const a = createRotatedFootprintOBB({ x: 0, y: 0 }, 45);
    const b = createRotatedFootprintOBB({ x: 3.5, y: 3.5 }, 45);
    expect(doAABBsOverlap(computeFootprintAABB(a), computeFootprintAABB(b))).toBe(true);
    expect(doFootprintsOverlap(a, b)).toBe(false);
    expect(getFootprintDistance(a, b)).toBeGreaterThan(0.4);
  });

  it('distinguishes center-inside cells (13-cell diamond) from area-intersecting cells (21 cells) at 45°/135°/315°', () => {
    for (const cardinal of [0, 90] as const) {
      const obb = createRotatedFootprintOBB({ x: 0, y: 0 }, cardinal);
      const center = getCenterInsideCells(obb);
      const area = getAreaIntersectingCells(obb);
      expect(center).toHaveLength(9);
      expect(area).toHaveLength(9);
      // Flush adjacent cells (2,0) and (0,2) must NOT be classified as area-intersecting
      expect(doesFootprintIntersectCell(obb, { gx: 2, gz: 0 })).toBe(false);
      expect(doesFootprintIntersectCell(obb, { gx: 0, gz: 2 })).toBe(false);
    }

    for (const diag of [45, 135, 315] as const) {
      const analysis = analyzeRotatedFootprint({ x: 0, y: 0 }, diag);
      // Concept B: 5x5 AABB cover = 25 cells (must NOT be used as collision)
      expect(analysis.aabbCells).toHaveLength(25);
      // Concept C: 13-cell diamond whose centers lie inside the rotated 3x3 square
      expect(analysis.centerInsideCells).toHaveLength(13);
      // Concept D: 21 area-intersecting cells (13 center + 8 edge-clipped), excluding 4 corner cells (±2, ±2)
      expect(analysis.areaIntersectingCells).toHaveLength(21);
      expect(analysis.areaOnlyCells).toHaveLength(8);

      const areaSet = cellKeys(analysis.areaIntersectingCells);
      for (const cx of [-2, 2]) {
        for (const cz of [-2, 2]) {
          expect(areaSet.has(`${cx},${cz}`)).toBe(false);
        }
      }
      // Edge-clipped cells like (2,1) and (1,2) ARE physically intersected even though their centers are outside
      expect(isPointInFootprint({ x: 2, y: 1 }, analysis.footprint)).toBe(false);
      expect(areaSet.has('2,1')).toBe(true);
      expect(areaSet.has('1,2')).toBe(true);
    }
  });

  it('handles exact edge contact, corner contact, and buildable-area checks consistently', () => {
    // Exact edge-to-edge touching along X at distance 3.0
    const left = createRotatedFootprintOBB({ x: 0, y: 0 }, 0);
    const right = createRotatedFootprintOBB({ x: 3.0, y: 0 }, 0);
    expect(doFootprintsOverlap(left, right, false)).toBe(false);
    expect(doFootprintsOverlap(left, right, true)).toBe(true);
    expect(getFootprintDistance(left, right)).toBe(0);

    // Exact diagonal corner-to-corner touching at 45°: distance between centers = 3*sqrt(2)
    const d1 = createRotatedFootprintOBB({ x: 0, y: 0 }, 45);
    const d2 = createRotatedFootprintOBB({ x: 3 * Math.SQRT2, y: 0 }, 45);
    expect(doFootprintsOverlap(d1, d2, false)).toBe(false);
    expect(doFootprintsOverlap(d1, d2, true)).toBe(true);

    // Buildable area (34x24 -> halfX=17, halfY=12): at 0° x=15.5 fits; at 45° tip reaches 15.5+2.12 > 17
    expect(isFootprintWithinBuildableArea(createRotatedFootprintOBB({ x: 15.5, y: 0 }, 0))).toBe(true);
    expect(isFootprintWithinBuildableArea(createRotatedFootprintOBB({ x: 15.5, y: 0 }, 45))).toBe(false);
    expect(isFootprintWithinBuildableArea(createRotatedFootprintOBB({ x: 14.5, y: 0 }, 45))).toBe(true);
  });

  it('keeps road/curb clearance independent and strictly disjoint from the occupied footprint', () => {
    const obb45 = createRotatedFootprintOBB({ x: 0, y: 0 }, 45);
    const areaKeys = cellKeys(getAreaIntersectingCells(obb45));
    const clearance = getClearanceCells(obb45, DEFAULT_ROAD_CURB_CLEARANCE);

    for (const c of clearance) {
      expect(areaKeys.has(`${c.gx},${c.gz}`)).toBe(false);
    }
    // With margin = 0.5, the 4 tip-adjacent cells (±3,0), (0,±3) need clearance,
    // while diagonal driveway receiving cells (±2,±2) stay open (0.621 > 0.5).
    const clearKeys = cellKeys(clearance);
    expect(clearKeys.has('3,0')).toBe(true);
    expect(clearKeys.has('0,-3')).toBe(true);
    expect(clearKeys.has('2,2')).toBe(false);
    expect(clearKeys.has('-2,-2')).toBe(false);

    const wider = getClearanceCells(obb45, 1.0);
    expect(wider.length).toBeGreaterThan(clearance.length);

    const pair = checkBuildingPairClearance(
      createRotatedFootprintOBB({ x: 0, y: 0 }, 45),
      createRotatedFootprintOBB({ x: 4, y: 4 }, 135),
      1.0,
    );
    expect(pair.footprintsOverlap).toBe(false);
    expect(pair.meetsClearance).toBe(true);
  });

  it('rotates all 4 local access sides and computes receiving orthogonal tiles deterministically', () => {
    const sides45 = getBuildingAccessSides({ x: 0, y: 0 }, 45);
    expect(sides45.map((s) => `${s.localSide}:${s.worldDirection}`)).toEqual([
      'front:SE',
      'right:NE',
      'back:NW',
      'left:SW',
    ]);
    expect(computeAccessTransition({ x: 0, y: 0 }, 45, 'front').receivingCell).toEqual({ gx: 2, gz: 2 });
    expect(computeAccessTransition({ x: 0, y: 0 }, 45, 'left').receivingCell).toEqual({ gx: -2, gz: 2 });

    const sides135 = getBuildingAccessSides({ x: 0, y: 0 }, 135);
    expect(sides135.map((s) => `${s.localSide}:${s.worldDirection}`)).toEqual([
      'front:NE',
      'right:NW',
      'back:SW',
      'left:SE',
    ]);

    const sides315 = getBuildingAccessSides({ x: 0, y: 0 }, 315);
    expect(sides315.map((s) => `${s.localSide}:${s.worldDirection}`)).toEqual([
      'front:SW',
      'right:SE',
      'back:NE',
      'left:NW',
    ]);

    // Determinism check
    const r1 = analyzeRotatedFootprint({ x: -4, y: -5 }, 45);
    const r2 = analyzeRotatedFootprint({ x: -4, y: -5 }, 45);
    expect(r1).toEqual(r2);
  });
});
