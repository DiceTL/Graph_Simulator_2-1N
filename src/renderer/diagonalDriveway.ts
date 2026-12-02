import * as THREE from 'three';
import {
  BUILDING_HALF_FOOTPRINT,
  classifyRoadTile,
  DIR_BIT_E,
  DIR_BIT_N,
  DIR_BIT_S,
  DIR_BIT_W,
  type GridCell,
} from '../core/routing/index.ts';
import { RENDERER_PALETTE } from './config.ts';
import {
  ARM_CENTER_OFFSET,
  CELL,
  CURB_CENTER_OFFSET,
  CURB_THICK,
  DASH_WIDTH,
  HALF_CELL,
  HALF_ROAD,
  makeMaterials,
  MARKING_THICK,
  ROAD_WIDTH,
  Y_ASPHALT_HEIGHT,
  Y_CURB_HEIGHT,
  Y_MARKING,
  type RoadMaterials,
} from './roads.ts';

export const DIAG_CORNER_NW = 1;
export const DIAG_CORNER_NE = 2;
export const DIAG_CORNER_SE = 4;
export const DIAG_CORNER_SW = 8;

export interface DiagonalDrivewaySpec {
  readonly buildingCenter: { readonly x: number; readonly z: number };
  /** Unit outward diagonal normal `(±1/√2, ±1/√2)`. */
  readonly normal: { readonly x: number; readonly z: number };
  /** Receiving orthogonal tile coordinates. */
  readonly receivingCell: GridCell;
  /** Receiving tile corner facing the building (`sx, sz ∈ {-1, 1}`). */
  readonly receivingCorner: { readonly sx: -1 | 1; readonly sz: -1 | 1 };
}

export interface CardinalThresholdSpec {
  /** Midpoint on the building's 3.0x3.0 plinth edge. */
  readonly anchor: { readonly x: number; readonly z: number };
  /** Unit outward cardinal normal. */
  readonly normal: { readonly x: number; readonly z: number };
  readonly receivingCell: GridCell;
}

interface XZPoint {
  readonly x: number;
  readonly z: number;
}

/**
 * Extrude a flat 2D XZ polygon cleanly from `yBase` to `yBase + height` with upward `+Y` normals.
 * Converts `(x, z)` -> shape `(x, -z)` and enforces CCW winding before `rotateX(-Math.PI / 2)`.
 */
function extrudeXZPolygon(
  pointsXZ: readonly XZPoint[],
  height: number,
  material: THREE.Material,
  yBase = 0,
  name?: string,
): THREE.Mesh {
  const shapePts = pointsXZ.map((p) => new THREE.Vector2(p.x, -p.z));
  if (THREE.ShapeUtils.isClockWise(shapePts)) {
    shapePts.reverse();
  }
  const shape = new THREE.Shape(shapePts);
  const geom = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geom.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.y = yBase;
  mesh.receiveShadow = true;
  if (name) mesh.name = name;
  return mesh;
}

function addBoxMesh(
  group: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  rotY = 0,
  name?: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  mesh.receiveShadow = true;
  if (name) mesh.name = name;
  group.add(mesh);
  return mesh;
}

export function cornerBitFor(sx: -1 | 1, sz: -1 | 1): number {
  if (sx === -1 && sz === -1) return DIAG_CORNER_NW;
  if (sx === 1 && sz === -1) return DIAG_CORNER_NE;
  if (sx === 1 && sz === 1) return DIAG_CORNER_SE;
  return DIAG_CORNER_SW;
}

/**
 * Render an orthogonal road tile with optional mitered diagonal corner-curb integration.
 * For each corner `(sx, sz)` receiving a diagonal driveway, omits the corner curb post and
 * replaces adjacent unconnected straight curbs with exact 22.5° miter-trimmed trapezoids.
 */
