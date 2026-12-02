import type { Edge, GraphData, Point2D, Vertex } from '../graph/index.ts';
import {
  computeAccessTransition,
  createRotatedFootprintOBB,
  getAreaIntersectingCells,
  getBuildingAccessSides,
  type BuildingAccessSideInfo,
  type LocalAccessSide,
  type WorldCompassDirection,
} from './rotatedFootprint.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  DEFAULT_BUILDABLE_AREA,
  DEFAULT_BUILDING_CLEARANCE,
  findNextAvailablePlacementSlot,
  type BuildableAreaDimensions,
} from './simpleRouter.ts';

/** 0 = N (0, -1), 1 = E (+1, 0), 2 = S (0, +1), 3 = W (-1, 0). */
export type CardinalDir = 0 | 1 | 2 | 3;

export const ROAD_GRID_CELL_SIZE = 1.0;
export const OBSTACLE_INFLATION_MARGIN = 0.25;
export const MAX_ASTAR_EXPANSIONS = 4096;

export const DIR_BIT_N = 1;
export const DIR_BIT_E = 2;
export const DIR_BIT_S = 4;
export const DIR_BIT_W = 8;

export type RoadTileKind =
  | 'isolated'
  | 'dead_end'
  | 'straight'
  | 'corner'
  | 't_junction'
  | 'four_way';

export interface GridCell {
  readonly gx: number;
  readonly gz: number;
}

export interface GridBounds {
  readonly minGx: number;
  readonly maxGx: number;
  readonly minGz: number;
  readonly maxGz: number;
}

export interface RoadCrossing {
  readonly cell: GridCell;
  readonly otherEdgeId: string;
  readonly axis: 'ew' | 'ns';
  readonly isUpper?: boolean;
  readonly upperEdgeIds?: readonly string[];
  readonly lowerEdgeIds?: readonly string[];
}

export interface CellCrossingInfo {
  readonly cell: GridCell;
  readonly cellKey: string;
  readonly upperAxis: 'ew' | 'ns';
  readonly upperEdgeIds: readonly string[];
  readonly lowerEdgeIds: readonly string[];
}

export interface RouteEndpointAccess {
  readonly vertexId: string;
  readonly localSide: LocalAccessSide;
  readonly worldDirection: WorldCompassDirection;
  readonly isDiagonal: boolean;
  readonly slotOffset: -1 | 0 | 1;
  readonly anchor: Point2D;
  readonly normal: Point2D;
  readonly portCell: GridCell;
  readonly apronCell: GridCell | null;
  readonly receivingCorner: { readonly sx: -1 | 1; readonly sz: -1 | 1 } | null;
  readonly buildingCenter: Point2D;
}

export type ForecourtTier = '1x1' | '2x1' | '3x1' | '3x2' | 'diagonal_apron';

export interface BuildingForecourt {
  readonly vertexId: string;
  readonly localSide: LocalAccessSide;
  readonly isDiagonal: boolean;
  readonly tier: ForecourtTier;
  readonly cells: readonly GridCell[];
  readonly normal: Point2D;
  readonly anchor: Point2D;
  readonly buildingCenter: Point2D;
  readonly receivingCorner: { readonly sx: -1 | 1; readonly sz: -1 | 1 } | null;
}

export interface RoutedRoad {
  readonly edgeId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly weight: number;
  readonly directed: boolean;
  readonly points: readonly Point2D[];
  readonly gridCells: readonly GridCell[];
  readonly crossings: readonly RoadCrossing[];
  readonly laneOffset: number;
  readonly isFallback: boolean;
  readonly startAccess?: RouteEndpointAccess;
  readonly endAccess?: RouteEndpointAccess;
}

export interface RoutedRoadNetwork {
  readonly routes: readonly RoutedRoad[];
  readonly forecourts: readonly BuildingForecourt[];
  readonly crossingsByCell: ReadonlyMap<string, CellCrossingInfo>;
}

export interface RouteOptions {
  readonly halfFootprint?: number;
  readonly area?: BuildableAreaDimensions;
  readonly cellSize?: number;
}

/**
 * Calibrated relationship-aware routing costs (ADR-005).
 * - Min possible step cost is `baseStepCost - incidentNearDiscount` (8), keeping `manhattan * 8` admissible.
 * - Incident edges may share near their common endpoint (`<= incidentNearRadius`), then incur a progressive surcharge.
 * - Vertex-disjoint edges never receive a sharing discount and incur `unrelatedParallelPenalty` (+28) or
 *   `perpendicularCrossingPenalty` (+45) so unrelated routes prefer separate corridors and detour before crossing.
 */
export const ROUTING_COSTS = {
  baseStepCost: 10,
  minAdmissibleStepCost: 8,
  turn90Penalty: 4,
  incidentNearDiscount: 2,
  incidentNearRadius: 3,
  incidentFarSurchargePerTile: 2,
  incidentFarMaxSurcharge: 12,
  unrelatedParallelPenalty: 28,
  unrelatedMergePenalty: 34,
  perpendicularCrossingPenalty: 45,
} as const;

const LANE_OFFSET = 0.28;

const DIR_OFFSETS: readonly { readonly dx: number; readonly dz: number }[] = [
  { dx: 0, dz: -1 },
  { dx: 1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: -1, dz: 0 },
];

const OPPOSITE_DIR: readonly number[] = [2, 3, 0, 1];

interface OccupancyEntry {
  readonly edgeId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly axis: 'ew' | 'ns';
  readonly isTurn: boolean;
  readonly srcPort: GridCell;
  readonly tgtPort: GridCell;
}

function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function dirToAxis(dir: CardinalDir): 'ew' | 'ns' {
  return dir === 1 || dir === 3 ? 'ew' : 'ns';
}

function normalToCardinalDir(normal: Point2D): CardinalDir {
  if (Math.abs(normal.x) >= Math.abs(normal.y)) {
    return normal.x >= 0 ? 1 : 3;
  }
  return normal.y >= 0 ? 2 : 0;
}

function edgesShareVertex(aSrc: string, aTgt: string, bSrc: string, bTgt: string): boolean {
  return aSrc === bSrc || aSrc === bTgt || aTgt === bSrc || aTgt === bTgt;
}

function manhattan(a: GridCell, b: GridCell): number {
  return Math.abs(a.gx - b.gx) + Math.abs(a.gz - b.gz);
}

export function worldToGrid(point: Point2D, cellSize = ROAD_GRID_CELL_SIZE): GridCell {
  return {
    gx: Math.round(point.x / cellSize),
    gz: Math.round(point.y / cellSize),
  };
}

export function gridToWorld(cell: GridCell, cellSize = ROAD_GRID_CELL_SIZE): Point2D {
  return { x: cell.gx * cellSize, y: cell.gz * cellSize };
}

/** Canonical outward front-door normal (+Z / South) shared by all unrotated voxel buildings. */
export const FRONT_PORT_DIR: CardinalDir = 2;
export const FRONT_PORT_NORMAL = { dx: 0, dz: 1 } as const;

export interface BuildingFrontPort {
  readonly anchor: Point2D;
  readonly portCell: GridCell;
  readonly apronCell: GridCell;
  readonly frontNormal: { readonly dx: 0; readonly dz: 1 };
  readonly dir: CardinalDir;
}

/** Flush front-door perimeter anchor on an unrotated building's +Z face. */
export function getBuildingFrontEntranceAnchor(
  position: Point2D,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
): Point2D {
  return { x: position.x, y: position.y + halfFootprint };
}

/**
 * Compute an unrotated building's +Z front entrance port tile and 1-tile approach apron cell.
 */
