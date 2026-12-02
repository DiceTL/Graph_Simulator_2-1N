import * as THREE from 'three';
import type { Vertex } from '../core/graph/index.ts';
import {
  buildCellCrossingMap,
  BUILDING_HALF_FOOTPRINT,
  classifyRoadTile,
  DIR_BIT_E,
  DIR_BIT_N,
  DIR_BIT_S,
  DIR_BIT_W,
  formatEdgeWeight,
  ROAD_GRID_CELL_SIZE,
  type BuildingForecourt,
  type CellCrossingInfo,
  type GridCell,
  type RouteEndpointAccess,
  type RoutedRoad,
} from '../core/routing/index.ts';
import { RENDERER_PALETTE } from './config.ts';
import {
  cornerBitFor,
  renderCardinalThresholdStub,
  renderDiagonalDriveway,
  renderIntegratedRoadTile,
} from './diagonalDriveway.ts';

/**
 * Strict vertical Y-layer offsets (ground = 0.000) to guarantee zero Z-fighting:
 * ground (0.000) < asphalt (0.055) < lane markings (0.062) < directional arrows (0.068)
 * < crossing overlay (0.072) < raised stone curbs (0.085, strictly outside asphalt XZ)
 * < overpass deck (0.420).
 */
export const Y_ASPHALT_HEIGHT = 0.055;
export const Y_MARKING = 0.062;
export const Y_ARROW = 0.068;
export const Y_CROSSING_OVERLAY = 0.072;
export const Y_CURB_HEIGHT = 0.085;
export const Y_OVERPASS_DECK = 0.420;

export const MARKING_THICK = 0.006;
export const OVERLAY_THICK = 0.006;
export const OVERPASS_THICK = 0.05;

export const CELL = ROAD_GRID_CELL_SIZE; // 1.0
export const HALF_CELL = CELL / 2; // 0.5
export const CURB_THICK = 0.12;
export const ROAD_WIDTH = CELL - CURB_THICK * 2; // 0.76 — exact tile fit (0.12 + 0.76 + 0.12 = 1.00)
export const HALF_ROAD = ROAD_WIDTH / 2; // 0.38
export const CURB_CENTER_OFFSET = HALF_CELL - CURB_THICK / 2; // 0.44
export const ARM_CENTER_OFFSET = HALF_ROAD + CURB_THICK / 2; // 0.44
export const DASH_WIDTH = 0.075;
const CURB_SIGN_OFFSET = 0.72;
const BUILDING_SIGN_BUFFER = 1.0;
const MIN_SIGN_SEPARATION = 1.5;

const ASPHALT_COLOR = RENDERER_PALETTE.roadAsphalt;
const CURB_COLOR = RENDERER_PALETTE.roadCurb;
const MARKING_COLOR = RENDERER_PALETTE.roadMarking;
const ARROW_FILL_COLOR = 0xf59e0b;
const ARROW_OUTLINE_COLOR = 0x451a03;
const MILEPOST_WOOD_COLOR = 0x451a03;
const MILEPOST_BASE_COLOR = 0x5c3415;

export interface RoadRenderOptions {
  readonly directed: boolean;
  readonly weighted: boolean;
  readonly vertices?: readonly Vertex[];
  readonly forecourts?: readonly BuildingForecourt[];
}

export interface WeightSignPlacement {
  readonly edgeId: string;
  readonly label: string;
  readonly isSharedFallback: boolean;
  readonly anchorCell: GridCell | null;
  readonly x: number;
  readonly z: number;
}

export interface RoadMaterials {
  readonly curb: THREE.MeshStandardMaterial;
  readonly asphalt: THREE.MeshStandardMaterial;
  readonly marking: THREE.MeshBasicMaterial;
  readonly overlay: THREE.MeshBasicMaterial;
  readonly overpass: THREE.MeshStandardMaterial;
  readonly arrowFill: THREE.MeshBasicMaterial;
  readonly arrowOutline: THREE.MeshBasicMaterial;
}

type TileConnections = Map<string, number>;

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

function buildTileConnections(
  routes: readonly RoutedRoad[],
  forecourts: readonly BuildingForecourt[] = [],
): TileConnections {
  const conns = new Map<string, number>();
  const addBit = (gx: number, gz: number, bit: number) => {
    const k = cellKey(gx, gz);
    conns.set(k, (conns.get(k) ?? 0) | bit);
  };

  for (const road of routes) {
    if (road.isFallback) continue;
    const cells = road.gridCells;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      const k = cellKey(c.gx, c.gz);
      if (!conns.has(k)) conns.set(k, 0);
      if (i > 0) {
        const p = cells[i - 1]!;
        const dgx = c.gx - p.gx;
        const dgz = c.gz - p.gz;
        const bitFromP = dirBitForDelta(dgx, dgz);
        const bitFromC = dirBitForDelta(-dgx, -dgz);
        if (bitFromP) {
          addBit(p.gx, p.gz, bitFromP);
          addBit(c.gx, c.gz, bitFromC);
        }
      }
    }
  }

  // Open the tile side facing back into each building plinth for cardinal ports.
  for (const road of routes) {
    if (road.isFallback || road.gridCells.length === 0) continue;
    const first = road.gridCells[0]!;
    const last = road.gridCells[road.gridCells.length - 1]!;

    if (road.startAccess) {
      if (!road.startAccess.isDiagonal) {
        const bit = dirBitForDelta(
          -Math.round(road.startAccess.normal.x),
          -Math.round(road.startAccess.normal.y),
        );
        if (bit) addBit(road.startAccess.portCell.gx, road.startAccess.portCell.gz, bit);
      }
    } else {
      addBit(first.gx, first.gz, DIR_BIT_N);
    }

    if (road.endAccess) {
      if (!road.endAccess.isDiagonal) {
        const bit = dirBitForDelta(
          -Math.round(road.endAccess.normal.x),
          -Math.round(road.endAccess.normal.y),
        );
        if (bit) addBit(road.endAccess.portCell.gx, road.endAccess.portCell.gz, bit);
      }
    } else {
      addBit(last.gx, last.gz, DIR_BIT_N);
    }
  }

  // Merge adjacent cells within each cardinal forecourt into a unified paved apron.
  for (const fc of forecourts) {
    if (fc.isDiagonal || fc.cells.length === 0) continue;
    const intoBuildingBit = dirBitForDelta(
      -Math.round(fc.normal.x),
      -Math.round(fc.normal.y),
    );
    for (const c of fc.cells) {
      const k = cellKey(c.gx, c.gz);
      if (!conns.has(k)) conns.set(k, 0);
      if (intoBuildingBit) {
        addBit(c.gx, c.gz, intoBuildingBit);
      }
    }
    for (let i = 0; i < fc.cells.length; i++) {
      for (let j = i + 1; j < fc.cells.length; j++) {
        const a = fc.cells[i]!;
        const b = fc.cells[j]!;
        const dgx = b.gx - a.gx;
        const dgz = b.gz - a.gz;
        if (Math.abs(dgx) + Math.abs(dgz) === 1) {
          const b1 = dirBitForDelta(dgx, dgz);
          const b2 = dirBitForDelta(-dgx, -dgz);
          if (b1 && b2) {
            addBit(a.gx, a.gz, b1);
            addBit(b.gx, b.gz, b2);
          }
        }
      }
    }
  }

  return conns;
}