export function renderIntegratedRoadTile(
  group: THREE.Group,
  gx: number,
  gz: number,
  bitmask: number,
  diagCornerMask: number,
  mats: RoadMaterials,
): void {
  const wx = gx * CELL;
  const wz = gz * CELL;
  const asphaltY = Y_ASPHALT_HEIGHT / 2;
  const curbY = Y_CURB_HEIGHT / 2;
  const markY = Y_MARKING;

  const hasN = (bitmask & DIR_BIT_N) !== 0;
  const hasE = (bitmask & DIR_BIT_E) !== 0;
  const hasS = (bitmask & DIR_BIT_S) !== 0;
  const hasW = (bitmask & DIR_BIT_W) !== 0;

  const diagNW = (diagCornerMask & DIAG_CORNER_NW) !== 0;
  const diagNE = (diagCornerMask & DIAG_CORNER_NE) !== 0;
  const diagSE = (diagCornerMask & DIAG_CORNER_SE) !== 0;
  const diagSW = (diagCornerMask & DIAG_CORNER_SW) !== 0;

  // 1. Center asphalt core (0.76 x 0.76)
  addBoxMesh(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx, asphaltY, wz, mats.asphalt);

  // Exact 22.5° miter cut positions along [-0.38, +0.38] and [-0.50, +0.50]
  const miterIn = -HALF_ROAD + HALF_ROAD * Math.SQRT2; // +0.157401
  const miterOut = -HALF_CELL + HALF_CELL * Math.SQRT2; // +0.207107

  // 2. North side
  if (hasN) {
    addBoxMesh(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, CURB_THICK, wx, asphaltY, wz - ARM_CENTER_OFFSET, mats.asphalt);
  } else if (diagNW || diagNE) {
    const xStartIn = diagNW ? miterIn : -HALF_ROAD;
    const xStartOut = diagNW ? miterOut : -HALF_ROAD;
    const xEndIn = diagNE ? -miterIn : HALF_ROAD;
    const xEndOut = diagNE ? -miterOut : HALF_ROAD;
    if (xEndIn > xStartIn + 1e-4) {
      group.add(
        extrudeXZPolygon(
          [
            { x: wx + xStartIn, z: wz - HALF_ROAD },
            { x: wx + xEndIn, z: wz - HALF_ROAD },
            { x: wx + xEndOut, z: wz - HALF_CELL },
            { x: wx + xStartOut, z: wz - HALF_CELL },
          ],
          Y_CURB_HEIGHT,
          mats.curb,
        ),
      );
    }
  } else {
    addBoxMesh(group, ROAD_WIDTH, Y_CURB_HEIGHT, CURB_THICK, wx, curbY, wz - CURB_CENTER_OFFSET, mats.curb);
  }

  // South side
  if (hasS) {
    addBoxMesh(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, CURB_THICK, wx, asphaltY, wz + ARM_CENTER_OFFSET, mats.asphalt);
  } else if (diagSW || diagSE) {
    const xStartIn = diagSW ? miterIn : -HALF_ROAD;
    const xStartOut = diagSW ? miterOut : -HALF_ROAD;
    const xEndIn = diagSE ? -miterIn : HALF_ROAD;
    const xEndOut = diagSE ? -miterOut : HALF_ROAD;
    if (xEndIn > xStartIn + 1e-4) {
      group.add(
        extrudeXZPolygon(
          [
            { x: wx + xStartIn, z: wz + HALF_ROAD },
            { x: wx + xEndIn, z: wz + HALF_ROAD },
            { x: wx + xEndOut, z: wz + HALF_CELL },
            { x: wx + xStartOut, z: wz + HALF_CELL },
          ],
          Y_CURB_HEIGHT,
          mats.curb,
        ),
      );
    }
  } else {
    addBoxMesh(group, ROAD_WIDTH, Y_CURB_HEIGHT, CURB_THICK, wx, curbY, wz + CURB_CENTER_OFFSET, mats.curb);
  }

  // East side
  if (hasE) {
    addBoxMesh(group, CURB_THICK, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx + ARM_CENTER_OFFSET, asphaltY, wz, mats.asphalt);
  } else if (diagNE || diagSE) {
    const zStartIn = diagNE ? miterIn : -HALF_ROAD;
    const zStartOut = diagNE ? miterOut : -HALF_ROAD;
    const zEndIn = diagSE ? -miterIn : HALF_ROAD;
    const zEndOut = diagSE ? -miterOut : HALF_ROAD;
    if (zEndIn > zStartIn + 1e-4) {
      group.add(
        extrudeXZPolygon(
          [
            { x: wx + HALF_ROAD, z: wz + zStartIn },
            { x: wx + HALF_ROAD, z: wz + zEndIn },
            { x: wx + HALF_CELL, z: wz + zEndOut },
            { x: wx + HALF_CELL, z: wz + zStartOut },
          ],
          Y_CURB_HEIGHT,
          mats.curb,
        ),
      );
    }
  } else {
    addBoxMesh(group, CURB_THICK, Y_CURB_HEIGHT, ROAD_WIDTH, wx + CURB_CENTER_OFFSET, curbY, wz, mats.curb);
  }

  // West side
  if (hasW) {
    addBoxMesh(group, CURB_THICK, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx - ARM_CENTER_OFFSET, asphaltY, wz, mats.asphalt);
  } else if (diagNW || diagSW) {
    const zStartIn = diagNW ? miterIn : -HALF_ROAD;
    const zStartOut = diagNW ? miterOut : -HALF_ROAD;
    const zEndIn = diagSW ? -miterIn : HALF_ROAD;
    const zEndOut = diagSW ? -miterOut : HALF_ROAD;
    if (zEndIn > zStartIn + 1e-4) {
      group.add(
        extrudeXZPolygon(
          [
            { x: wx - HALF_ROAD, z: wz + zStartIn },
            { x: wx - HALF_ROAD, z: wz + zEndIn },
            { x: wx - HALF_CELL, z: wz + zEndOut },
            { x: wx - HALF_CELL, z: wz + zStartOut },
          ],
          Y_CURB_HEIGHT,
          mats.curb,
        ),
      );
    }
  } else {
    addBoxMesh(group, CURB_THICK, Y_CURB_HEIGHT, ROAD_WIDTH, wx - CURB_CENTER_OFFSET, curbY, wz, mats.curb);
  }

  // 3. Corner curb blocks (strictly omitted at any corner receiving a diagonal driveway)
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      if ((diagCornerMask & cornerBitFor(sx, sz)) !== 0) continue;
      addBoxMesh(
        group,
        CURB_THICK,
        Y_CURB_HEIGHT,
        CURB_THICK,
        wx + sx * CURB_CENTER_OFFSET,
        curbY,
        wz + sz * CURB_CENTER_OFFSET,
        mats.curb,
      );
    }
  }

  // 4. Centered dashed lane markings
  const kind = classifyRoadTile(bitmask);
  const hasAnyDiag = diagCornerMask !== 0;

  if (!hasAnyDiag && kind === 'straight') {
    if (hasN && hasS) {
      addBoxMesh(group, DASH_WIDTH, MARKING_THICK, 0.46, wx, markY, wz, mats.marking);
    } else {
      addBoxMesh(group, 0.46, MARKING_THICK, DASH_WIDTH, wx, markY, wz, mats.marking);
    }
  } else if (hasAnyDiag || kind === 'corner' || kind === 't_junction' || kind === 'four_way') {
    addBoxMesh(group, DASH_WIDTH, MARKING_THICK, DASH_WIDTH, wx, markY, wz, mats.marking);
    const tickLen = 0.22;
    const tickOffset = DASH_WIDTH / 2 + tickLen / 2;
    if (hasN) addBoxMesh(group, DASH_WIDTH, MARKING_THICK, tickLen, wx, markY, wz - tickOffset, mats.marking);
    if (hasS) addBoxMesh(group, DASH_WIDTH, MARKING_THICK, tickLen, wx, markY, wz + tickOffset, mats.marking);
    if (hasE) addBoxMesh(group, tickLen, MARKING_THICK, DASH_WIDTH, wx + tickOffset, markY, wz, mats.marking);
    if (hasW) addBoxMesh(group, tickLen, MARKING_THICK, DASH_WIDTH, wx - tickOffset, markY, wz, mats.marking);
  }
}