export function getBuildingFrontPort(
  position: Point2D,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
  cellSize = ROAD_GRID_CELL_SIZE,
): BuildingFrontPort {
  const anchor = getBuildingFrontEntranceAnchor(position, halfFootprint);
  const portCell: GridCell = {
    gx: Math.round(anchor.x / cellSize),
    gz: Math.ceil((anchor.y + OBSTACLE_INFLATION_MARGIN) / cellSize),
  };
  const apronCell: GridCell = {
    gx: portCell.gx + FRONT_PORT_NORMAL.dx,
    gz: portCell.gz + FRONT_PORT_NORMAL.dz,
  };
  return {
    anchor,
    portCell,
    apronCell,
    frontNormal: FRONT_PORT_NORMAL,
    dir: FRONT_PORT_DIR,
  };
}

export function getBuildingEntryPort(
  from: Point2D,
  _to?: Point2D,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
  cellSize = ROAD_GRID_CELL_SIZE,
): { readonly anchor: Point2D; readonly port: GridCell; readonly apron: GridCell; readonly dir: CardinalDir } {
  const front = getBuildingFrontPort(from, halfFootprint, cellSize);
  return {
    anchor: front.anchor,
    port: front.portCell,
    apron: front.apronCell,
    dir: front.dir,
  };
}

export function classifyRoadTile(bitmask: number): RoadTileKind {
  switch (bitmask) {
    case 0:
      return 'isolated';
    case 1:
    case 2:
    case 4:
    case 8:
      return 'dead_end';
    case 5:
    case 10:
      return 'straight';
    case 3:
    case 6:
    case 9:
    case 12:
      return 'corner';
    case 7:
    case 11:
    case 13:
    case 14:
      return 't_junction';
    case 15:
      return 'four_way';
    default:
      return 'isolated';
  }
}

export function formatEdgeWeight(weight: number): string {
  return String(Math.trunc(weight));
}

function isInBounds(cell: GridCell, bounds: GridBounds): boolean {
  return (
    cell.gx >= bounds.minGx &&
    cell.gx <= bounds.maxGx &&
    cell.gz >= bounds.minGz &&
    cell.gz <= bounds.maxGz
  );
}

function computeGridBounds(
  vertices: readonly Vertex[],
  area: BuildableAreaDimensions,
  cellSize: number,
): GridBounds {
  let minGx = -Math.floor(area.width / 2);
  let maxGx = Math.floor(area.width / 2);
  let minGz = -Math.floor(area.depth / 2);
  let maxGz = Math.floor(area.depth / 2);

  if (vertices.length > 0) {
    let minVertexGx = Infinity;
    let maxVertexGx = -Infinity;
    let minVertexGz = Infinity;
    let maxVertexGz = -Infinity;
    for (const v of vertices) {
      const g = worldToGrid(v.position, cellSize);
      minVertexGx = Math.min(minVertexGx, g.gx);
      maxVertexGx = Math.max(maxVertexGx, g.gx);
      minVertexGz = Math.min(minVertexGz, g.gz);
      maxVertexGz = Math.max(maxVertexGz, g.gz);
    }
    const needsExpand =
      minVertexGx - 3 < minGx ||
      maxVertexGx + 3 > maxGx ||
      minVertexGz - 3 < minGz ||
      maxVertexGz + 3 > maxGz;
    if (needsExpand) {
      minGx = Math.min(minGx, minVertexGx - 4);
      maxGx = Math.max(maxGx, maxVertexGx + 4);
      minGz = Math.min(minGz, minVertexGz - 4);
      maxGz = Math.max(maxGz, maxVertexGz + 4);
    }
  }

  const maxSpan = 100;
  if (maxGx - minGx > maxSpan) {
    const mid = (minGx + maxGx) / 2;
    minGx = Math.floor(mid - maxSpan / 2);
    maxGx = Math.floor(mid + maxSpan / 2);
  }
  if (maxGz - minGz > maxSpan) {
    const mid = (minGz + maxGz) / 2;
    minGz = Math.floor(mid - maxSpan / 2);
    maxGz = Math.floor(mid + maxSpan / 2);
  }

  return { minGx, maxGx, minGz, maxGz };
}

function buildBlockedSet(
  vertices: readonly Vertex[],
  halfFootprint: number,
  bounds: GridBounds,
  cellSize: number,
): Set<string> {
  const blocked = new Set<string>();
  for (const v of vertices) {
    const obb = createRotatedFootprintOBB(v.position, v.orientation, halfFootprint, halfFootprint);
    for (const cell of getAreaIntersectingCells(obb, cellSize)) {
      if (isInBounds(cell, bounds)) {
        blocked.add(cellKey(cell.gx, cell.gz));
      }
    }
  }
  return blocked;
}

interface HeapNode {
  fCost: number;
  gCost: number;
  hCost: number;
  x: number;
  z: number;
  dir: CardinalDir | -1;
}

class MinHeap {
  private readonly data: HeapNode[] = [];

  get length(): number {
    return this.data.length;
  }

  push(node: HeapNode): void {
    this.data.push(node);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): HeapNode | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last) {
      this.data[0] = last;
      this.bubbleDown(0);
    }
    return top;
  }

  private compare(a: HeapNode, b: HeapNode): number {
    return (
      a.fCost - b.fCost ||
      a.hCost - b.hCost ||
      a.x - b.x ||
      a.z - b.z ||
      a.dir - b.dir
    );
  }

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const pNode = this.data[parent];
      const cNode = this.data[i];
      if (!pNode || !cNode || this.compare(cNode, pNode) >= 0) break;
      this.data[i] = pNode;
      this.data[parent] = cNode;
      i = parent;
    }
  }

  private bubbleDown(i: number): void {
    const n = this.data.length;
    while (true) {
      const left = 2 * i + 1;
      const right = left + 1;
      let smallest = i;
      if (left < n) {
        const lNode = this.data[left];
        const sNode = this.data[smallest];
        if (lNode && sNode && this.compare(lNode, sNode) < 0) smallest = left;
      }
      if (right < n) {
        const rNode = this.data[right];
        const sNode = this.data[smallest];
        if (rNode && sNode && this.compare(rNode, sNode) < 0) smallest = right;
      }
      if (smallest === i) break;
      const tmp = this.data[i];
      const swap = this.data[smallest];
      if (!tmp || !swap) break;
      this.data[i] = swap;
      this.data[smallest] = tmp;
      i = smallest;
    }
  }
}

function manhattanHeuristic(gx: number, gz: number, goalGx: number, goalGz: number): number {
  return (Math.abs(gx - goalGx) + Math.abs(gz - goalGz)) * ROUTING_COSTS.minAdmissibleStepCost;
}

function hasDisjointOccupant(
  cell: GridCell,
  edgeSourceId: string,
  edgeTargetId: string,
  occupancy: Map<string, OccupancyEntry[]>,
): boolean {
  const occupants = occupancy.get(cellKey(cell.gx, cell.gz));
  if (!occupants || occupants.length === 0) return false;
  for (const occ of occupants) {
    if (!edgesShareVertex(edgeSourceId, edgeTargetId, occ.sourceId, occ.targetId)) {
      return true;
    }
  }
  return false;
}

function hasDisjointPerpOccupant(
  gx: number,
  gz: number,
  dir: CardinalDir,
  edgeSourceId: string,
  edgeTargetId: string,
  occupancy: Map<string, OccupancyEntry[]>,
): boolean {
  const occupants = occupancy.get(cellKey(gx, gz));
  if (!occupants || occupants.length === 0) return false;
  const myAxis = dirToAxis(dir);
  for (const occ of occupants) {
    if (!edgesShareVertex(edgeSourceId, edgeTargetId, occ.sourceId, occ.targetId) && occ.axis !== myAxis) {
      return true;
    }
  }
  return false;
}