function buildCrossingMap(
  routes: readonly RoutedRoad[],
  forecourts: readonly BuildingForecourt[] = [],
): Map<string, CellCrossingInfo> {
  const map = buildCellCrossingMap(routes, forecourts);

  // Preserve any explicit crossing metadata supplied directly on synthetic test routes.
  for (const r of routes) {
    for (const c of r.crossings) {
      const k = cellKey(c.cell.gx, c.cell.gz);
      const existing = map.get(k);
      if (!existing) {
        const upperAxis = c.upperEdgeIds?.includes(r.edgeId)
          ? c.axis
          : c.isUpper === false
            ? (c.axis === 'ew' ? 'ns' : 'ew')
            : c.axis;
        const upperIds = new Set<string>(c.upperEdgeIds ?? (c.axis === upperAxis ? [r.edgeId] : [c.otherEdgeId]));
        const lowerIds = new Set<string>(c.lowerEdgeIds ?? (c.axis === upperAxis ? [c.otherEdgeId] : [r.edgeId]));
        map.set(k, {
          cell: c.cell,
          cellKey: k,
          upperAxis,
          upperEdgeIds: [...upperIds].sort(),
          lowerEdgeIds: [...lowerIds].sort(),
        });
      }
    }
  }

  return map;
}

export function makeMaterials(): RoadMaterials {
  return {
    curb: new THREE.MeshStandardMaterial({ color: CURB_COLOR, roughness: 0.84, metalness: 0.02 }),
    asphalt: new THREE.MeshStandardMaterial({ color: ASPHALT_COLOR, roughness: 0.9, metalness: 0.02 }),
    marking: new THREE.MeshBasicMaterial({ color: MARKING_COLOR }),
    overlay: new THREE.MeshBasicMaterial({
      color: MARKING_COLOR,
      transparent: true,
      opacity: 0.72,
    }),
    overpass: new THREE.MeshStandardMaterial({ color: ASPHALT_COLOR, roughness: 0.86, metalness: 0.04 }),
    arrowFill: new THREE.MeshBasicMaterial({ color: ARROW_FILL_COLOR, side: THREE.DoubleSide }),
    arrowOutline: new THREE.MeshBasicMaterial({ color: ARROW_OUTLINE_COLOR, side: THREE.DoubleSide }),
  };
}

function addBox(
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

function buildDiagonalCornerMaskMap(
  routes: readonly RoutedRoad[],
  forecourts: readonly BuildingForecourt[],
): Map<string, number> {
  const map = new Map<string, number>();
  const addCorner = (access: RouteEndpointAccess | undefined) => {
    if (!access || !access.isDiagonal || !access.receivingCorner) return;
    const k = cellKey(access.portCell.gx, access.portCell.gz);
    map.set(k, (map.get(k) ?? 0) | cornerBitFor(access.receivingCorner.sx, access.receivingCorner.sz));
  };
  for (const r of routes) {
    if (r.isFallback) continue;
    addCorner(r.startAccess);
    addCorner(r.endAccess);
  }
  for (const fc of forecourts) {
    if (!fc.isDiagonal || !fc.receivingCorner || fc.cells.length === 0) continue;
    const cell = fc.cells[0]!;
    const k = cellKey(cell.gx, cell.gz);
    map.set(k, (map.get(k) ?? 0) | cornerBitFor(fc.receivingCorner.sx, fc.receivingCorner.sz));
  }
  return map;
}

export function buildForecourtInteriorCornerMap(
  forecourts: readonly BuildingForecourt[],
): Map<string, { readonly skipMask: number; readonly outerCurbMask: number }> {
  const result = new Map<string, { skipMask: number; outerCurbMask: number }>();
  for (const fc of forecourts) {
    if (fc.isDiagonal || fc.cells.length <= 1) continue;
    const cellSet = new Set(fc.cells.map((c) => cellKey(c.gx, c.gz)));
    const nx = Math.round(fc.normal.x);
    const nz = Math.round(fc.normal.y);
    for (const c of fc.cells) {
      const k = cellKey(c.gx, c.gz);
      let skipMask = 0;
      let outerCurbMask = 0;
      for (const sx of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          const bit = cornerBitFor(sx, sz);
          const hasX = cellSet.has(cellKey(c.gx + sx, c.gz));
          const hasZ = cellSet.has(cellKey(c.gx, c.gz + sz));
          if (hasX || hasZ) {
            skipMask |= bit;
            if (!hasX || !hasZ) {
              // Keep outer perimeter curb continuous across unified forecourt seams,
              // omitting building-facing seam posts symmetrically for all 4 cardinal normals.
              if (hasX && !hasZ && sz !== -nz) {
                outerCurbMask |= bit;
              } else if (hasZ && !hasX && sx !== -nx) {
                outerCurbMask |= bit;
              }
            }
          }
        }
      }
      result.set(k, { skipMask, outerCurbMask });
    }
  }
  return result;
}

interface DeckTrim {
  readonly trimNeg: boolean;
  readonly trimPos: boolean;
}

function renderElevatedDeckSegment(
  group: THREE.Group,
  wx: number,
  wz: number,
  axis: 'ew' | 'ns',
  mats: RoadMaterials,
  name: string,
  trim?: DeckTrim,
): THREE.Mesh {
  const deckY = Y_OVERPASS_DECK;
  const railY = deckY + OVERPASS_THICK / 2 + 0.04;
  const overpassMarkY = deckY + OVERPASS_THICK / 2 + MARKING_THICK / 2;
  const startOff = -HALF_CELL + (trim?.trimNeg ? CURB_THICK : 0);
  const endOff = HALF_CELL - (trim?.trimPos ? CURB_THICK : 0);
  const deckLen = endOff - startOff;
  const centerOff = (startOff + endOff) / 2;

  if (axis === 'ew') {
    const cx = wx + centerOff;
    const deckMesh = addBox(group, deckLen, OVERPASS_THICK, ROAD_WIDTH, cx, deckY, wz, mats.overpass, 0, name);
    addBox(group, deckLen, 0.08, CURB_THICK, cx, railY, wz - CURB_CENTER_OFFSET, mats.curb);
    addBox(group, deckLen, 0.08, CURB_THICK, cx, railY, wz + CURB_CENTER_OFFSET, mats.curb);
    addBox(group, Math.min(0.5, deckLen * 0.52), MARKING_THICK, DASH_WIDTH, cx, overpassMarkY, wz, mats.marking);
    return deckMesh;
  }

  const cz = wz + centerOff;
  const deckMesh = addBox(group, ROAD_WIDTH, OVERPASS_THICK, deckLen, wx, deckY, cz, mats.overpass, 0, name);
  addBox(group, CURB_THICK, 0.08, deckLen, wx - CURB_CENTER_OFFSET, railY, cz, mats.curb);
  addBox(group, CURB_THICK, 0.08, deckLen, wx + CURB_CENTER_OFFSET, railY, cz, mats.curb);
  addBox(group, DASH_WIDTH, MARKING_THICK, Math.min(0.5, deckLen * 0.52), wx, overpassMarkY, cz, mats.marking);
  return deckMesh;
}

/**
 * Render one exact 1.0 x 1.0 warm-town voxel road tile with strictly disjoint asphalt arms,
 * raised stone curb edges on unconnected sides, aligned lane stripes, and overpass handling
 * independent of `four_way` classification (fixing the T1.3 t_junction crossing defect).
 */