/**
 * Render a flush beveled/mitered diagonal driveway transition from a rotated 3.0x3.0 plinth
 * into its receiving orthogonal road tile corner, with a subtle stone threshold apron and zero Z-fighting.
 */
export function renderDiagonalDriveway(
  group: THREE.Group,
  spec: DiagonalDrivewaySpec,
  mats: RoadMaterials,
  thresholdMat: THREE.Material,
): void {
  const { buildingCenter, normal, receivingCell, receivingCorner } = spec;
  const tx = -normal.z;
  const tz = normal.x;

  const thresholdDepth = 0.09;
  const sStart = BUILDING_HALF_FOOTPRINT;
  const sEnd = BUILDING_HALF_FOOTPRINT + thresholdDepth;
  const sMid = (sStart + sEnd) / 2;
  const angle = Math.atan2(normal.x, normal.z);

  // 1. Subtle stone entrance threshold flush against the rotated 3.0x3.0 plinth
  addBoxMesh(
    group,
    ROAD_WIDTH + CURB_THICK * 2,
    Y_CURB_HEIGHT,
    thresholdDepth,
    buildingCenter.x + normal.x * sMid,
    Y_CURB_HEIGHT / 2,
    buildingCenter.z + normal.z * sMid,
    thresholdMat,
    angle,
    'diagonal_threshold_apron',
  );

  const pOuter = (u: number): XZPoint => ({
    x: buildingCenter.x + normal.x * sEnd + tx * u,
    z: buildingCenter.z + normal.z * sEnd + tz * u,
  });

  // 2. Receiving tile corner miter vertices (derived in NW local space, reflected by sx/sz)
  const wx = receivingCell.gx * CELL;
  const wz = receivingCell.gz * CELL;
  const { sx, sz } = receivingCorner;
  const miterIn = -HALF_ROAD + HALF_ROAD * Math.SQRT2; // +0.157401
  const miterOut = -HALF_CELL + HALF_CELL * Math.SQRT2; // +0.207107

  // Map NW corner points to any corner `(sx, sz)`
  const toWorld = (lx: number, lz: number): XZPoint => ({
    x: wx + lx * -sx,
    z: wz + lz * -sz,
  });

  const cornerCore = toWorld(-HALF_ROAD, -HALF_ROAD);
  const qXEdgeIn = toWorld(miterIn, -HALF_ROAD); // meets horizontal tile-core edge
  const qXEdgeOut = toWorld(miterOut, -HALF_CELL); // meets horizontal outer tile edge
  const qZEdgeIn = toWorld(-HALF_ROAD, miterIn); // meets vertical tile-core edge
  const qZEdgeOut = toWorld(-HALF_CELL, miterOut); // meets vertical outer tile edge

  // Classify which lateral side (`u = -HALF_ROAD` vs `u = +HALF_ROAD`) aligns with X-edge vs Z-edge
  const pNegIn = pOuter(-HALF_ROAD);
  const pPosIn = pOuter(HALF_ROAD);
  const negToX = Math.hypot(pNegIn.x - qXEdgeIn.x, pNegIn.z - qXEdgeIn.z);
  const posToX = Math.hypot(pPosIn.x - qXEdgeIn.x, pPosIn.z - qXEdgeIn.z);

  const [pXIn, pZIn, pXOut, pZOut] =
    negToX <= posToX
      ? [pOuter(-HALF_ROAD), pOuter(HALF_ROAD), pOuter(-HALF_CELL), pOuter(HALF_CELL)]
      : [pOuter(HALF_ROAD), pOuter(-HALF_ROAD), pOuter(HALF_CELL), pOuter(-HALF_CELL)];

  // 3. Disjoint diagonal asphalt wedge meeting tile core strictly along qXEdgeIn -> cornerCore -> qZEdgeIn
  group.add(
    extrudeXZPolygon(
      [pXIn, pZIn, qZEdgeIn, cornerCore, qXEdgeIn],
      Y_ASPHALT_HEIGHT,
      mats.asphalt,
      0,
      'diagonal_driveway_asphalt',
    ),
  );

  // 4. Flanking mitered curbs meeting threshold and receiving tile's trimmed curbs cleanly
  group.add(
    extrudeXZPolygon(
      [pXIn, qXEdgeIn, qXEdgeOut, pXOut],
      Y_CURB_HEIGHT,
      mats.curb,
      0,
      'diagonal_driveway_curb',
    ),
  );
  group.add(
    extrudeXZPolygon(
      [pZIn, pZOut, qZEdgeOut, qZEdgeIn],
      Y_CURB_HEIGHT,
      mats.curb,
      0,
      'diagonal_driveway_curb',
    ),
  );

  // 5. Centered diagonal centerline dash on driveway + short join tick into tile center
  const centerS = (sEnd + Math.hypot(wx - buildingCenter.x, wz - buildingCenter.z) - 0.55) / 2;
  addBoxMesh(
    group,
    DASH_WIDTH,
    MARKING_THICK,
    0.42,
    buildingCenter.x + normal.x * centerS,
    Y_MARKING,
    buildingCenter.z + normal.z * centerS,
    mats.marking,
    angle,
  );
  addBoxMesh(
    group,
    DASH_WIDTH,
    MARKING_THICK,
    0.26,
    wx + sx * 0.16,
    Y_MARKING,
    wz + sz * 0.16,
    mats.marking,
    angle,
  );
}