function stepCost(
  gx: number,
  gz: number,
  moveDir: CardinalDir,
  edgeSourceId: string,
  edgeTargetId: string,
  startPort: GridCell,
  endPort: GridCell,
  occupancy: Map<string, OccupancyEntry[]>,
): number {
  const occupants = occupancy.get(cellKey(gx, gz));
  if (!occupants || occupants.length === 0) {
    return ROUTING_COSTS.baseStepCost;
  }

  const cell: GridCell = { gx, gz };
  const myAxis = dirToAxis(moveDir);
  let hasIncident = false;
  let bestIncidentCost = Infinity;
  let worstUnrelatedPenalty = 0;

  for (const occ of occupants) {
    const shares = edgesShareVertex(edgeSourceId, edgeTargetId, occ.sourceId, occ.targetId);
    if (shares) {
      hasIncident = true;
      let sharedDist = Infinity;
      if (edgeSourceId === occ.sourceId || edgeSourceId === occ.targetId) {
        sharedDist = Math.min(sharedDist, manhattan(cell, startPort));
      }
      if (edgeTargetId === occ.sourceId || edgeTargetId === occ.targetId) {
        sharedDist = Math.min(sharedDist, manhattan(cell, endPort));
      }
      if (occ.axis === myAxis) {
        if (sharedDist <= ROUTING_COSTS.incidentNearRadius) {
          bestIncidentCost = Math.min(
            bestIncidentCost,
            ROUTING_COSTS.baseStepCost - ROUTING_COSTS.incidentNearDiscount,
          );
        } else {
          const surcharge = Math.min(
            ROUTING_COSTS.incidentFarMaxSurcharge,
            (sharedDist - ROUTING_COSTS.incidentNearRadius) * ROUTING_COSTS.incidentFarSurchargePerTile,
          );
          bestIncidentCost = Math.min(bestIncidentCost, ROUTING_COSTS.baseStepCost + surcharge);
        }
      } else {
        bestIncidentCost = Math.min(bestIncidentCost, ROUTING_COSTS.baseStepCost + 4);
      }
    } else {
      // Vertex-disjoint (unrelated) edges never receive a sharing discount.
      if (occ.axis === myAxis) {
        worstUnrelatedPenalty = Math.max(worstUnrelatedPenalty, ROUTING_COSTS.unrelatedParallelPenalty);
      } else if (occ.isTurn) {
        worstUnrelatedPenalty = Math.max(
          worstUnrelatedPenalty,
          ROUTING_COSTS.unrelatedMergePenalty + ROUTING_COSTS.perpendicularCrossingPenalty,
        );
      } else {
        worstUnrelatedPenalty = Math.max(worstUnrelatedPenalty, ROUTING_COSTS.perpendicularCrossingPenalty);
      }
    }
  }

  if (worstUnrelatedPenalty > 0) {
    return ROUTING_COSTS.baseStepCost + worstUnrelatedPenalty;
  }
  return hasIncident ? bestIncidentCost : ROUTING_COSTS.baseStepCost;
}

interface CameFromEntry {
  readonly gx: number;
  readonly gz: number;
  readonly dir: CardinalDir | -1;
}

function astarPath(
  startCell: GridCell,
  endCell: GridCell,
  blocked: Set<string>,
  occupancy: Map<string, OccupancyEntry[]>,
  edgeSourceId: string,
  edgeTargetId: string,
  startPort: GridCell,
  endPort: GridCell,
  bounds: GridBounds,
  initialDir: CardinalDir | -1 = -1,
  allowEndpointOverrides = false,
): GridCell[] | null {
  const startKey = cellKey(startCell.gx, startCell.gz);
  const endKey = cellKey(endCell.gx, endCell.gz);
  if (!allowEndpointOverrides && (blocked.has(startKey) || blocked.has(endKey))) {
    return null;
  }
  const walkableOverrides = allowEndpointOverrides ? new Set([startKey, endKey]) : new Set<string>();

  const open = new MinHeap();
  const cameFrom = new Map<string, CameFromEntry>();
  const bestG = new Map<string, number>();

  const startH = manhattanHeuristic(startCell.gx, startCell.gz, endCell.gx, endCell.gz);
  open.push({
    fCost: startH,
    gCost: 0,
    hCost: startH,
    x: startCell.gx,
    z: startCell.gz,
    dir: initialDir,
  });
  bestG.set(`${startCell.gx},${startCell.gz},${initialDir}`, 0);

  let expansions = 0;

  while (open.length > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
    const current = open.pop();
    if (!current) break;
    expansions++;

    if (current.x === endCell.gx && current.z === endCell.gz) {
      const path: GridCell[] = [];
      let cx = current.x;
      let cz = current.z;
      let cdir: CardinalDir | -1 = current.dir;
      path.push({ gx: cx, gz: cz });
      while (true) {
        const key = `${cx},${cz},${cdir}`;
        const parent = cameFrom.get(key);
        if (!parent) break;
        cx = parent.gx;
        cz = parent.gz;
        cdir = parent.dir;
        path.push({ gx: cx, gz: cz });
      }
      path.reverse();
      return path;
    }

    const stateKey = `${current.x},${current.z},${current.dir}`;
    const recordedG = bestG.get(stateKey);
    if (recordedG !== undefined && recordedG < current.gCost) continue;

    // Never turn onto or off an overpass cell occupied by a perpendicular vertex-disjoint edge.
    const mustGoStraight =
      current.dir !== -1 &&
      hasDisjointPerpOccupant(current.x, current.z, current.dir, edgeSourceId, edgeTargetId, occupancy);

    for (let d = 0; d < 4; d++) {
      const nextDir = d as CardinalDir;
      if (current.dir !== -1 && OPPOSITE_DIR[current.dir] === nextDir) continue;
      if (mustGoStraight && nextDir !== current.dir) continue;

      const off = DIR_OFFSETS[nextDir];
      if (!off) continue;
      const ngx = current.x + off.dx;
      const ngz = current.z + off.dz;
      if (ngx < bounds.minGx || ngx > bounds.maxGx || ngz < bounds.minGz || ngz > bounds.maxGz) {
        continue;
      }

      const nk = cellKey(ngx, ngz);
      if (blocked.has(nk) && !walkableOverrides.has(nk)) continue;

      // Avoid turning directly onto a cell where a disjoint edge already runs perpendicularly.
      if (
        current.dir !== -1 &&
        nextDir !== current.dir &&
        hasDisjointPerpOccupant(ngx, ngz, nextDir, edgeSourceId, edgeTargetId, occupancy)
      ) {
        continue;
      }

      let moveCost = stepCost(
        ngx,
        ngz,
        nextDir,
        edgeSourceId,
        edgeTargetId,
        startPort,
        endPort,
        occupancy,
      );
      if (current.dir !== -1 && nextDir !== current.dir) {
        moveCost += ROUTING_COSTS.turn90Penalty;
      }
      const gCost = current.gCost + moveCost;
      const hCost = manhattanHeuristic(ngx, ngz, endCell.gx, endCell.gz);
      const fCost = gCost + hCost;
      const nextStateKey = `${ngx},${ngz},${nextDir}`;
      const prevBest = bestG.get(nextStateKey);
      if (prevBest !== undefined && prevBest <= gCost) continue;

      bestG.set(nextStateKey, gCost);
      cameFrom.set(nextStateKey, { gx: current.x, gz: current.z, dir: current.dir });
      open.push({ fCost, gCost, hCost, x: ngx, z: ngz, dir: nextDir });
    }
  }

  return null;
}

function simplifyGridPath(cells: readonly GridCell[]): GridCell[] {
  if (cells.length <= 2) return [...cells];
  const out: GridCell[] = [cells[0]!];
  for (let i = 1; i < cells.length - 1; i++) {
    const prev = cells[i - 1]!;
    const curr = cells[i]!;
    const next = cells[i + 1]!;
    const sameX = prev.gx === curr.gx && curr.gx === next.gx;
    const sameZ = prev.gz === curr.gz && curr.gz === next.gz;
    if (!sameX && !sameZ) out.push(curr);
  }
  out.push(cells[cells.length - 1]!);
  return out;
}

function buildPolyline(
  startAnchor: Point2D,
  endAnchor: Point2D,
  gridCells: readonly GridCell[],
  cellSize: number,
): Point2D[] {
  const simplified = simplifyGridPath(gridCells);
  const points: Point2D[] = [startAnchor];
  for (let i = 0; i < simplified.length; i++) {
    const cell = simplified[i]!;
    points.push(gridToWorld(cell, cellSize));
  }
  if (points[points.length - 1]!.x !== endAnchor.x || points[points.length - 1]!.y !== endAnchor.y) {
    points.push(endAnchor);
  } else {
    points[points.length - 1] = endAnchor;
  }
  return points;
}

