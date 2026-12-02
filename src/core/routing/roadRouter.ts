import type { Edge, GraphData, Point2D, Vertex } from '../graph/index.ts';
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
}

export interface RouteOptions {
  readonly halfFootprint?: number;
  readonly area?: BuildableAreaDimensions;
  readonly cellSize?: number;
}

const BASE_STEP_COST = 10;
const SHARED_AXIS_STEP_COST = 8;
const TURN_90_PENALTY = 4;
const PERPENDICULAR_CROSSING_PENALTY = 45;
const LANE_OFFSET = 0.28;

const DIR_OFFSETS: readonly { readonly dx: number; readonly dz: number }[] = [
  { dx: 0, dz: -1 },
  { dx: 1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: -1, dz: 0 },
];

const OPPOSITE_DIR: readonly number[] = [2, 3, 0, 1];

type OccupancyEntry = {
  readonly edgeId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly axis: 'ew' | 'ns';
};

function compareEdges(a: Edge, b: Edge): number {
  const sa = a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0;
  if (sa !== 0) return sa;
  const ta = a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0;
  if (ta !== 0) return ta;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function dirToAxis(dir: CardinalDir): 'ew' | 'ns' {
  return dir === 1 || dir === 3 ? 'ew' : 'ns';
}

function edgesShareVertex(aSrc: string, aTgt: string, bSrc: string, bTgt: string): boolean {
  return (
    aSrc === bSrc ||
    aSrc === bTgt ||
    aTgt === bSrc ||
    aTgt === bTgt
  );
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

/** Canonical outward front-door normal (+Z / South) shared by all voxel buildings. */
export const FRONT_PORT_DIR: CardinalDir = 2;
export const FRONT_PORT_NORMAL = { dx: 0, dz: 1 } as const;

export interface BuildingFrontPort {
  readonly anchor: Point2D;
  readonly portCell: GridCell;
  readonly apronCell: GridCell;
  readonly frontNormal: { readonly dx: 0; readonly dz: 1 };
  readonly dir: CardinalDir;
}

/** Flush front-door perimeter anchor on the building's canonical +Z face. */
export function getBuildingFrontEntranceAnchor(
  position: Point2D,
  halfFootprint = BUILDING_HALF_FOOTPRINT,
): Point2D {
  return { x: position.x, y: position.y + halfFootprint };
}

/**
 * Compute a building's canonical +Z front entrance port tile and mandatory 1-tile straight
 * approach apron cell (`apronCell = portCell + frontNormal`).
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
    const baseMinGx = minGx;
    const baseMaxGx = maxGx;
    const baseMinGz = minGz;
    const baseMaxGz = maxGz;
    const needsExpand =
      minVertexGx < baseMinGx ||
      maxVertexGx > baseMaxGx ||
      minVertexGz < baseMinGz ||
      maxVertexGz + 4 > baseMaxGz;
    if (needsExpand) {
      minGx = Math.min(baseMinGx, minVertexGx - 4);
      maxGx = Math.max(baseMaxGx, maxVertexGx + 4);
      minGz = Math.min(baseMinGz, minVertexGz - 4);
      maxGz = Math.max(baseMaxGz, maxVertexGz + 4);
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

function isCellBlockedByBuilding(
  wx: number,
  wz: number,
  vertex: Vertex,
  halfFootprint: number,
): boolean {
  const limit = halfFootprint + OBSTACLE_INFLATION_MARGIN;
  return (
    Math.abs(wx - vertex.position.x) < limit &&
    Math.abs(wz - vertex.position.y) < limit
  );
}

function buildBlockedSet(
  vertices: readonly Vertex[],
  halfFootprint: number,
  bounds: GridBounds,
  cellSize: number,
): Set<string> {
  const blocked = new Set<string>();
  for (let gz = bounds.minGz; gz <= bounds.maxGz; gz++) {
    for (let gx = bounds.minGx; gx <= bounds.maxGx; gx++) {
      const { x: wx, y: wz } = gridToWorld({ gx, gz }, cellSize);
      for (const v of vertices) {
        if (isCellBlockedByBuilding(wx, wz, v, halfFootprint)) {
          blocked.add(cellKey(gx, gz));
          break;
        }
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
  return (Math.abs(gx - goalGx) + Math.abs(gz - goalGz)) * SHARED_AXIS_STEP_COST;
}

function stepCost(
  gx: number,
  gz: number,
  moveDir: CardinalDir,
  edgeSourceId: string,
  edgeTargetId: string,
  occupancy: Map<string, OccupancyEntry[]>,
): number {
  const occupants = occupancy.get(cellKey(gx, gz)) ?? [];
  const myAxis = dirToAxis(moveDir);
  let cost = BASE_STEP_COST;
  for (const occ of occupants) {
    if (occ.axis === myAxis) {
      cost = SHARED_AXIS_STEP_COST;
    } else if (
      !edgesShareVertex(edgeSourceId, edgeTargetId, occ.sourceId, occ.targetId)
    ) {
      cost = BASE_STEP_COST + PERPENDICULAR_CROSSING_PENALTY;
      break;
    }
  }
  return cost;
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
  const startNode: HeapNode = {
    fCost: startH,
    gCost: 0,
    hCost: startH,
    x: startCell.gx,
    z: startCell.gz,
    dir: initialDir,
  };
  open.push(startNode);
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

    for (let d = 0; d < 4; d++) {
      const nextDir = d as CardinalDir;
      if (current.dir !== -1 && OPPOSITE_DIR[current.dir] === nextDir) continue;

      const off = DIR_OFFSETS[nextDir];
      if (!off) continue;
      const ngx = current.x + off.dx;
      const ngz = current.z + off.dz;
      if (ngx < bounds.minGx || ngx > bounds.maxGx || ngz < bounds.minGz || ngz > bounds.maxGz) {
        continue;
      }

      const nk = cellKey(ngx, ngz);
      if (blocked.has(nk) && !walkableOverrides.has(nk)) continue;

      let moveCost = stepCost(ngx, ngz, nextDir, edgeSourceId, edgeTargetId, occupancy);
      if (current.dir !== -1 && nextDir !== current.dir) {
        moveCost += TURN_90_PENALTY;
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

function axisAtCell(
  gridCells: readonly GridCell[],
  index: number,
): 'ew' | 'ns' {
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

function detectCrossings(
  gridCells: readonly GridCell[],
  edgeId: string,
  sourceId: string,
  targetId: string,
  occupancy: Map<string, OccupancyEntry[]>,
): RoadCrossing[] {
  const crossings: RoadCrossing[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < gridCells.length; i++) {
    const cell = gridCells[i]!;
    const myAxis = axisAtCell(gridCells, i);
    const occs = occupancy.get(cellKey(cell.gx, cell.gz)) ?? [];
    for (const occ of occs) {
      if (occ.edgeId === edgeId) continue;
      if (occ.axis === myAxis) continue;
      if (edgesShareVertex(sourceId, targetId, occ.sourceId, occ.targetId)) continue;
      const ck = `${cell.gx},${cell.gz},${occ.edgeId}`;
      if (seen.has(ck)) continue;
      seen.add(ck);
      crossings.push({
        cell: { gx: cell.gx, gz: cell.gz },
        otherEdgeId: occ.edgeId,
        axis: myAxis,
      });
    }
  }
  return crossings;
}

function registerOccupancy(
  gridCells: readonly GridCell[],
  edgeId: string,
  sourceId: string,
  targetId: string,
  occupancy: Map<string, OccupancyEntry[]>,
): void {
  for (let i = 0; i < gridCells.length; i++) {
    const cell = gridCells[i]!;
    const axis = axisAtCell(gridCells, i);
    const key = cellKey(cell.gx, cell.gz);
    const list = occupancy.get(key) ?? [];
    if (!list.some((e) => e.edgeId === edgeId)) {
      occupancy.set(key, [...list, { edgeId, sourceId, targetId, axis }]);
    }
  }
}

function hasReciprocalPair(graph: GraphData): Set<string> {
  const pairs = new Set<string>();
  if (!graph.settings.directed) return pairs;
  const edgeSet = new Set(graph.edges.map((e) => `${e.sourceId}\0${e.targetId}`));
  for (const e of graph.edges) {
    const rev = `${e.targetId}\0${e.sourceId}`;
    if (edgeSet.has(rev)) {
      const lo = e.sourceId < e.targetId ? e.sourceId : e.targetId;
      const hi = e.sourceId < e.targetId ? e.targetId : e.sourceId;
      pairs.add(`${lo}\0${hi}`);
    }
  }
  return pairs;
}

function laneOffsetForEdge(
  edge: Edge,
  reciprocalPairs: Set<string>,
): number {
  const lo = edge.sourceId < edge.targetId ? edge.sourceId : edge.targetId;
  const hi = edge.sourceId < edge.targetId ? edge.targetId : edge.sourceId;
  if (!reciprocalPairs.has(`${lo}\0${hi}`)) return 0;
  return edge.sourceId < edge.targetId ? LANE_OFFSET : -LANE_OFFSET;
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

function buildFrontFallbackPolyline(start: BuildingFrontPort, end: BuildingFrontPort): Point2D[] {
  const midY = Math.max(start.anchor.y, end.anchor.y) + 1.0;
  return [
    start.anchor,
    { x: start.anchor.x, y: midY },
    { x: end.anchor.x, y: midY },
    end.anchor,
  ];
}

export function routeAllRoads(
  graph: GraphData,
  halfFootprintOrOptions?: number | RouteOptions,
): readonly RoutedRoad[] {
  const { halfFootprint, area, cellSize } = resolveOptions(halfFootprintOrOptions);
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const sortedEdges = [...graph.edges].sort(compareEdges);
  const reciprocalPairs = hasReciprocalPair(graph);
  const bounds = computeGridBounds(graph.vertices, area, cellSize);
  const blockedFootprints = buildBlockedSet(graph.vertices, halfFootprint, bounds, cellSize);

  // Mark every building's front port cell as blocked for apron-to-apron A* so no road ever
  // approaches a building's port sideways or cuts across another building's front doorstep.
  const blockedWithPorts = new Set(blockedFootprints);
  for (const v of graph.vertices) {
    const front = getBuildingFrontPort(v.position, halfFootprint, cellSize);
    blockedWithPorts.add(cellKey(front.portCell.gx, front.portCell.gz));
  }

  const occupancy = new Map<string, OccupancyEntry[]>();
  const directed = graph.settings.directed;
  const routes: RoutedRoad[] = [];

  for (const edge of sortedEdges) {
    const source = vertexById.get(edge.sourceId);
    const target = vertexById.get(edge.targetId);
    const laneOffset = laneOffsetForEdge(edge, reciprocalPairs);

    if (!source || !target) continue;

    const start = getBuildingFrontPort(source.position, halfFootprint, cellSize);
    const end = getBuildingFrontPort(target.position, halfFootprint, cellSize);

    if (edge.sourceId === edge.targetId) {
      routes.push({
        edgeId: edge.id,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        weight: edge.weight,
        directed,
        points: [start.anchor, start.anchor],
        gridCells: [],
        crossings: [],
        laneOffset: 0,
        isFallback: true,
      });
      continue;
    }

    if (start.portCell.gx === end.portCell.gx && start.portCell.gz === end.portCell.gz) {
      const anchorDist = Math.hypot(end.anchor.x - start.anchor.x, end.anchor.y - start.anchor.y);
      const gridCells = anchorDist < 1e-6 ? [] : [start.portCell];
      routes.push({
        edgeId: edge.id,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        weight: edge.weight,
        directed,
        points: [start.anchor, end.anchor],
        gridCells,
        crossings: [],
        laneOffset,
        isFallback: false,
      });
      if (gridCells.length > 0) {
        registerOccupancy(gridCells, edge.id, edge.sourceId, edge.targetId, occupancy);
      }
      continue;
    }

    // Primary route: strictly perpendicular U.portCell -> U.apronCell -> ... -> V.apronCell -> V.portCell
    let path: GridCell[] | null = null;
    const startPortBlocked = blockedFootprints.has(cellKey(start.portCell.gx, start.portCell.gz));
    const endPortBlocked = blockedFootprints.has(cellKey(end.portCell.gx, end.portCell.gz));
    const startApronBlocked = blockedWithPorts.has(cellKey(start.apronCell.gx, start.apronCell.gz));
    const endApronBlocked = blockedWithPorts.has(cellKey(end.apronCell.gx, end.apronCell.gz));

    if (!startPortBlocked && !endPortBlocked && !startApronBlocked && !endApronBlocked) {
      if (start.apronCell.gx === end.apronCell.gx && start.apronCell.gz === end.apronCell.gz) {
        path = [start.portCell, start.apronCell, end.portCell];
      } else {
        const apronPath = astarPath(
          start.apronCell,
          end.apronCell,
          blockedWithPorts,
          occupancy,
          edge.sourceId,
          edge.targetId,
          bounds,
          FRONT_PORT_DIR,
          false,
        );
        if (apronPath) {
          path = [start.portCell, ...apronPath, end.portCell];
        }
      }
    }

    // Clean fallback if an apron cell is obstructed by another building: attempt port-to-port A*
    if (!path && !startPortBlocked && !endPortBlocked) {
      path = astarPath(
        start.portCell,
        end.portCell,
        blockedFootprints,
        occupancy,
        edge.sourceId,
        edge.targetId,
        bounds,
        FRONT_PORT_DIR,
        true,
      );
    }

    if (!path) {
      routes.push({
        edgeId: edge.id,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        weight: edge.weight,
        directed,
        points: buildFrontFallbackPolyline(start, end),
        gridCells: [],
        crossings: [],
        laneOffset,
        isFallback: true,
      });
      continue;
    }

    const crossings = detectCrossings(path, edge.id, edge.sourceId, edge.targetId, occupancy);
    const points = buildPolyline(start.anchor, end.anchor, path, cellSize);

    routes.push({
      edgeId: edge.id,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      weight: edge.weight,
      directed,
      points,
      gridCells: path,
      crossings,
      laneOffset,
      isFallback: false,
    });

    registerOccupancy(path, edge.id, edge.sourceId, edge.targetId, occupancy);
  }

  return routes;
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