/**
 * Render a cardinal entrance threshold + short asphalt/curb stub connecting a `3.0x3.0` plinth
 * to its orthogonal receiving cell without overlapping the tile itself.
 */
export function renderCardinalThresholdStub(
  group: THREE.Group,
  spec: CardinalThresholdSpec,
  mats: RoadMaterials,
  thresholdMat: THREE.Material,
): void {
  const { anchor, normal, receivingCell } = spec;
  const tileCenter = { x: receivingCell.gx * CELL, z: receivingCell.gz * CELL };
  const tileEdgeDist =
    (tileCenter.x - anchor.x) * normal.x +
    (tileCenter.z - anchor.z) * normal.z -
    HALF_CELL;
  const angle = Math.atan2(normal.x, normal.z);

  if (tileEdgeDist <= 0.01) {
    // Tile meets plinth flush at 1.5: render subtle 0.09 stone threshold strip just above asphalt (0.060 < Y_MARKING).
    const stripHeight = Y_ASPHALT_HEIGHT + 0.005;
    addBoxMesh(
      group,
      ROAD_WIDTH,
      stripHeight,
      0.09,
      anchor.x + normal.x * 0.045,
      stripHeight / 2,
      anchor.z + normal.z * 0.045,
      thresholdMat,
      angle,
      'cardinal_threshold_apron',
    );
    return;
  }

  const thresholdLen = Math.min(0.09, tileEdgeDist);
  addBoxMesh(
    group,
    ROAD_WIDTH + CURB_THICK * 2,
    Y_CURB_HEIGHT,
    thresholdLen,
    anchor.x + normal.x * (thresholdLen / 2),
    Y_CURB_HEIGHT / 2,
    anchor.z + normal.z * (thresholdLen / 2),
    thresholdMat,
    angle,
    'cardinal_threshold_apron',
  );

  const remLen = tileEdgeDist - thresholdLen;
  if (remLen <= 0.01) return;
  const midDist = thresholdLen + remLen / 2;
  const cx = anchor.x + normal.x * midDist;
  const cz = anchor.z + normal.z * midDist;
  const tx = -normal.z;
  const tz = normal.x;

  addBoxMesh(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, remLen, cx, Y_ASPHALT_HEIGHT / 2, cz, mats.asphalt, angle);
  addBoxMesh(
    group,
    CURB_THICK,
    Y_CURB_HEIGHT,
    remLen,
    cx - tx * CURB_CENTER_OFFSET,
    Y_CURB_HEIGHT / 2,
    cz - tz * CURB_CENTER_OFFSET,
    mats.curb,
    angle,
  );
  addBoxMesh(
    group,
    CURB_THICK,
    Y_CURB_HEIGHT,
    remLen,
    cx + tx * CURB_CENTER_OFFSET,
    Y_CURB_HEIGHT / 2,
    cz + tz * CURB_CENTER_OFFSET,
    mats.curb,
    angle,
  );
}