function axisAtCell(gridCells: readonly GridCell[], index: number): 'ew' | 'ns' {
  const cell = gridCells[index]!;
  if (index > 0) {
    const prev = gridCells[index - 1]!;
    if (prev.gx !== cell.gx) return 'ew';
    if (prev.gz !== cell.gz) return 'ns';
  }
  if (index < gridCells.length - 1) {
    const next = gridCells[index + 1]!;
    if (next.gx !== cell.gx) return 'ew';
    if (next.gz !== cell.gz) return 'ns';
  }
  return 'ew';
}

function isTurnCell(gridCells: readonly GridCell[], index: number): boolean {
  if (index <= 0 || index >= gridCells.length - 1) return false;
  const prev = gridCells[index - 1]!;
  const curr = gridCells[index]!;
  const next = gridCells[index + 1]!;
  const dx1 = curr.gx - prev.gx;
  const dz1 = curr.gz - prev.gz;
  const dx2 = next.gx - curr.gx;
  const dz2 = next.gz - curr.gz;
  return dx1 !== dx2 || dz1 !== dz2;
}

function registerOccupancy(
  gridCells: readonly GridCell[],
  edgeId: string,
  sourceId: string,
  targetId: string,
  startPort: GridCell,
  endPort: GridCell,
  occupancy: Map<string, OccupancyEntry[]>,
): void {
  for (let i = 0; i < gridCells.length; i++) {
    const cell = gridCells[i]!;
    const axis = axisAtCell(gridCells, i);
    const turn = isTurnCell(gridCells, i);
    const key = cellKey(cell.gx, cell.gz);
    const list = occupancy.get(key) ?? [];
    if (!list.some((e) => e.edgeId === edgeId)) {
      occupancy.set(key, [
        ...list,
        { edgeId, sourceId, targetId, axis, isTurn: turn, srcPort: startPort, tgtPort: endPort },
      ]);
    }
  }
}

function deltaToDirBit(dgx: number, dgz: number): number {
  if (dgx === 0 && dgz === -1) return DIR_BIT_N;
  if (dgx === 1 && dgz === 0) return DIR_BIT_E;
  if (dgx === 0 && dgz === 1) return DIR_BIT_S;
  if (dgx === -1 && dgz === 0) return DIR_BIT_W;
  return 0;
}

/**
 * Aggregate complete per-cell crossing ownership (`upperEdgeIds`, `lowerEdgeIds`) across all routes.
 * Enforces elevation compatibility across adjacent route-linked crossings (preventing vertical cliffs)
 * and prefers upper axes whose approach tiles are clean straight roads rather than forecourts/junctions.
 */
export function buildCellCrossingMap(
  routes: readonly RoutedRoad[],
  forecourts: readonly BuildingForecourt[] = [],
): Map<string, CellCrossingInfo> {
  interface CellParticipant {
    readonly edgeId: string;
    readonly sourceId: string;
    readonly targetId: string;
    readonly axis: 'ew' | 'ns';
    readonly orderIdx: number;
  }

  const byCell = new Map<string, { cell: GridCell; participants: CellParticipant[] }>();
  const tileConns = new Map<string, number>();
  const forecourtCells = new Set<string>();

  const addConnBit = (gx: number, gz: number, bit: number) => {
    if (!bit) return;
    const k = cellKey(gx, gz);
    tileConns.set(k, (tileConns.get(k) ?? 0) | bit);
  };

  for (let rIdx = 0; rIdx < routes.length; rIdx++) {
    const road = routes[rIdx]!;
    if (road.isFallback) continue;
    if (road.startAccess) {
      const p = road.startAccess.portCell;
      forecourtCells.add(cellKey(p.gx, p.gz));
      if (!road.startAccess.isDiagonal) {
        addConnBit(
          p.gx,
          p.gz,
          deltaToDirBit(-Math.round(road.startAccess.normal.x), -Math.round(road.startAccess.normal.y)),
        );
      }
    }
    if (road.endAccess) {
      const p = road.endAccess.portCell;
      forecourtCells.add(cellKey(p.gx, p.gz));
      if (!road.endAccess.isDiagonal) {
        addConnBit(
          p.gx,
          p.gz,
          deltaToDirBit(-Math.round(road.endAccess.normal.x), -Math.round(road.endAccess.normal.y)),
        );
      }
    }
    for (let i = 0; i < road.gridCells.length; i++) {
      const cell = road.gridCells[i]!;
      const k = cellKey(cell.gx, cell.gz);
      if (!tileConns.has(k)) tileConns.set(k, 0);
      if (i > 0) {
        const prev = road.gridCells[i - 1]!;
        const dgx = cell.gx - prev.gx;
        const dgz = cell.gz - prev.gz;
        addConnBit(prev.gx, prev.gz, deltaToDirBit(dgx, dgz));
        addConnBit(cell.gx, cell.gz, deltaToDirBit(-dgx, -dgz));
      }

      const axis = axisAtCell(road.gridCells, i);
      let entry = byCell.get(k);
      if (!entry) {
        entry = { cell: { gx: cell.gx, gz: cell.gz }, participants: [] };
        byCell.set(k, entry);
      }
      if (!entry.participants.some((p) => p.edgeId === road.edgeId)) {
        entry.participants.push({
          edgeId: road.edgeId,
          sourceId: road.sourceId,
          targetId: road.targetId,
          axis,
          orderIdx: rIdx,
        });
      }
    }
  }

  for (const fc of forecourts) {
    for (const c of fc.cells) {
      forecourtCells.add(cellKey(c.gx, c.gz));
    }
    if (fc.isDiagonal) continue;
    const intoBuilding = deltaToDirBit(-Math.round(fc.normal.x), -Math.round(fc.normal.y));
    for (const c of fc.cells) {
      addConnBit(c.gx, c.gz, intoBuilding);
    }
    for (let i = 0; i < fc.cells.length; i++) {
      for (let j = i + 1; j < fc.cells.length; j++) {
        const a = fc.cells[i]!;
        const b = fc.cells[j]!;
        const dgx = b.gx - a.gx;
        const dgz = b.gz - a.gz;
        if (Math.abs(dgx) + Math.abs(dgz) === 1) {
          addConnBit(a.gx, a.gz, deltaToDirBit(dgx, dgz));
          addConnBit(b.gx, b.gz, deltaToDirBit(-dgx, -dgz));
        }
      }
    }
  }

  interface CrossingCandidate {
    readonly key: string;
    readonly cell: GridCell;
    readonly participants: readonly CellParticipant[];
    readonly defaultUpperAxis: 'ew' | 'ns';
    readonly bestCrossOrder: number;
  }

  const candidates = new Map<string, CrossingCandidate>();
  for (const [k, entry] of byCell) {
    let bestCrossOrder = -1;
    let defaultUpperAxis: 'ew' | 'ns' = 'ew';
    for (let i = 0; i < entry.participants.length; i++) {
      for (let j = i + 1; j < entry.participants.length; j++) {
        const p1 = entry.participants[i]!;
        const p2 = entry.participants[j]!;
        if (p1.axis === p2.axis) continue;
        if (edgesShareVertex(p1.sourceId, p1.targetId, p2.sourceId, p2.targetId)) continue;
        const maxOrder = Math.max(p1.orderIdx, p2.orderIdx);
        if (maxOrder > bestCrossOrder) {
          bestCrossOrder = maxOrder;
          defaultUpperAxis = p1.orderIdx >= p2.orderIdx ? p1.axis : p2.axis;
        }
      }
    }
    if (bestCrossOrder === -1) continue;
    candidates.set(k, {
      key: k,
      cell: entry.cell,
      participants: entry.participants,
      defaultUpperAxis,
      bestCrossOrder,
    });
  }

  // Link adjacent crossing cells traversed consecutively by any route so they share one upperAxis,
  // preventing abrupt lower<->upper elevation cliffs between adjacent crossings.
  const adj = new Map<string, Set<string>>();
  for (const k of candidates.keys()) adj.set(k, new Set());
  for (const road of routes) {
    if (road.isFallback) continue;
    for (let i = 0; i < road.gridCells.length - 1; i++) {
      const a = road.gridCells[i]!;
      const b = road.gridCells[i + 1]!;
      const ka = cellKey(a.gx, a.gz);
      const kb = cellKey(b.gx, b.gz);
      if (candidates.has(ka) && candidates.has(kb)) {
        adj.get(ka)!.add(kb);
        adj.get(kb)!.add(ka);
      }
    }
  }

  const expectedStraightMask = (axis: 'ew' | 'ns'): number =>
    axis === 'ew' ? DIR_BIT_E | DIR_BIT_W : DIR_BIT_N | DIR_BIT_S;

  const scoreComponentAxis = (compKeys: readonly string[], compSet: ReadonlySet<string>, axis: 'ew' | 'ns'): number => {
    const offs =
      axis === 'ew'
        ? [
            { dx: -1, dz: 0, bit: DIR_BIT_W },
            { dx: 1, dz: 0, bit: DIR_BIT_E },
          ]
        : [
            { dx: 0, dz: -1, bit: DIR_BIT_N },
            { dx: 0, dz: 1, bit: DIR_BIT_S },
          ];
    const straightMask = expectedStraightMask(axis);
    let penalty = 0;
    for (const ck of compKeys) {
      const cand = candidates.get(ck)!;
      const cMask = tileConns.get(ck) ?? 0;
      for (const off of offs) {
        if ((cMask & off.bit) === 0) continue;
        const ax = cand.cell.gx + off.dx;
        const az = cand.cell.gz + off.dz;
        const ak = cellKey(ax, az);
        if (compSet.has(ak)) continue;
        if (forecourtCells.has(ak)) {
          penalty += 100;
        } else {
          const aMask = tileConns.get(ak);
          if (aMask === undefined || aMask !== straightMask) {
            penalty += 10;
          }
        }
      }
    }
    return penalty;
  };

  const visited = new Set<string>();
  const map = new Map<string, CellCrossingInfo>();

  for (const startKey of [...candidates.keys()].sort()) {
    if (visited.has(startKey)) continue;
    const compKeys: string[] = [];
    const queue: string[] = [startKey];
    visited.add(startKey);
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head]!;
      compKeys.push(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    const compSet = new Set(compKeys);
    const ewScore = scoreComponentAxis(compKeys, compSet, 'ew');
    const nsScore = scoreComponentAxis(compKeys, compSet, 'ns');

    let chosenAxis: 'ew' | 'ns';
    if (ewScore !== nsScore) {
      chosenAxis = ewScore < nsScore ? 'ew' : 'ns';
    } else {
      // Deterministic tie-breaker: highest canonical route order in the component.
      let bestOrder = -1;
      chosenAxis = 'ew';
      for (const ck of compKeys) {
        const cand = candidates.get(ck)!;
        if (cand.bestCrossOrder > bestOrder) {
          bestOrder = cand.bestCrossOrder;
          chosenAxis = cand.defaultUpperAxis;
        }
      }
    }

    for (const ck of compKeys) {
      const cand = candidates.get(ck)!;
      const upperEdgeIds = cand.participants
        .filter((p) => p.axis === chosenAxis)
        .map((p) => p.edgeId)
        .sort();
      const lowerEdgeIds = cand.participants
        .filter((p) => p.axis !== chosenAxis)
        .map((p) => p.edgeId)
        .sort();

      map.set(ck, {
        cell: cand.cell,
        cellKey: ck,
        upperAxis: chosenAxis,
        upperEdgeIds,
        lowerEdgeIds,
      });
    }
  }

  return map;
}