function renderTile(
  group: THREE.Group,
  gx: number,
  gz: number,
  bitmask: number,
  crossing: CellCrossingInfo | undefined,
  mats: RoadMaterials,
  diagCornerMask = 0,
  forecourtCorners?: { readonly skipMask: number; readonly outerCurbMask: number },
  deckTrim?: DeckTrim,
): void {
  const wx = gx * CELL;
  const wz = gz * CELL;
  const asphaltY = Y_ASPHALT_HEIGHT / 2;
  const curbY = Y_CURB_HEIGHT / 2;
  const markY = Y_MARKING;

  // Non-connecting crossing: ALWAYS render lower axis at ground level and upper axis as a raised
  // overpass deck, regardless of whether `bitmask` classifies as `four_way`, `t_junction`, etc.
  if (crossing) {
    const lowerAxis = crossing.upperAxis === 'ew' ? 'ns' : 'ew';
    addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx, asphaltY, wz, mats.asphalt);

    if (lowerAxis === 'ns') {
      addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, CURB_THICK, wx, asphaltY, wz - ARM_CENTER_OFFSET, mats.asphalt);
      addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, CURB_THICK, wx, asphaltY, wz + ARM_CENTER_OFFSET, mats.asphalt);
      addBox(group, CURB_THICK, Y_CURB_HEIGHT, ROAD_WIDTH, wx + CURB_CENTER_OFFSET, curbY, wz, mats.curb);
      addBox(group, CURB_THICK, Y_CURB_HEIGHT, ROAD_WIDTH, wx - CURB_CENTER_OFFSET, curbY, wz, mats.curb);
      addBox(group, DASH_WIDTH, MARKING_THICK, 0.46, wx, markY, wz, mats.marking);
    } else {
      addBox(group, CURB_THICK, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx + ARM_CENTER_OFFSET, asphaltY, wz, mats.asphalt);
      addBox(group, CURB_THICK, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx - ARM_CENTER_OFFSET, asphaltY, wz, mats.asphalt);
      addBox(group, ROAD_WIDTH, Y_CURB_HEIGHT, CURB_THICK, wx, curbY, wz - CURB_CENTER_OFFSET, mats.curb);
      addBox(group, ROAD_WIDTH, Y_CURB_HEIGHT, CURB_THICK, wx, curbY, wz + CURB_CENTER_OFFSET, mats.curb);
      addBox(group, 0.46, MARKING_THICK, DASH_WIDTH, wx, markY, wz, mats.marking);
    }

    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        addBox(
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

    const deckMesh = renderElevatedDeckSegment(
      group,
      wx,
      wz,
      crossing.upperAxis,
      mats,
      'road_overpass_deck',
      deckTrim,
    );
    deckMesh.userData = {
      crossing: {
        cellKey: crossing.cellKey,
        upperAxis: crossing.upperAxis,
        upperEdgeIds: crossing.upperEdgeIds,
        lowerEdgeIds: crossing.lowerEdgeIds,
      },
    };
    return;
  }

  if (diagCornerMask !== 0) {
    renderIntegratedRoadTile(group, gx, gz, bitmask, diagCornerMask, mats);
    return;
  }

  const hasN = (bitmask & DIR_BIT_N) !== 0;
  const hasE = (bitmask & DIR_BIT_E) !== 0;
  const hasS = (bitmask & DIR_BIT_S) !== 0;
  const hasW = (bitmask & DIR_BIT_W) !== 0;

  // 1. Center asphalt core (0.76 x 0.76)
  addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx, asphaltY, wz, mats.asphalt);

  // 2. Disjoint asphalt arms for connected sides; raised stone curbs for unconnected sides
  if (hasN) {
    addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, CURB_THICK, wx, asphaltY, wz - ARM_CENTER_OFFSET, mats.asphalt);
  } else {
    addBox(group, ROAD_WIDTH, Y_CURB_HEIGHT, CURB_THICK, wx, curbY, wz - CURB_CENTER_OFFSET, mats.curb);
  }

  if (hasS) {
    addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, CURB_THICK, wx, asphaltY, wz + ARM_CENTER_OFFSET, mats.asphalt);
  } else {
    addBox(group, ROAD_WIDTH, Y_CURB_HEIGHT, CURB_THICK, wx, curbY, wz + CURB_CENTER_OFFSET, mats.curb);
  }

  if (hasE) {
    addBox(group, CURB_THICK, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx + ARM_CENTER_OFFSET, asphaltY, wz, mats.asphalt);
  } else {
    addBox(group, CURB_THICK, Y_CURB_HEIGHT, ROAD_WIDTH, wx + CURB_CENTER_OFFSET, curbY, wz, mats.curb);
  }

  if (hasW) {
    addBox(group, CURB_THICK, Y_ASPHALT_HEIGHT, ROAD_WIDTH, wx - ARM_CENTER_OFFSET, asphaltY, wz, mats.asphalt);
  } else {
    addBox(group, CURB_THICK, Y_CURB_HEIGHT, ROAD_WIDTH, wx - CURB_CENTER_OFFSET, curbY, wz, mats.curb);
  }

  // 3. Four 0.12 x 0.12 corner blocks (asphalt inside unified forecourts; raised curbs elsewhere)
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const bit = cornerBitFor(sx, sz);
      const isForecourtInterior = forecourtCorners && (forecourtCorners.skipMask & bit) !== 0;
      if (isForecourtInterior && !(forecourtCorners.outerCurbMask & bit)) {
        addBox(
          group,
          CURB_THICK,
          Y_ASPHALT_HEIGHT,
          CURB_THICK,
          wx + sx * CURB_CENTER_OFFSET,
          asphaltY,
          wz + sz * CURB_CENTER_OFFSET,
          mats.asphalt,
        );
      } else {
        addBox(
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
  }

  // 4. Centered dashed lane markings aligned cleanly across straight, corner, T, and 4-way tiles
  const kind = classifyRoadTile(bitmask);

  if (kind === 'straight') {
    if (hasN && hasS) {
      addBox(group, DASH_WIDTH, MARKING_THICK, 0.46, wx, markY, wz, mats.marking);
    } else {
      addBox(group, 0.46, MARKING_THICK, DASH_WIDTH, wx, markY, wz, mats.marking);
    }
  } else if (kind === 'corner' || kind === 't_junction') {
    addBox(group, DASH_WIDTH, MARKING_THICK, DASH_WIDTH, wx, markY, wz, mats.marking);
    const tickLen = 0.22;
    const tickOffset = DASH_WIDTH / 2 + tickLen / 2;
    if (hasN) addBox(group, DASH_WIDTH, MARKING_THICK, tickLen, wx, markY, wz - tickOffset, mats.marking);
    if (hasS) addBox(group, DASH_WIDTH, MARKING_THICK, tickLen, wx, markY, wz + tickOffset, mats.marking);
    if (hasE) addBox(group, tickLen, MARKING_THICK, DASH_WIDTH, wx + tickOffset, markY, wz, mats.marking);
    if (hasW) addBox(group, tickLen, MARKING_THICK, DASH_WIDTH, wx - tickOffset, markY, wz, mats.marking);
  } else if (kind === 'four_way') {
    const tickLen = 0.2;
    const tickOffset = 0.18;
    addBox(group, 0.18, OVERLAY_THICK, 0.18, wx, Y_CROSSING_OVERLAY, wz, mats.overlay);
    addBox(group, DASH_WIDTH, OVERLAY_THICK, tickLen, wx, Y_CROSSING_OVERLAY, wz - tickOffset - tickLen / 2, mats.overlay);
    addBox(group, DASH_WIDTH, OVERLAY_THICK, tickLen, wx, Y_CROSSING_OVERLAY, wz + tickOffset + tickLen / 2, mats.overlay);
    addBox(group, tickLen, OVERLAY_THICK, DASH_WIDTH, wx + tickOffset + tickLen / 2, Y_CROSSING_OVERLAY, wz, mats.overlay);
    addBox(group, tickLen, OVERLAY_THICK, DASH_WIDTH, wx - tickOffset - tickLen / 2, Y_CROSSING_OVERLAY, wz, mats.overlay);
  }
}