export interface DiagonalPrototypeRoadInput {
  readonly orthogonalPolylines: readonly (readonly GridCell[])[];
  readonly diagonalDriveways: readonly DiagonalDrivewaySpec[];
  readonly cardinalStubs: readonly CardinalThresholdSpec[];
}

function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function dirBitForDelta(dgx: number, dgz: number): number {
  if (dgx === 0 && dgz === -1) return DIR_BIT_N;
  if (dgx === 1 && dgz === 0) return DIR_BIT_E;
  if (dgx === 0 && dgz === 1) return DIR_BIT_S;
  if (dgx === -1 && dgz === 0) return DIR_BIT_W;
  return 0;
}

/**
 * Build a clean orthogonal street network with integrated mitered diagonal driveways
 * and subtle cardinal thresholds for the T1.3a prototype scene.
 */
export function createDiagonalPrototypeRoadsGroup(
  input: DiagonalPrototypeRoadInput,
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'prototype_road_network';

  const mats = makeMaterials();
  const thresholdMat = new THREE.MeshStandardMaterial({
    color: RENDERER_PALETTE.plinthStoneCool,
    roughness: 0.88,
    metalness: 0.02,
  });

  const tileConns = new Map<string, number>();
  const addBit = (gx: number, gz: number, bit: number) => {
    const k = cellKey(gx, gz);
    tileConns.set(k, (tileConns.get(k) ?? 0) | bit);
  };

  for (const poly of input.orthogonalPolylines) {
    for (let i = 0; i < poly.length; i++) {
      const c = poly[i]!;
      const k = cellKey(c.gx, c.gz);
      if (!tileConns.has(k)) tileConns.set(k, 0);
      if (i > 0) {
        const p = poly[i - 1]!;
        const dgx = c.gx - p.gx;
        const dgz = c.gz - p.gz;
        const b1 = dirBitForDelta(dgx, dgz);
        const b2 = dirBitForDelta(-dgx, -dgz);
        if (b1) {
          addBit(p.gx, p.gz, b1);
          addBit(c.gx, c.gz, b2);
        }
      }
    }
  }

  for (const stub of input.cardinalStubs) {
    // Open the orthogonal side facing back into the building plinth
    const bit = dirBitForDelta(-Math.round(stub.normal.x), -Math.round(stub.normal.z));
    if (bit) addBit(stub.receivingCell.gx, stub.receivingCell.gz, bit);
  }

  const diagCorners = new Map<string, number>();
  for (const diag of input.diagonalDriveways) {
    const k = cellKey(diag.receivingCell.gx, diag.receivingCell.gz);
    if (!tileConns.has(k)) tileConns.set(k, 0);
    diagCorners.set(
      k,
      (diagCorners.get(k) ?? 0) | cornerBitFor(diag.receivingCorner.sx, diag.receivingCorner.sz),
    );
  }

  for (const [key, bitmask] of tileConns) {
    const [gx, gz] = key.split(',').map(Number) as [number, number];
    const tileGroup = new THREE.Group();
    tileGroup.name = `proto_tile_${key}`;
    renderIntegratedRoadTile(tileGroup, gx, gz, bitmask, diagCorners.get(key) ?? 0, mats);
    root.add(tileGroup);
  }

  for (const diag of input.diagonalDriveways) {
    renderDiagonalDriveway(root, diag, mats, thresholdMat);
  }

  for (const stub of input.cardinalStubs) {
    renderCardinalThresholdStub(root, stub, mats, thresholdMat);
  }

  return root;
}