function populateRouteCrossings(
  routes: RoutedRoad[],
  crossingsByCell: ReadonlyMap<string, CellCrossingInfo>,
): RoutedRoad[] {
  if (crossingsByCell.size === 0) return routes;

  const routeById = new Map(routes.map((r) => [r.edgeId, r]));
  return routes.map((road) => {
    if (road.isFallback) return road;
    const crossings: RoadCrossing[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < road.gridCells.length; i++) {
      const cell = road.gridCells[i]!;
      const k = cellKey(cell.gx, cell.gz);
      const info = crossingsByCell.get(k);
      if (!info) continue;
      const myAxis = axisAtCell(road.gridCells, i);
      const otherIds = myAxis === info.upperAxis ? info.lowerEdgeIds : info.upperEdgeIds;
      for (const otherId of otherIds) {
        const other = routeById.get(otherId);
        if (!other) continue;
        if (edgesShareVertex(road.sourceId, road.targetId, other.sourceId, other.targetId)) {
          continue;
        }
        const ck = `${k},${otherId}`;
        if (seen.has(ck)) continue;
        seen.add(ck);
        crossings.push({
          cell: info.cell,
          otherEdgeId: otherId,
          axis: myAxis,
          isUpper: myAxis === info.upperAxis,
          upperEdgeIds: info.upperEdgeIds,
          lowerEdgeIds: info.lowerEdgeIds,
        });
      }
    }
    return crossings.length > 0 ? { ...road, crossings } : road;
  });
}

interface CandidateSlot {
  readonly slotOffset: -1 | 0 | 1;
  readonly portCell: GridCell;
  readonly apronCell: GridCell | null;
  readonly receivingCorner: { readonly sx: -1 | 1; readonly sz: -1 | 1 } | null;
  readonly available: boolean;
  readonly apronOpen: boolean;
}

interface SideInfoWithSlots {
  readonly side: BuildingAccessSideInfo;
  readonly slots: readonly CandidateSlot[];
  readonly availableSlots: readonly CandidateSlot[];
}

interface ConnectionBundle {
  readonly key: string;
  readonly loId: string;
  readonly hiId: string;
  readonly edges: readonly Edge[];
}

function buildSideInfoWithSlots(
  vertex: Vertex,
  halfFootprint: number,
  cellSize: number,
  bounds: GridBounds,
  blockedFootprints: Set<string>,
): SideInfoWithSlots[] {
  const sides = getBuildingAccessSides(vertex.position, vertex.orientation, halfFootprint);
  return sides.map((side) => {
    const transition = computeAccessTransition(
      vertex.position,
      vertex.orientation,
      side.localSide,
      halfFootprint,
      cellSize,
    );

    if (side.isDiagonal) {
      const portCell = transition.receivingCell;
      const available =
        isInBounds(portCell, bounds) && !blockedFootprints.has(cellKey(portCell.gx, portCell.gz));
      const slot: CandidateSlot = {
        slotOffset: 0,
        portCell,
        apronCell: null,
        receivingCorner: transition.receivingCorner,
        available,
        apronOpen: false,
      };
      return {
        side,
        slots: [slot],
        availableSlots: available ? [slot] : [],
      };
    }

    const normalGx = Math.round(side.normal.x);
    const normalGz = Math.round(side.normal.y);
    const tanGx = Math.round(side.tangent.x);
    const tanGz = Math.round(side.tangent.y);

    const offsets: readonly (-1 | 0 | 1)[] = [-1, 0, 1];
    const slots: CandidateSlot[] = offsets.map((slotOffset) => {
      const portCell: GridCell = {
        gx: transition.receivingCell.gx + tanGx * slotOffset,
        gz: transition.receivingCell.gz + tanGz * slotOffset,
      };
      const apronCell: GridCell = {
        gx: portCell.gx + normalGx,
        gz: portCell.gz + normalGz,
      };
      const available =
        isInBounds(portCell, bounds) && !blockedFootprints.has(cellKey(portCell.gx, portCell.gz));
      const apronOpen =
        isInBounds(apronCell, bounds) && !blockedFootprints.has(cellKey(apronCell.gx, apronCell.gz));
      return {
        slotOffset,
        portCell,
        apronCell,
        receivingCorner: null,
        available,
        apronOpen,
      };
    });

    return {
      side,
      slots,
      availableSlots: slots.filter((s) => s.available),
    };
  });
}