/**
 * Bridge any remaining gap between a building's flush +Z front plinth (`anchor.y`) and
 * the North edge of its `portCell` (`port.gz - 0.5`) without overlapping the tile itself.
 */
function renderEntranceStub(
  group: THREE.Group,
  anchor: { x: number; y: number },
  port: GridCell,
  mats: RoadMaterials,
): void {
  const tileNorthZ = port.gz * CELL - HALF_CELL;
  const gapLen = tileNorthZ - anchor.y;
  if (gapLen <= 0.01) return;

  const wx = port.gx * CELL;
  const midZ = anchor.y + gapLen / 2;
  addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, gapLen, wx, Y_ASPHALT_HEIGHT / 2, midZ, mats.asphalt);
  addBox(group, CURB_THICK, Y_CURB_HEIGHT, gapLen, wx - CURB_CENTER_OFFSET, Y_CURB_HEIGHT / 2, midZ, mats.curb);
  addBox(group, CURB_THICK, Y_CURB_HEIGHT, gapLen, wx + CURB_CENTER_OFFSET, Y_CURB_HEIGHT / 2, midZ, mats.curb);
}

function renderPolylineSegment(
  group: THREE.Group,
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  laneOffset: number,
  mats: RoadMaterials,
): void {
  const dx = p1.x - p0.x;
  const dz = p1.y - p0.y;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return;
  const angle = Math.atan2(dx, dz);
  const nx = -dz / len;
  const nz = dx / len;
  const ox = nx * laneOffset;
  const oz = nz * laneOffset;
  const midX = (p0.x + p1.x) / 2 + ox;
  const midZ = (p0.y + p1.y) / 2 + oz;

  addBox(group, ROAD_WIDTH, Y_ASPHALT_HEIGHT, len, midX, Y_ASPHALT_HEIGHT / 2, midZ, mats.asphalt, angle);
  addBox(
    group,
    CURB_THICK,
    Y_CURB_HEIGHT,
    len,
    midX - nx * CURB_CENTER_OFFSET,
    Y_CURB_HEIGHT / 2,
    midZ - nz * CURB_CENTER_OFFSET,
    mats.curb,
    angle,
  );
  addBox(
    group,
    CURB_THICK,
    Y_CURB_HEIGHT,
    len,
    midX + nx * CURB_CENTER_OFFSET,
    Y_CURB_HEIGHT / 2,
    midZ + nz * CURB_CENTER_OFFSET,
    mats.curb,
    angle,
  );

  const dashStep = 1.0;
  const dashCount = Math.max(1, Math.floor(len / dashStep));
  for (let d = 0; d < dashCount; d++) {
    const t = (d + 0.5) / dashCount;
    addBox(
      group,
      DASH_WIDTH,
      MARKING_THICK,
      0.44,
      p0.x + dx * t + ox,
      Y_MARKING,
      p0.y + dz * t + oz,
      mats.marking,
      angle,
    );
  }
}

/** Build a bold flat chevron/arrowhead mesh pointing along +Z in local space. */
function createChevronGeometry(scale = 1): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.28 * scale);
  shape.lineTo(0.26 * scale, -0.14 * scale);
  shape.lineTo(0.11 * scale, -0.14 * scale);
  shape.lineTo(0, 0.05 * scale);
  shape.lineTo(-0.11 * scale, -0.14 * scale);
  shape.lineTo(-0.26 * scale, -0.14 * scale);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape);
  // Maps local +Y -> +Z so rotation.y = Math.atan2(dx, dz) points strictly along (dx, dz).
  geom.rotateX(Math.PI / 2);
  return geom;
}

function addChevronAtPoint(
  group: THREE.Group,
  x: number,
  z: number,
  dx: number,
  dz: number,
  laneOffset: number,
  edgeId: string,
  mats: RoadMaterials,
  y = Y_ARROW,
): void {
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return;
  const nx = -dz / len;
  const nz = dx / len;
  const mx = x + nx * laneOffset;
  const mz = z + nz * laneOffset;
  const angle = Math.atan2(dx, dz);

  const arrowGroup = new THREE.Group();
  arrowGroup.name = `edge_direction_arrow_${edgeId}`;
  arrowGroup.position.set(mx, 0, mz);
  arrowGroup.rotation.y = angle;

  // Dark outline strictly above white dashes (0.065) and strictly below amber fill (Y_ARROW)
  const outline = new THREE.Mesh(createChevronGeometry(1.18), mats.arrowOutline);
  outline.position.y = y - 0.001;
  arrowGroup.add(outline);

  const fill = new THREE.Mesh(createChevronGeometry(1.0), mats.arrowFill);
  fill.position.y = y;
  arrowGroup.add(fill);

  group.add(arrowGroup);
}

function renderArrowheads(
  group: THREE.Group,
  road: RoutedRoad,
  tileConns: TileConnections,
  mats: RoadMaterials,
): void {
  const cells = road.gridCells;
  if (cells.length < 2) {
    if (road.points.length >= 2) {
      const mid = Math.floor((road.points.length - 1) / 2);
      const p0 = road.points[mid]!;
      const p1 = road.points[mid + 1]!;
      addChevronAtPoint(
        group,
        (p0.x + p1.x) / 2,
        (p0.y + p1.y) / 2,
        p1.x - p0.x,
        p1.y - p0.y,
        road.laneOffset,
        road.edgeId,
        mats,
      );
    }
    return;
  }

  const crossingKeys = new Set(road.crossings.map((c) => cellKey(c.cell.gx, c.cell.gz)));
  const isJunction = (cell: GridCell): boolean => {
    const kind = classifyRoadTile(tileConns.get(cellKey(cell.gx, cell.gz)) ?? 0);
    return kind === 't_junction' || kind === 'four_way';
  };

  const chosen = new Set<number>();
  let straightRun = 0;

  for (let i = 1; i < cells.length - 1; i++) {
    const prev = cells[i - 1]!;
    const curr = cells[i]!;
    const next = cells[i + 1]!;
    const key = cellKey(curr.gx, curr.gz);
    if (crossingKeys.has(key)) {
      straightRun = 0;
      continue;
    }

    const dx1 = curr.gx - prev.gx;
    const dz1 = curr.gz - prev.gz;
    const dx2 = next.gx - curr.gx;
    const dz2 = next.gz - curr.gz;
    const isStraight = dx1 === dx2 && dz1 === dz2;

    if (isStraight) {
      straightRun++;
      if (straightRun % 3 === 2) {
        chosen.add(i);
      }
    } else {
      straightRun = 0;
    }

    // Place a clear directional cue right before junctions and before the target port
    if (i === cells.length - 2 || isJunction(next)) {
      chosen.add(i);
    }
  }

  let placed = 0;
  for (const idx of [...chosen].sort((a, b) => a - b)) {
    const curr = cells[idx]!;
    const prev = cells[idx - 1]!;
    const next = cells[idx + 1]!;
    // Follow outgoing direction toward next cell (or incoming if turning right into port)
    const dx = next.gx - curr.gx || curr.gx - prev.gx;
    const dz = next.gz - curr.gz || curr.gz - prev.gz;
    addChevronAtPoint(
      group,
      curr.gx * CELL,
      curr.gz * CELL,
      dx,
      dz,
      road.laneOffset,
      road.edgeId,
      mats,
      Y_ARROW,
    );
    placed++;
  }

  // Guarantee at least one directional cue on short/crossed directed edges
  if (placed === 0) {
    const c0 = cells[0]!;
    const c1 = cells[1]!;
    addChevronAtPoint(
      group,
      ((c0.gx + c1.gx) / 2) * CELL,
      ((c0.gz + c1.gz) / 2) * CELL,
      c1.gx - c0.gx,
      c1.gz - c0.gz,
      road.laneOffset,
      road.edgeId,
      mats,
      Y_ARROW,
    );
  }
}