function marginalCongestionCost(slotCapacity: number, ordinal: number): number {
  if (ordinal <= 1) return 0;
  if (ordinal <= slotCapacity) {
    return ordinal === 2 ? 350 : 850;
  }
  return 1600 + (ordinal - slotCapacity - 1) * 800;
}

/**
 * Holistic, permutation-invariant min-cost flow assignment of all `k` incident bundles
 * at a single vertex across its 4 local access sides.
 */
function assignBundlesToSides(
  vertex: Vertex,
  incidentNeighbors: readonly Vertex[],
  sidesInfo: readonly SideInfoWithSlots[],
): Map<string, number> {
  const k = incidentNeighbors.length;
  const result = new Map<string, number>();
  if (k === 0) return result;

  const sortedNeighbors = [...incidentNeighbors].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );

  // Flow network nodes:
  // 0 = source
  // 1..k = neighbors
  // k+1..k+4 = 4 sides
  // k+5 = sink
  const S = 0;
  const SIDE_BASE = 1 + k;
  const T = SIDE_BASE + 4;
  const N = T + 1;

  interface FlowEdge {
    to: number;
    rev: number;
    cap: number;
    cost: number;
  }
  const adj: FlowEdge[][] = Array.from({ length: N }, () => []);
  const addFlowEdge = (from: number, to: number, cap: number, cost: number): number => {
    const idx = adj[from]!.length;
    adj[from]!.push({ to, rev: adj[to]!.length, cap, cost });
    adj[to]!.push({ to: from, rev: idx, cap: 0, cost: -cost });
    return idx;
  };

  const neighborToSideEdgeIdx: number[][] = Array.from({ length: k }, () => []);

  for (let i = 0; i < k; i++) {
    const neighbor = sortedNeighbors[i]!;
    const uNode = 1 + i;
    addFlowEdge(S, uNode, 1, 0);

    const dx = neighbor.position.x - vertex.position.x;
    const dy = neighbor.position.y - vertex.position.y;
    const dist = Math.hypot(dx, dy) || 1;
    const dirX = dx / dist;
    const dirY = dy / dist;

    for (let s = 0; s < 4; s++) {
      const info = sidesInfo[s]!;
      const dot = dirX * info.side.normal.x + dirY * info.side.normal.y;
      let cost = Math.round((1 - dot) * 1000);
      if (info.availableSlots.some((sl) => sl.apronOpen)) {
        cost -= 50;
      }
      if (info.availableSlots.length === 0) {
        cost += 50000;
      }
      cost += s; // deterministic tie-breaker
      neighborToSideEdgeIdx[i]!.push(addFlowEdge(uNode, SIDE_BASE + s, 1, cost));
    }
  }

  for (let s = 0; s < 4; s++) {
    const info = sidesInfo[s]!;
    const cap = Math.max(1, info.availableSlots.length);
    for (let m = 1; m <= k; m++) {
      addFlowEdge(SIDE_BASE + s, T, 1, marginalCongestionCost(cap, m));
    }
  }

  // Successive shortest augmenting path (SPFA) for exact global minimum cost.
  const distArr = new Int32Array(N);
  const parentNode = new Int32Array(N);
  const parentEdge = new Int32Array(N);
  const inQueue = new Uint8Array(N);

  for (let step = 0; step < k; step++) {
    distArr.fill(0x3f3f3f3f);
    parentNode.fill(-1);
    parentEdge.fill(-1);
    inQueue.fill(0);

    const queue: number[] = [S];
    distArr[S] = 0;
    inQueue[S] = 1;

    for (let head = 0; head < queue.length; head++) {
      const u = queue[head]!;
      inQueue[u] = 0;
      const edges = adj[u]!;
      for (let ei = 0; ei < edges.length; ei++) {
        const e = edges[ei]!;
        if (e.cap <= 0) continue;
        const nd = distArr[u]! + e.cost;
        if (nd < distArr[e.to]!) {
          distArr[e.to] = nd;
          parentNode[e.to] = u;
          parentEdge[e.to] = ei;
          if (!inQueue[e.to]) {
            queue.push(e.to);
            inQueue[e.to] = 1;
          }
        }
      }
    }

    let cur = T;
    while (cur !== S) {
      const p = parentNode[cur]!;
      const ei = parentEdge[cur]!;
      const e = adj[p]![ei]!;
      e.cap -= 1;
      adj[cur]![e.rev]!.cap += 1;
      cur = p;
    }
  }

  for (let i = 0; i < k; i++) {
    const neighbor = sortedNeighbors[i]!;
    const uNode = 1 + i;
    for (let s = 0; s < 4; s++) {
      const e = adj[uNode]![neighborToSideEdgeIdx[i]![s]!]!;
      if (e.cap === 0) {
        result.set(neighbor.id, s);
        break;
      }
    }
  }

  return result;
}

function buildVertexAccessPlan(
  vertex: Vertex,
  incidentNeighbors: readonly Vertex[],
  halfFootprint: number,
  cellSize: number,
  bounds: GridBounds,
  blockedFootprints: Set<string>,
): {
  readonly accessByNeighbor: Map<string, RouteEndpointAccess>;
  readonly forecourts: BuildingForecourt[];
} {
  const accessByNeighbor = new Map<string, RouteEndpointAccess>();
  const forecourts: BuildingForecourt[] = [];
  if (incidentNeighbors.length === 0) {
    return { accessByNeighbor, forecourts };
  }

  const sidesInfo = buildSideInfoWithSlots(vertex, halfFootprint, cellSize, bounds, blockedFootprints);
  const sideAssignment = assignBundlesToSides(vertex, incidentNeighbors, sidesInfo);

  const bySide: Vertex[][] = [[], [], [], []];
  for (const neighbor of incidentNeighbors) {
    const s = sideAssignment.get(neighbor.id) ?? 0;
    bySide[s]!.push(neighbor);
  }

  for (let s = 0; s < 4; s++) {
    const group = bySide[s]!;
    if (group.length === 0) continue;

    const info = sidesInfo[s]!;
    const side = info.side;

    // Sort along side tangent to prevent immediate approach crossings outside the plinth.
    group.sort((a, b) => {
      const ta = (a.position.x - vertex.position.x) * side.tangent.x + (a.position.y - vertex.position.y) * side.tangent.y;
      const tb = (b.position.x - vertex.position.x) * side.tangent.x + (b.position.y - vertex.position.y) * side.tangent.y;
      return ta - tb || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });

    const pool = info.availableSlots.length > 0 ? info.availableSlots : [info.slots.find((sl) => sl.slotOffset === 0) ?? info.slots[0]!];
    const chosenSlots: CandidateSlot[] = [];

    if (side.isDiagonal || pool.length === 1) {
      const only = pool[0]!;
      for (let i = 0; i < group.length; i++) chosenSlots.push(only);
    } else if (group.length === 1) {
      const centerSlot = pool.find((sl) => sl.slotOffset === 0) ?? pool[0]!;
      chosenSlots.push(centerSlot);
    } else if (group.length === 2 && pool.length >= 2) {
      if (pool.length === 3) {
        const meanTan =
          group.reduce(
            (acc, n) =>
              acc +
              (n.position.x - vertex.position.x) * side.tangent.x +
              (n.position.y - vertex.position.y) * side.tangent.y,
            0,
          ) / 2;
        if (meanTan >= 0) {
          chosenSlots.push(pool[1]!, pool[2]!);
        } else {
          chosenSlots.push(pool[0]!, pool[1]!);
        }
      } else {
        chosenSlots.push(pool[0]!, pool[1]!);
      }
    } else {
      for (let i = 0; i < group.length; i++) {
        const idx = Math.min(pool.length - 1, Math.floor((i * pool.length) / group.length));
        chosenSlots.push(pool[idx]!);
      }
    }

    for (let i = 0; i < group.length; i++) {
      const neighbor = group[i]!;
      const slot = chosenSlots[i]!;
      let anchor = side.anchor;
      if (!side.isDiagonal) {
        const portWorld = gridToWorld(slot.portCell, cellSize);
        const tanProj = Math.max(
          -(halfFootprint - 0.5),
          Math.min(
            halfFootprint - 0.5,
            (portWorld.x - vertex.position.x) * side.tangent.x +
              (portWorld.y - vertex.position.y) * side.tangent.y,
          ),
        );
        anchor = {
          x: side.anchor.x + side.tangent.x * tanProj,
          y: side.anchor.y + side.tangent.y * tanProj,
        };
      }

      accessByNeighbor.set(neighbor.id, {
        vertexId: vertex.id,
        localSide: side.localSide,
        worldDirection: side.worldDirection,
        isDiagonal: side.isDiagonal,
        slotOffset: slot.slotOffset,
        anchor,
        normal: side.normal,
        portCell: slot.portCell,
        apronCell: slot.apronCell,
        receivingCorner: slot.receivingCorner,
        buildingCenter: vertex.position,
      });
    }

    // Build bounded forecourt for this access zone.
    if (side.isDiagonal) {
      const slot = chosenSlots[0]!;
      forecourts.push({
        vertexId: vertex.id,
        localSide: side.localSide,
        isDiagonal: true,
        tier: 'diagonal_apron',
        cells: [slot.portCell],
        normal: side.normal,
        anchor: side.anchor,
        buildingCenter: vertex.position,
        receivingCorner: slot.receivingCorner,
      });
    } else {
      const uniqueOffsets = new Set(chosenSlots.map((sl) => sl.slotOffset));
      if (uniqueOffsets.has(-1) && uniqueOffsets.has(1)) {
        const mid = info.availableSlots.find((sl) => sl.slotOffset === 0);
        if (mid) uniqueOffsets.add(0);
      }
      const frontSlots = info.slots.filter((sl) => uniqueOffsets.has(sl.slotOffset));
      const cells: GridCell[] = frontSlots.map((sl) => sl.portCell);
      let tier: ForecourtTier =
        cells.length >= 3 ? '3x1' : cells.length === 2 ? '2x1' : '1x1';

      // Optional 3x2 collector apron only when >= 4 edges converge on an open 3x1 zone.
      if (
        group.length >= 4 &&
        tier === '3x1' &&
        frontSlots.every((sl) => sl.apronOpen && sl.apronCell !== null)
      ) {
        tier = '3x2';
        for (const sl of frontSlots) {
          if (sl.apronCell) cells.push(sl.apronCell);
        }
      }

      forecourts.push({
        vertexId: vertex.id,
        localSide: side.localSide,
        isDiagonal: false,
        tier,
        cells,
        normal: side.normal,
        anchor: side.anchor,
        buildingCenter: vertex.position,
        receivingCorner: null,
      });
    }
  }

  return { accessByNeighbor, forecourts };
}

function buildBundleFallbackPolyline(
  start: RouteEndpointAccess,
  end: RouteEndpointAccess,
): Point2D[] {
  const sExit = {
    x: start.anchor.x + start.normal.x * 0.9,
    y: start.anchor.y + start.normal.y * 0.9,
  };
  const eExit = {
    x: end.anchor.x + end.normal.x * 0.9,
    y: end.anchor.y + end.normal.y * 0.9,
  };
  return [start.anchor, sExit, eExit, end.anchor];
}

function resolveOptions(
  halfFootprintOrOptions?: number | RouteOptions,
): { halfFootprint: number; area: BuildableAreaDimensions; cellSize: number } {
  if (typeof halfFootprintOrOptions === 'object' && halfFootprintOrOptions !== null) {
    return {
      halfFootprint: halfFootprintOrOptions.halfFootprint ?? BUILDING_HALF_FOOTPRINT,
      area: halfFootprintOrOptions.area ?? DEFAULT_BUILDABLE_AREA,
      cellSize: halfFootprintOrOptions.cellSize ?? ROAD_GRID_CELL_SIZE,
    };
  }
  return {
    halfFootprint: halfFootprintOrOptions ?? BUILDING_HALF_FOOTPRINT,
    area: DEFAULT_BUILDABLE_AREA,
    cellSize: ROAD_GRID_CELL_SIZE,
  };
}