function buildTileEdgeCounts(routes: readonly RoutedRoad[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const road of routes) {
    if (road.isFallback) continue;
    const seen = new Set<string>();
    for (const c of road.gridCells) {
      const k = cellKey(c.gx, c.gz);
      if (seen.has(k)) continue;
      seen.add(k);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  return counts;
}

function buildPortAndJunctionKeys(
  routes: readonly RoutedRoad[],
  tileConns: TileConnections,
  crossingMap: Map<string, CellCrossingInfo>,
): Set<string> {
  const blocked = new Set<string>();
  for (const road of routes) {
    if (road.isFallback || road.gridCells.length === 0) continue;
    const first = road.gridCells[0]!;
    const last = road.gridCells[road.gridCells.length - 1]!;
    blocked.add(cellKey(first.gx, first.gz));
    blocked.add(cellKey(last.gx, last.gz));
  }
  for (const [key, bitmask] of tileConns) {
    const kind = classifyRoadTile(bitmask);
    if (kind === 't_junction' || kind === 'four_way' || crossingMap.has(key)) {
      blocked.add(key);
    }
  }
  return blocked;
}

function isAdjacentToAnyKey(cell: GridCell, keys: ReadonlySet<string>): boolean {
  return (
    keys.has(cellKey(cell.gx, cell.gz)) ||
    keys.has(cellKey(cell.gx + 1, cell.gz)) ||
    keys.has(cellKey(cell.gx - 1, cell.gz)) ||
    keys.has(cellKey(cell.gx, cell.gz + 1)) ||
    keys.has(cellKey(cell.gx, cell.gz - 1))
  );
}

function isNearBuilding(x: number, z: number, vertices: readonly Vertex[]): boolean {
  const limit = BUILDING_HALF_FOOTPRINT + BUILDING_SIGN_BUFFER;
  return vertices.some(
    (v) =>
      x >= v.position.x - limit &&
      x <= v.position.x + limit &&
      z >= v.position.y - limit &&
      z <= v.position.y + limit,
  );
}

function longestContiguousRun(indices: readonly number[]): number[] {
  if (indices.length === 0) return [];
  let bestStart = 0;
  let bestLen = 1;
  let runStart = 0;
  let runLen = 1;
  for (let i = 1; i < indices.length; i++) {
    if (indices[i]! === indices[i - 1]! + 1) {
      runLen++;
    } else {
      if (runLen > bestLen) {
        bestStart = runStart;
        bestLen = runLen;
      }
      runStart = i;
      runLen = 1;
    }
  }
  if (runLen > bestLen) {
    bestStart = runStart;
    bestLen = runLen;
  }
  return indices.slice(bestStart, bestStart + bestLen);
}

function orderMiddleOut(indices: readonly number[]): number[] {
  if (indices.length === 0) return [];
  const mid = Math.floor((indices.length - 1) / 2);
  const out: number[] = [indices[mid]!];
  for (let d = 1; d < indices.length; d++) {
    if (mid + d < indices.length) out.push(indices[mid + d]!);
    if (mid - d >= 0) out.push(indices[mid - d]!);
  }
  return out;
}

function cellTangent(cells: readonly GridCell[], idx: number): { tx: number; tz: number } {
  const cell = cells[idx]!;
  const prev = idx > 0 ? cells[idx - 1]! : cell;
  const next = idx < cells.length - 1 ? cells[idx + 1]! : cell;
  const tx = next.gx - prev.gx;
  const tz = next.gz - prev.gz;
  const len = Math.hypot(tx, tz) || 1;
  return { tx: tx / len, tz: tz / len };
}

/**
 * Pure deterministic weight-sign placement planner across all routed roads.
 * Prioritizes exclusive tiles away from junctions/ports, falls back to `U–V: W` only
 * when an edge has zero exclusive tiles, flips curbs away from building footprints + roof buffers,
 * and nudges signs apart if two land within 1.5 tiles.
 */
export function computeWeightSignPlacements(
  routes: readonly RoutedRoad[],
  vertices: readonly Vertex[],
): WeightSignPlacement[] {
  const tileConns = buildTileConnections(routes);
  const crossingMap = buildCrossingMap(routes);
  const tileEdgeCounts = buildTileEdgeCounts(routes);
  const portAndJunctionKeys = buildPortAndJunctionKeys(routes, tileConns, crossingMap);
  const vertexLabelById = new Map(vertices.map((v) => [v.id, v.label]));
  const placed: Array<{ x: number; z: number }> = [];
  const results: WeightSignPlacement[] = [];

  for (const road of routes) {
    const weightStr = formatEdgeWeight(road.weight);
    const srcLabel = vertexLabelById.get(road.sourceId) ?? road.sourceId;
    const dstLabel = vertexLabelById.get(road.targetId) ?? road.targetId;
    const cells = road.gridCells;

    if (road.isFallback || cells.length === 0) {
      let ax = 0;
      let az = 0;
      let tx = 1;
      let tz = 0;
      if (road.points.length >= 2) {
        const mid = Math.floor(road.points.length / 2);
        const p0 = road.points[mid - 1] ?? road.points[0]!;
        const p1 = road.points[mid] ?? road.points[road.points.length - 1]!;
        ax = (p0.x + p1.x) / 2;
        az = (p0.y + p1.y) / 2;
        const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
        tx = (p1.x - p0.x) / len;
        tz = (p1.y - p0.y) / len;
      } else if (road.points[0]) {
        ax = road.points[0].x;
        az = road.points[0].y;
      }
      const px = -tz;
      const pz = tx;
      const dist = CURB_SIGN_OFFSET + Math.abs(road.laneOffset);
      const pref = road.laneOffset < 0 ? -1 : 1;
      let sx = ax + px * pref * dist;
      let sz = az + pz * pref * dist;
      if (vertices.length > 0 && isNearBuilding(sx, sz, vertices)) {
        sx = ax - px * pref * dist;
        sz = az - pz * pref * dist;
      }
      placed.push({ x: sx, z: sz });
      results.push({
        edgeId: road.edgeId,
        label: weightStr,
        isSharedFallback: false,
        anchorCell: null,
        x: sx,
        z: sz,
      });
      continue;
    }

    const exclusiveAll: number[] = [];
    const exclusiveClear: number[] = [];
    const exclusiveNonAdjacent: number[] = [];

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      const k = cellKey(c.gx, c.gz);
      if ((tileEdgeCounts.get(k) ?? 0) !== 1) continue;
      exclusiveAll.push(i);
      if (!portAndJunctionKeys.has(k)) {
        exclusiveClear.push(i);
        if (!isAdjacentToAnyKey(c, portAndJunctionKeys)) {
          exclusiveNonAdjacent.push(i);
        }
      }
    }

    const isSharedFallback = exclusiveAll.length === 0;
    const label = isSharedFallback ? `${srcLabel}\u2013${dstLabel}: ${weightStr}` : weightStr;

    let primaryIndices: number[];
    if (!isSharedFallback) {
      const tier =
        exclusiveNonAdjacent.length > 0
          ? exclusiveNonAdjacent
          : exclusiveClear.length > 0
            ? exclusiveClear
            : exclusiveAll;
      const bestRun = longestContiguousRun(tier);
      primaryIndices = orderMiddleOut(bestRun);
      // Append remaining exclusive tiles as secondary nudge candidates
      const seenIdx = new Set(primaryIndices);
      for (const idx of orderMiddleOut(exclusiveClear.length > 0 ? exclusiveClear : exclusiveAll)) {
        if (!seenIdx.has(idx)) {
          primaryIndices.push(idx);
          seenIdx.add(idx);
        }
      }
    } else {
      const allIndices = cells.map((_, i) => i);
      const nonJunction = allIndices.filter((i) => !portAndJunctionKeys.has(cellKey(cells[i]!.gx, cells[i]!.gz)));
      primaryIndices = orderMiddleOut(nonJunction.length > 0 ? nonJunction : allIndices);
    }

    interface Candidate {
      readonly cell: GridCell;
      readonly x: number;
      readonly z: number;
      readonly buildingClear: boolean;
      readonly signClear: boolean;
      readonly grassClear: boolean;
    }

    const dist = CURB_SIGN_OFFSET + Math.abs(road.laneOffset);
    const sideOrder: readonly (1 | -1)[] = road.laneOffset < 0 ? [-1, 1] : [1, -1];
    let best: Candidate | null = null;

    const score = (c: Candidate): number =>
      (c.buildingClear ? 4 : 0) + (c.signClear ? 2 : 0) + (c.grassClear ? 1 : 0);

    outer: for (const idx of primaryIndices) {
      const cell = cells[idx]!;
      const wx = cell.gx * CELL;
      const wz = cell.gz * CELL;
      const { tx, tz } = cellTangent(cells, idx);
      const px = -tz;
      const pz = tx;

      for (const side of sideOrder) {
        const sx = wx + px * side * dist;
        const sz = wz + pz * side * dist;
        const buildingClear = vertices.length === 0 || !isNearBuilding(sx, sz, vertices);
        const signClear = placed.every((p) => Math.hypot(sx - p.x, sz - p.z) >= MIN_SIGN_SEPARATION);
        const grassClear = !tileConns.has(cellKey(Math.round(sx / CELL), Math.round(sz / CELL)));
        const cand: Candidate = { cell, x: sx, z: sz, buildingClear, signClear, grassClear };

        if (!best || score(cand) > score(best)) {
          best = cand;
        }
        if (buildingClear && signClear && grassClear) {
          break outer;
        }
      }
    }

    const chosen = best!;
    placed.push({ x: chosen.x, z: chosen.z });
    results.push({
      edgeId: road.edgeId,
      label,
      isSharedFallback,
      anchorCell: chosen.cell,
      x: chosen.x,
      z: chosen.z,
    });
  }

  return results;
}

function createWeightSpriteTexture(label: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const isLong = label.length > 3;
  const charW = isLong ? 22 : 34;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(104, label.length * charW + 44);
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const w = canvas.width;
  const h = canvas.height;
  const pad = 5;
  const radius = 14;

  // Distinct warm-amber milepost plaque (#FDE68A -> #F59E0B face, #78350F border, #451A03 bold ink)
  const grad = ctx.createLinearGradient(0, pad, 0, h - pad);
  grad.addColorStop(0, '#FDE68A');
  grad.addColorStop(1, '#F59E0B');

  ctx.fillStyle = grad;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, radius);
  } else {
    ctx.rect(pad, pad, w - pad * 2, h - pad * 2);
  }
  ctx.fill();

  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#451A03';
  ctx.font = `bold ${isLong ? 34 : 44}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function renderSignpost(group: THREE.Group, placement: WeightSignPlacement): void {
  const { edgeId, label, isSharedFallback, anchorCell, x: sx, z: sz } = placement;

  const signGroup = new THREE.Group();
  signGroup.name = `edge_weight_signpost_${edgeId}`;
  signGroup.userData = {
    label,
    isSharedFallback,
    anchorCell,
    curbPosition: { x: sx, z: sz },
  };
  group.add(signGroup);

  const postMat = new THREE.MeshStandardMaterial({
    color: MILEPOST_WOOD_COLOR,
    roughness: 0.78,
    metalness: 0.14,
  });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.78, 8), postMat);
  post.name = `edge_weight_post_${edgeId}`;
  post.position.set(sx, 0.39, sz);
  post.castShadow = true;
  signGroup.add(post);

  const baseMat = new THREE.MeshStandardMaterial({
    color: MILEPOST_BASE_COLOR,
    roughness: 0.85,
    metalness: 0.06,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.18), baseMat);
  base.name = `edge_weight_base_${edgeId}`;
  base.position.set(sx, 0.04, sz);
  base.receiveShadow = true;
  signGroup.add(base);

  const tex = createWeightSpriteTexture(label);
  const spriteMat = new THREE.SpriteMaterial({
    map: tex,
    color: tex ? 0xffffff : 0xf59e0b,
    transparent: true,
    depthTest: true,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.name = `edge_weight_sprite_${edgeId}`;
  sprite.position.set(sx, 1.02, sz);
  const isLong = label.length > 3;
  const scaleY = 0.62;
  const aspect = Math.max(104, label.length * (isLong ? 22 : 34) + 44) / 80;
  sprite.scale.set(scaleY * aspect, scaleY, 1);
  signGroup.add(sprite);
}

function createRampGeometry(
  width: number,
  length: number,
  yStartBot: number,
  yStartTop: number,
  yEndBot: number,
  yEndTop: number,
): THREE.ExtrudeGeometry {
  const halfLen = length / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfLen, yStartBot);
  shape.lineTo(halfLen, yEndBot);
  shape.lineTo(halfLen, yEndTop);
  shape.lineTo(-halfLen, yStartTop);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geom.translate(0, 0, -width / 2);
  // Maps shape +X (high end) -> +Z, extrude +Z -> -X, keeping +Y up.
  geom.rotateY(-Math.PI / 2);
  return geom;
}

export interface OverpassRampSpec {
  readonly approachCell: GridCell;
  readonly crossingCell: GridCell;
  readonly axis: 'ew' | 'ns';
  /** Unit direction climbing from approachCell into crossingCell. */
  readonly dirX: number;
  readonly dirZ: number;
  /** 'full' spans the entire straight approach tile; 'compact' spans strictly across the 0.24 boundary outside [-0.38, +0.38]. */
  readonly kind: 'full' | 'compact';
}

export interface OverpassLayoutPlan {
  readonly elevatedSpans: ReadonlyMap<string, 'ew' | 'ns'>;
  readonly ramps: readonly OverpassRampSpec[];
  readonly deckTrims: ReadonlyMap<string, DeckTrim>;
  readonly suppressedGroundTiles: ReadonlySet<string>;
}

function planOverpassStructures(
  routes: readonly RoutedRoad[],
  tileConns: TileConnections,
  crossingMap: ReadonlyMap<string, CellCrossingInfo>,
  forecourts: readonly BuildingForecourt[],
): OverpassLayoutPlan {
  const expectedStraightMask = (axis: 'ew' | 'ns'): number =>
    axis === 'ew' ? DIR_BIT_E | DIR_BIT_W : DIR_BIT_N | DIR_BIT_S;

  const forecourtCells = new Set<string>();
  for (const fc of forecourts) {
    for (const c of fc.cells) forecourtCells.add(cellKey(c.gx, c.gz));
  }
  for (const r of routes) {
    if (r.isFallback) continue;
    if (r.startAccess) forecourtCells.add(cellKey(r.startAccess.portCell.gx, r.startAccess.portCell.gz));
    if (r.endAccess) forecourtCells.add(cellKey(r.endAccess.portCell.gx, r.endAccess.portCell.gz));
  }

  // 1. Promote straight non-crossing tiles bridging a 1-tile gap between two same-axis crossings
  //    into continuous elevated bridge deck spans (eliminating opposing scissor ramps).
  const elevatedSpans = new Map<string, 'ew' | 'ns'>();
  const suppressedGroundTiles = new Set<string>();

  for (const [k, mask] of tileConns) {
    if (crossingMap.has(k) || forecourtCells.has(k)) continue;
    const [gx, gz] = k.split(',').map(Number) as [number, number];
    if (mask === (DIR_BIT_E | DIR_BIT_W)) {
      const west = crossingMap.get(cellKey(gx - 1, gz));
      const east = crossingMap.get(cellKey(gx + 1, gz));
      if (west?.upperAxis === 'ew' && east?.upperAxis === 'ew') {
        elevatedSpans.set(k, 'ew');
        suppressedGroundTiles.add(k);
      }
    } else if (mask === (DIR_BIT_N | DIR_BIT_S)) {
      const north = crossingMap.get(cellKey(gx, gz - 1));
      const south = crossingMap.get(cellKey(gx, gz + 1));
      if (north?.upperAxis === 'ns' && south?.upperAxis === 'ns') {
        elevatedSpans.set(k, 'ns');
        suppressedGroundTiles.add(k);
      }
    }
  }

  const getElevatedAxis = (k: string): 'ew' | 'ns' | undefined =>
    crossingMap.get(k)?.upperAxis ?? elevatedSpans.get(k);

  // 2. Collect validated ramp candidates at every connected boundary between ground and elevated decks.
  interface RawCandidate {
    readonly approachKey: string;
    readonly approachCell: GridCell;
    readonly crossingKey: string;
    readonly crossingCell: GridCell;
    readonly axis: 'ew' | 'ns';
    readonly dirX: number;
    readonly dirZ: number;
  }

  const rawCandidates: RawCandidate[] = [];
  const candidatesPerApproach = new Map<string, number>();

  const elevatedEntries: Array<{ key: string; cell: GridCell; axis: 'ew' | 'ns' }> = [];
  for (const [k, c] of crossingMap) {
    elevatedEntries.push({ key: k, cell: c.cell, axis: c.upperAxis });
  }
  for (const [k, axis] of elevatedSpans) {
    const [gx, gz] = k.split(',').map(Number) as [number, number];
    elevatedEntries.push({ key: k, cell: { gx, gz }, axis });
  }

  for (const elev of elevatedEntries) {
    const offs =
      elev.axis === 'ew'
        ? [
            { dx: -1, dz: 0, outBit: DIR_BIT_W, inBit: DIR_BIT_E },
            { dx: 1, dz: 0, outBit: DIR_BIT_E, inBit: DIR_BIT_W },
          ]
        : [
            { dx: 0, dz: -1, outBit: DIR_BIT_N, inBit: DIR_BIT_S },
            { dx: 0, dz: 1, outBit: DIR_BIT_S, inBit: DIR_BIT_N },
          ];
    const elevMask = tileConns.get(elev.key) ?? 0;

    for (const off of offs) {
      if ((elevMask & off.outBit) === 0) continue;
      const ax = elev.cell.gx + off.dx;
      const az = elev.cell.gz + off.dz;
      const ak = cellKey(ax, az);
      if (getElevatedAxis(ak) === elev.axis) continue;
      if (crossingMap.has(ak)) continue;

      const approachMask = tileConns.get(ak);
      if (approachMask === undefined || (approachMask & off.inBit) === 0) continue;

      rawCandidates.push({
        approachKey: ak,
        approachCell: { gx: ax, gz: az },
        crossingKey: elev.key,
        crossingCell: elev.cell,
        axis: elev.axis,
        dirX: -off.dx,
        dirZ: -off.dz,
      });
      candidatesPerApproach.set(ak, (candidatesPerApproach.get(ak) ?? 0) + 1);
    }
  }

  // 3. Assign full-cell vs compact boundary abutment ramps without overlapping forecourts,
  //    corners, junction cores, or opposing ramps.
  const ramps: OverpassRampSpec[] = [];
  const deckTrims = new Map<string, { trimNeg: boolean; trimPos: boolean }>();

  for (const cand of rawCandidates) {
    const approachMask = tileConns.get(cand.approachKey) ?? 0;
    const isCleanFull =
      approachMask === expectedStraightMask(cand.axis) &&
      !forecourtCells.has(cand.approachKey) &&
      (candidatesPerApproach.get(cand.approachKey) ?? 0) === 1;

    if (isCleanFull) {
      suppressedGroundTiles.add(cand.approachKey);
      ramps.push({
        approachCell: cand.approachCell,
        crossingCell: cand.crossingCell,
        axis: cand.axis,
        dirX: cand.dirX,
        dirZ: cand.dirZ,
        kind: 'full',
      });
    } else {
      const trim = deckTrims.get(cand.crossingKey) ?? { trimNeg: false, trimPos: false };
      if (cand.dirX > 0 || cand.dirZ > 0) {
        trim.trimNeg = true;
      } else {
        trim.trimPos = true;
      }
      deckTrims.set(cand.crossingKey, trim);
      ramps.push({
        approachCell: cand.approachCell,
        crossingCell: cand.crossingCell,
        axis: cand.axis,
        dirX: cand.dirX,
        dirZ: cand.dirZ,
        kind: 'compact',
      });
    }
  }

  return { elevatedSpans, ramps, deckTrims, suppressedGroundTiles };
}

function renderOverpassApproachRamp(
  group: THREE.Group,
  spec: OverpassRampSpec,
  mats: RoadMaterials,
): void {
  const { approachCell, crossingCell, dirX, dirZ, kind } = spec;
  const isFull = kind === 'full';
  const rampLength = isFull ? CELL : CURB_THICK * 2;
  const cx = isFull
    ? approachCell.gx * CELL
    : (crossingCell.gx - dirX * HALF_CELL) * CELL;
  const cz = isFull
    ? approachCell.gz * CELL
    : (crossingCell.gz - dirZ * HALF_CELL) * CELL;
  const rotY = Math.atan2(dirX, dirZ);

  const deckBotY = Y_OVERPASS_DECK - OVERPASS_THICK / 2;
  const deckTopY = Y_OVERPASS_DECK + OVERPASS_THICK / 2;
  const railTopY = deckTopY + 0.08;

  const rampMesh = new THREE.Mesh(
    createRampGeometry(ROAD_WIDTH, rampLength, 0, Y_ASPHALT_HEIGHT, deckBotY, deckTopY),
    mats.overpass,
  );
  rampMesh.position.set(cx, 0, cz);
  rampMesh.rotation.y = rotY;
  rampMesh.receiveShadow = true;
  rampMesh.name = 'road_overpass_ramp';
  rampMesh.userData = { ramp: spec };
  group.add(rampMesh);

  // Flanking sloped curb rails aligned flush with ground curbs and bridge rails
  const perpX = dirZ;
  const perpZ = -dirX;
  for (const side of [-1, 1] as const) {
    const railMesh = new THREE.Mesh(
      createRampGeometry(CURB_THICK, rampLength, 0, Y_CURB_HEIGHT, deckBotY, railTopY),
      mats.curb,
    );
    railMesh.position.set(cx + perpX * side * CURB_CENTER_OFFSET, 0, cz + perpZ * side * CURB_CENTER_OFFSET);
    railMesh.rotation.y = rotY;
    railMesh.receiveShadow = true;
    railMesh.name = 'road_overpass_ramp_rail';
    group.add(railMesh);
  }

  // Tilted centerline dash along full-cell ramp surfaces
  if (isFull) {
    const pitch = Math.atan2(deckTopY - Y_ASPHALT_HEIGHT, rampLength);
    const midY = (Y_ASPHALT_HEIGHT + deckTopY) / 2 + MARKING_THICK / 2 + 0.002;
    const dashMesh = new THREE.Mesh(
      new THREE.BoxGeometry(DASH_WIDTH, MARKING_THICK, rampLength * 0.46),
      mats.marking,
    );
    dashMesh.position.set(cx, midY, cz);
    dashMesh.rotation.order = 'YXZ';
    dashMesh.rotation.y = rotY;
    dashMesh.rotation.x = -pitch;
    group.add(dashMesh);
  }
}

/** Dispose every geometry, non-shared material, and texture on road meshes, arrows, and weight sprites. */
export function disposeRoadGroup(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (!mat.userData?.shared) {
          if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial) {
            mat.map?.dispose();
          }
          mat.dispose();
        }
      }
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
      obj.geometry.dispose();
    }
  });
}

export function createRoadNetworkGroup(
  routes: readonly RoutedRoad[],
  options: RoadRenderOptions,
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'road_network';

  const mats = makeMaterials();
  const thresholdMat = new THREE.MeshStandardMaterial({
    color: RENDERER_PALETTE.plinthStoneCool,
    roughness: 0.88,
    metalness: 0.02,
  });
  const forecourts = options.forecourts ?? [];
  const tileConns = buildTileConnections(routes, forecourts);
  const crossingMap = buildCrossingMap(routes, forecourts);
  const diagCornerMap = buildDiagonalCornerMaskMap(routes, forecourts);
  const forecourtCornerMap = buildForecourtInteriorCornerMap(forecourts);
  const overpassPlan = planOverpassStructures(routes, tileConns, crossingMap, forecourts);

  for (const [spanKey, axis] of overpassPlan.elevatedSpans) {
    const [gx, gz] = spanKey.split(',').map(Number) as [number, number];
    const spanGroup = new THREE.Group();
    spanGroup.name = `overpass_span_${spanKey}`;
    renderElevatedDeckSegment(
      spanGroup,
      gx * CELL,
      gz * CELL,
      axis,
      mats,
      'road_overpass_span_deck',
      overpassPlan.deckTrims.get(spanKey),
    );
    root.add(spanGroup);
  }

  for (const ramp of overpassPlan.ramps) {
    renderOverpassApproachRamp(root, ramp, mats);
  }

  for (const [key, bitmask] of tileConns) {
    if (overpassPlan.suppressedGroundTiles.has(key)) continue;
    const [gx, gz] = key.split(',').map(Number) as [number, number];
    const tileGroup = new THREE.Group();
    tileGroup.name = `tile_${key}`;
    renderTile(
      tileGroup,
      gx,
      gz,
      bitmask,
      crossingMap.get(key),
      mats,
      diagCornerMap.get(key) ?? 0,
      forecourtCornerMap.get(key),
      overpassPlan.deckTrims.get(key),
    );
    root.add(tileGroup);
  }

  const signPlacements = options.weighted
    ? computeWeightSignPlacements(routes, options.vertices ?? [])
    : [];
  const signByEdgeId = new Map(signPlacements.map((p) => [p.edgeId, p]));
  const renderedAccessKeys = new Set<string>();

  const renderEndpointAccess = (access: RouteEndpointAccess) => {
    const key = `${access.vertexId}:${access.localSide}:${access.portCell.gx},${access.portCell.gz}`;
    if (renderedAccessKeys.has(key)) return;
    renderedAccessKeys.add(key);
    if (access.isDiagonal && access.receivingCorner) {
      renderDiagonalDriveway(
        root,
        {
          buildingCenter: { x: access.buildingCenter.x, z: access.buildingCenter.y },
          normal: { x: access.normal.x, z: access.normal.y },
          receivingCell: access.portCell,
          receivingCorner: access.receivingCorner,
        },
        mats,
        thresholdMat,
      );
    } else if (!access.isDiagonal) {
      renderCardinalThresholdStub(
        root,
        {
          anchor: { x: access.anchor.x, z: access.anchor.y },
          normal: { x: access.normal.x, z: access.normal.y },
          receivingCell: access.portCell,
        },
        mats,
        thresholdMat,
      );
    }
  };

  for (const road of routes) {
    if (road.isFallback) {
      for (let i = 0; i < road.points.length - 1; i++) {
        const p0 = road.points[i]!;
        const p1 = road.points[i + 1]!;
        renderPolylineSegment(root, p0, p1, road.laneOffset, mats);
      }
    } else if (road.points.length >= 2 && road.gridCells.length > 0) {
      if (road.startAccess) {
        renderEndpointAccess(road.startAccess);
      } else {
        renderEntranceStub(root, road.points[0]!, road.gridCells[0]!, mats);
      }
      if (road.endAccess) {
        renderEndpointAccess(road.endAccess);
      } else {
        renderEntranceStub(root, road.points[road.points.length - 1]!, road.gridCells[road.gridCells.length - 1]!, mats);
      }
    }

    if (options.directed) {
      renderArrowheads(root, road, tileConns, mats);
    }
    const placement = signByEdgeId.get(road.edgeId);
    if (placement) {
      renderSignpost(root, placement);
    }
  }

  return root;
}

export function createRoadGroup(
  road: RoutedRoad,
  options?: Partial<RoadRenderOptions>,
): THREE.Group {
  return createRoadNetworkGroup([road], {
    directed: options?.directed ?? false,
    weighted: options?.weighted ?? false,
    vertices: options?.vertices,
  });
}