function compareEdgesCanonical(a: Edge, b: Edge): number {
  const sa = a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0;
  if (sa !== 0) return sa;
  const ta = a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0;
  if (ta !== 0) return ta;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Compute the complete deterministic, permutation-invariant multi-port road network:
 * routes, bounded shared-node forecourts, and full per-cell crossing ownership.
 */
export function computeRoadNetwork(
  graph: GraphData,
  halfFootprintOrOptions?: number | RouteOptions,
): RoutedRoadNetwork {
  const { halfFootprint, area, cellSize } = resolveOptions(halfFootprintOrOptions);
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const directed = graph.settings.directed;
  const bounds = computeGridBounds(graph.vertices, area, cellSize);
  const blockedFootprints = buildBlockedSet(graph.vertices, halfFootprint, bounds, cellSize);

  const selfLoops: Edge[] = [];
  const bundleMap = new Map<string, { loId: string; hiId: string; edges: Edge[] }>();

  for (const edge of graph.edges) {
    if (edge.sourceId === edge.targetId) {
      selfLoops.push(edge);
      continue;
    }
    const loId = edge.sourceId < edge.targetId ? edge.sourceId : edge.targetId;
    const hiId = edge.sourceId < edge.targetId ? edge.targetId : edge.sourceId;
    const key = `${loId}\0${hiId}`;
    let bundle = bundleMap.get(key);
    if (!bundle) {
      bundle = { loId, hiId, edges: [] };
      bundleMap.set(key, bundle);
    }
    bundle.edges.push(edge);
  }

  const bundles: ConnectionBundle[] = [...bundleMap.entries()]
    .sort(([ka], [kb]) => (ka < kb ? -1 : ka > kb ? 1 : 0))
    .map(([key, b]) => ({
      key,
      loId: b.loId,
      hiId: b.hiId,
      edges: [...b.edges].sort(compareEdgesCanonical),
    }));

  // Build adjacency neighbor list per vertex from canonical bundles (independent of edge array order).
  const neighborsByVertex = new Map<string, Vertex[]>();
  for (const v of graph.vertices) {
    neighborsByVertex.set(v.id, []);
  }
  for (const bundle of bundles) {
    const u = vertexById.get(bundle.loId);
    const v = vertexById.get(bundle.hiId);
    if (!u || !v) continue;
    neighborsByVertex.get(u.id)?.push(v);
    neighborsByVertex.get(v.id)?.push(u);
  }

  const accessPlans = new Map<string, Map<string, RouteEndpointAccess>>();
  const forecourts: BuildingForecourt[] = [];
  const sortedVertices = [...graph.vertices].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  for (const v of sortedVertices) {
    const plan = buildVertexAccessPlan(
      v,
      neighborsByVertex.get(v.id) ?? [],
      halfFootprint,
      cellSize,
      bounds,
      blockedFootprints,
    );
    accessPlans.set(v.id, plan.accessByNeighbor);
    forecourts.push(...plan.forecourts);
  }

  // Track which vertices own each port cell so unrelated routes do not cut across another building's doorstep.
  const portOwners = new Map<string, Set<string>>();
  for (const [vid, nMap] of accessPlans) {
    for (const acc of nMap.values()) {
      const k = cellKey(acc.portCell.gx, acc.portCell.gz);
      let owners = portOwners.get(k);
      if (!owners) {
        owners = new Set<string>();
        portOwners.set(k, owners);
      }
      owners.add(vid);
    }
  }

  const occupancy = new Map<string, OccupancyEntry[]>();
  const rawRoutes: RoutedRoad[] = [];

  for (const bundle of bundles) {
    const uAccess = accessPlans.get(bundle.loId)?.get(bundle.hiId);
    const vAccess = accessPlans.get(bundle.hiId)?.get(bundle.loId);
    if (!uAccess || !vAccess) continue;

    // Build obstacle set blocking footprints + OTHER buildings' exclusive port cells.
    const blockedForBundle = new Set(blockedFootprints);
    for (const [pk, owners] of portOwners) {
      let onlyOther = true;
      for (const owner of owners) {
        if (owner === bundle.loId || owner === bundle.hiId) {
          onlyOther = false;
          break;
        }
      }
      if (onlyOther) {
        blockedForBundle.add(pk);
      }
    }

    let path: GridCell[] | null = null;
    if (
      uAccess.portCell.gx === vAccess.portCell.gx &&
      uAccess.portCell.gz === vAccess.portCell.gz
    ) {
      path = [uAccess.portCell];
    } else {
      const uPortOk = !blockedFootprints.has(cellKey(uAccess.portCell.gx, uAccess.portCell.gz));
      const vPortOk = !blockedFootprints.has(cellKey(vAccess.portCell.gx, vAccess.portCell.gz));
      const useStartApron =
        !uAccess.isDiagonal &&
        uAccess.apronCell !== null &&
        !(uAccess.apronCell.gx === vAccess.portCell.gx && uAccess.apronCell.gz === vAccess.portCell.gz) &&
        !blockedForBundle.has(cellKey(uAccess.apronCell.gx, uAccess.apronCell.gz)) &&
        !hasDisjointOccupant(uAccess.apronCell, bundle.loId, bundle.hiId, occupancy);
      const useEndApron =
        !vAccess.isDiagonal &&
        vAccess.apronCell !== null &&
        !(vAccess.apronCell.gx === uAccess.portCell.gx && vAccess.apronCell.gz === uAccess.portCell.gz) &&
        !blockedForBundle.has(cellKey(vAccess.apronCell.gx, vAccess.apronCell.gz)) &&
        !hasDisjointOccupant(vAccess.apronCell, bundle.loId, bundle.hiId, occupancy);

      const aStart = useStartApron ? uAccess.apronCell! : uAccess.portCell;
      const aEnd = useEndApron ? vAccess.apronCell! : vAccess.portCell;
      const initDir = useStartApron ? normalToCardinalDir(uAccess.normal) : -1;

      if (uPortOk && vPortOk) {
        if (aStart.gx === aEnd.gx && aStart.gz === aEnd.gz) {
          const built: GridCell[] = [];
          if (useStartApron) built.push(uAccess.portCell);
          built.push(aStart);
          if (useEndApron) built.push(vAccess.portCell);
          path = built;
        } else {
          // Block endpoint port cells during apron-to-apron search so A* cannot traverse a port
          // before reaching its apron and create a duplicate-cell 180° backtrack.
          const blockedForInner = new Set(blockedForBundle);
          if (useStartApron) blockedForInner.add(cellKey(uAccess.portCell.gx, uAccess.portCell.gz));
          if (useEndApron) blockedForInner.add(cellKey(vAccess.portCell.gx, vAccess.portCell.gz));
          const inner = astarPath(
            aStart,
            aEnd,
            blockedForInner,
            occupancy,
            bundle.loId,
            bundle.hiId,
            uAccess.portCell,
            vAccess.portCell,
            bounds,
            initDir,
            true,
          );
          if (inner) {
            path = [
              ...(useStartApron ? [uAccess.portCell] : []),
              ...inner,
              ...(useEndApron ? [vAccess.portCell] : []),
            ];
          }
        }

        // Secondary attempt: direct port-to-port if apron-to-apron failed.
        if (!path && (useStartApron || useEndApron)) {
          path = astarPath(
            uAccess.portCell,
            vAccess.portCell,
            blockedFootprints,
            occupancy,
            bundle.loId,
            bundle.hiId,
            uAccess.portCell,
            vAccess.portCell,
            bounds,
            -1,
            true,
          );
        }
      }
    }

    const isReciprocal = directed && bundle.edges.length === 2;
    const primaryEdge = bundle.edges[0]!;

    if (!path) {
      for (const edge of bundle.edges) {
        const forward = edge.sourceId === bundle.loId;
        const sAcc = forward ? uAccess : vAccess;
        const eAcc = forward ? vAccess : uAccess;
        const laneOffset = isReciprocal ? (forward ? LANE_OFFSET : -LANE_OFFSET) : 0;
        rawRoutes.push({
          edgeId: edge.id,
          sourceId: edge.sourceId,
          targetId: edge.targetId,
          weight: edge.weight,
          directed,
          points: buildBundleFallbackPolyline(sAcc, eAcc),
          gridCells: [],
          crossings: [],
          laneOffset,
          isFallback: true,
          startAccess: sAcc,
          endAccess: eAcc,
        });
      }
      continue;
    }

    registerOccupancy(
      path,
      primaryEdge.id,
      bundle.loId,
      bundle.hiId,
      uAccess.portCell,
      vAccess.portCell,
      occupancy,
    );

    for (const edge of bundle.edges) {
      const forward = edge.sourceId === bundle.loId;
      const edgeCells = forward ? path : [...path].reverse();
      const sAcc = forward ? uAccess : vAccess;
      const eAcc = forward ? vAccess : uAccess;
      const laneOffset = isReciprocal ? (forward ? LANE_OFFSET : -LANE_OFFSET) : 0;
      const points = buildPolyline(sAcc.anchor, eAcc.anchor, edgeCells, cellSize);

      rawRoutes.push({
        edgeId: edge.id,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        weight: edge.weight,
        directed,
        points,
        gridCells: edgeCells,
        crossings: [],
        laneOffset,
        isFallback: false,
        startAccess: sAcc,
        endAccess: eAcc,
      });
    }
  }

  for (const loop of selfLoops.sort(compareEdgesCanonical)) {
    const v = vertexById.get(loop.sourceId);
    const anchor = v
      ? getBuildingFrontEntranceAnchor(v.position, halfFootprint)
      : { x: 0, y: 0 };
    rawRoutes.push({
      edgeId: loop.id,
      sourceId: loop.sourceId,
      targetId: loop.targetId,
      weight: loop.weight,
      directed,
      points: [anchor, anchor],
      gridCells: [],
      crossings: [],
      laneOffset: 0,
      isFallback: true,
    });
  }

  const crossingsByCell = buildCellCrossingMap(rawRoutes, forecourts);
  const routes = populateRouteCrossings(rawRoutes, crossingsByCell);

  return {
    routes,
    forecourts,
    crossingsByCell,
  };
}

export function routeAllRoads(
  graph: GraphData,
  halfFootprintOrOptions?: number | RouteOptions,
): readonly RoutedRoad[] {
  return computeRoadNetwork(graph, halfFootprintOrOptions).routes;
}

/** Collect all unique occupied road grid cells across a graph's routed roads. */
export function collectOccupiedRoadCells(
  graph: GraphData,
  halfFootprintOrOptions?: number | RouteOptions,
): readonly GridCell[] {
  const routes = routeAllRoads(graph, halfFootprintOrOptions);
  const seen = new Set<string>();
  const cells: GridCell[] = [];
  for (const route of routes) {
    for (const cell of route.gridCells) {
      const k = cellKey(cell.gx, cell.gz);
      if (!seen.has(k)) {
        seen.add(k);
        cells.push(cell);
      }
    }
  }
  return cells;
}

/** Find the next available placement slot avoiding both existing buildings and routed road cells. */
export function findNextAvailablePlacementSlotForGraph(
  graph: GraphData,
  area: BuildableAreaDimensions = DEFAULT_BUILDABLE_AREA,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
  clearance = DEFAULT_BUILDING_CLEARANCE,
): Point2D | null {
  const occupiedRoadCells = collectOccupiedRoadCells(graph, { area, halfFootprint });
  return findNextAvailablePlacementSlot(
    graph.vertices,
    area,
    halfFootprint,
    clearance,
    occupiedRoadCells,
  );
}
