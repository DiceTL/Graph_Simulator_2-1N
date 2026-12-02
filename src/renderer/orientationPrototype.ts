import * as THREE from 'three';
import type { Vertex } from '../core/graph/index.ts';
import {
  analyzeRotatedFootprint,
  computeAccessTransition,
  type DiscreteOrientation,
  type GridCell,
  type LocalAccessSide,
  type RotatedFootprintAnalysis,
} from '../core/routing/index.ts';
import { AssetRegistry, createBuildingGroup, defaultAssetRegistry } from './buildings.ts';
import {
  createDiagonalPrototypeRoadsGroup,
  type CardinalThresholdSpec,
  type DiagonalDrivewaySpec,
} from './diagonalDriveway.ts';

export interface OrientationPrototypeOverlays {
  readonly showFootprint: boolean;
  readonly showCells: boolean;
  readonly showClearance: boolean;
  readonly showAabb: boolean;
}

export interface OrientationPrototypeOptions {
  readonly overlays?: Partial<OrientationPrototypeOverlays>;
}

export interface PrototypeSpecimenSpec {
  readonly id: string;
  readonly label: string;
  readonly styleId: 'timber_house' | 'bakery_shop';
  readonly orientation: DiscreteOrientation;
  readonly position: { readonly x: number; readonly y: number };
  readonly connectedSides: readonly LocalAccessSide[];
}

export const DEFAULT_PROTOTYPE_OVERLAYS: OrientationPrototypeOverlays = {
  showFootprint: true,
  showCells: true,
  showClearance: true,
  showAabb: true,
};

/**
 * Curated 8-specimen T1.3a evaluation gallery on the 34x24 diorama:
 * - Row 1 (z = -5): `timber_house` at 0°, 45°, 135°, 315°
 * - Row 2 (z = +5): `bakery_shop` at 0°, 45°, 135°, 315°
 * Each specimen connects multiple local access sides to orthogonal street spines.
 */
export const PROTOTYPE_SPECIMENS: readonly PrototypeSpecimenSpec[] = [
  {
    id: 'proto_t0',
    label: 'T0',
    styleId: 'timber_house',
    orientation: 0,
    position: { x: -12, y: -5 },
    connectedSides: ['front', 'right'],
  },
  {
    id: 'proto_t45',
    label: 'T45',
    styleId: 'timber_house',
    orientation: 45,
    position: { x: -4, y: -5 },
    connectedSides: ['front', 'left'],
  },
  {
    id: 'proto_t135',
    label: 'T135',
    styleId: 'timber_house',
    orientation: 135,
    position: { x: 4, y: -5 },
    connectedSides: ['front', 'left'],
  },
  {
    id: 'proto_t315',
    label: 'T315',
    styleId: 'timber_house',
    orientation: 315,
    position: { x: 12, y: -5 },
    connectedSides: ['front', 'right'],
  },
  {
    id: 'proto_b0',
    label: 'B0',
    styleId: 'bakery_shop',
    orientation: 0,
    position: { x: -12, y: 5 },
    connectedSides: ['front', 'right'],
  },
  {
    id: 'proto_b45',
    label: 'B45',
    styleId: 'bakery_shop',
    orientation: 45,
    position: { x: -4, y: 5 },
    connectedSides: ['front', 'left'],
  },
  {
    id: 'proto_b135',
    label: 'B135',
    styleId: 'bakery_shop',
    orientation: 135,
    position: { x: 4, y: 5 },
    connectedSides: ['front', 'left'],
  },
  {
    id: 'proto_b315',
    label: 'B315',
    styleId: 'bakery_shop',
    orientation: 315,
    position: { x: 12, y: 5 },
    connectedSides: ['front', 'right'],
  },
];

// Y-layering strictly between terrain (0.020) and road asphalt (0.055)
const Y_CLEARANCE_TILE = 0.025;
const Y_CENTER_CELL_TILE = 0.028;
const Y_AREA_ONLY_TILE = 0.030;
const Y_AABB_OUTLINE = 0.033;
const Y_FOOTPRINT_OUTLINE = 0.037;

function makeOverlayTile(
  gx: number,
  gz: number,
  y: number,
  color: number,
  opacity: number,
  size = 0.94,
  name?: string,
): THREE.Mesh {
  const geom = new THREE.PlaneGeometry(size, size);
  geom.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(gx, y, gz);
  mesh.renderOrder = 1;
  if (name) mesh.name = name;
  return mesh;
}

function makeClosedLineLoop(
  points: readonly { readonly x: number; readonly y: number }[],
  y: number,
  color: number,
  name: string,
): THREE.LineLoop {
  const positions: number[] = [];
  for (const p of points) {
    positions.push(p.x, y, p.y);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({ color });
  const loop = new THREE.LineLoop(geom, mat);
  loop.name = name;
  loop.renderOrder = 2;
  return loop;
}

function makeAccessSideTicks(analysis: RotatedFootprintAnalysis): THREE.LineSegments {
  const positions: number[] = [];
  const frontPositions: number[] = [];
  for (const side of analysis.accessSides) {
    const startX = side.anchor.x;
    const startZ = side.anchor.y;
    const tipX = startX + side.normal.x * 0.34;
    const tipZ = startZ + side.normal.y * 0.34;
    const target = side.localSide === 'front' ? frontPositions : positions;
    target.push(startX, Y_FOOTPRINT_OUTLINE + 0.002, startZ, tipX, Y_FOOTPRINT_OUTLINE + 0.002, tipZ);
  }

  const group = new THREE.Group();
  group.name = 'access_side_ticks';

  const sideGeom = new THREE.BufferGeometry();
  sideGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const sideLines = new THREE.LineSegments(sideGeom, new THREE.LineBasicMaterial({ color: 0x64748b }));
  sideLines.renderOrder = 2;

  const frontGeom = new THREE.BufferGeometry();
  frontGeom.setAttribute('position', new THREE.Float32BufferAttribute(frontPositions, 3));
  const frontLines = new THREE.LineSegments(frontGeom, new THREE.LineBasicMaterial({ color: 0x0f766e }));
  frontLines.renderOrder = 2;

  // Return a single LineSegments if caller expects flat object, or attach frontLines as child
  sideLines.add(frontLines);
  return sideLines;
}

function buildLineSpan(x0: number, z0: number, x1: number, z1: number): GridCell[] {
  const cells: GridCell[] = [];
  const dx = Math.sign(x1 - x0);
  const dz = Math.sign(z1 - z0);
  let gx = x0;
  let gz = z0;
  cells.push({ gx, gz });
  while (gx !== x1 || gz !== z1) {
    if (gx !== x1) gx += dx;
    else if (gz !== z1) gz += dz;
    cells.push({ gx, gz });
  }
  return cells;
}

/**
 * Orthogonal street layout connecting all 8 prototype specimens' rotated access sides
 * without intruding into any building's `areaIntersectingCells`.
 */
export function buildPrototypeRoadLayout(): {
  readonly orthogonalPolylines: readonly (readonly GridCell[])[];
  readonly diagonalDriveways: readonly DiagonalDrivewaySpec[];
  readonly cardinalStubs: readonly CardinalThresholdSpec[];
  readonly analyses: readonly RotatedFootprintAnalysis[];
} {
  const diagonalDriveways: DiagonalDrivewaySpec[] = [];
  const cardinalStubs: CardinalThresholdSpec[] = [];
  const analyses: RotatedFootprintAnalysis[] = [];
  const orthogonalPolylines: GridCell[][] = [
    // Three main east-west avenues strictly clear of all building footprints (z = -8, 0, +8)
    buildLineSpan(-14, -8, 14, -8),
    buildLineSpan(-14, 0, 14, 0),
    buildLineSpan(-14, 8, 14, 8),
    // T0 (-12, -5): front (-12, -3) -> z=0; right (-10, -5) -> x=-10 spine (-8..8)
    buildLineSpan(-12, -3, -12, 0),
    buildLineSpan(-10, -8, -10, 8),
    // T45 (-4, -5): front (-2, -3) -> z=0; left (-6, -3) -> z=0
    buildLineSpan(-2, -3, -2, 0),
    buildLineSpan(-6, -3, -6, 0),
    // T135 (4, -5): front (6, -7) -> z=-8; left (6, -3) -> z=0
    buildLineSpan(6, -8, 6, -7),
    buildLineSpan(6, -3, 6, 0),
    // T315 (12, -5): front (10, -3) -> z=0; right (14, -3) -> z=0
    buildLineSpan(10, -3, 10, 0),
    buildLineSpan(14, -3, 14, 0),
    // B0 (-12, 5): front (-12, 7) -> z=8; right (-10, 5) already on x=-10 spine
    buildLineSpan(-12, 7, -12, 8),
    // B45 (-4, 5): front (-2, 7) -> z=8; left (-6, 7) -> z=8
    buildLineSpan(-2, 7, -2, 8),
    buildLineSpan(-6, 7, -6, 8),
    // B135 (4, 5): front (6, 3) -> z=0; left (6, 7) -> z=8
    buildLineSpan(6, 0, 6, 3),
    buildLineSpan(6, 7, 6, 8),
    // B315 (12, 5): front (10, 7) -> z=8; right (14, 7) -> z=8
    buildLineSpan(10, 7, 10, 8),
    buildLineSpan(14, 7, 14, 8),
  ];

  for (const spec of PROTOTYPE_SPECIMENS) {
    const analysis = analyzeRotatedFootprint(spec.position, spec.orientation);
    analyses.push(analysis);

    for (const sideName of spec.connectedSides) {
      const transition = computeAccessTransition(spec.position, spec.orientation, sideName);
      if (transition.receivingCorner) {
        diagonalDriveways.push({
          buildingCenter: { x: spec.position.x, z: spec.position.y },
          normal: { x: transition.side.normal.x, z: transition.side.normal.y },
          receivingCell: transition.receivingCell,
          receivingCorner: transition.receivingCorner,
        });
      } else {
        cardinalStubs.push({
          anchor: { x: transition.side.anchor.x, z: transition.side.anchor.y },
          normal: { x: transition.side.normal.x, z: transition.side.normal.y },
          receivingCell: transition.receivingCell,
        });
      }
    }
  }

  return { orthogonalPolylines, diagonalDriveways, cardinalStubs, analyses };
}

/**
 * Create the focused T1.3a eight-orientation visual prototype & rotated-footprint inspection group.
 */
export function createOrientationPrototypeGroup(
  registry: AssetRegistry = defaultAssetRegistry,
  options?: OrientationPrototypeOptions,
): THREE.Group {
  const overlays: OrientationPrototypeOverlays = {
    ...DEFAULT_PROTOTYPE_OVERLAYS,
    ...options?.overlays,
  };

  const root = new THREE.Group();
  root.name = 't1_3a_orientation_prototype';

  const layout = buildPrototypeRoadLayout();
  root.add(
    createDiagonalPrototypeRoadsGroup({
      orthogonalPolylines: layout.orthogonalPolylines,
      diagonalDriveways: layout.diagonalDriveways,
      cardinalStubs: layout.cardinalStubs,
    }),
  );

  const overlaysGroup = new THREE.Group();
  overlaysGroup.name = 'prototype_geometry_overlays';
  root.add(overlaysGroup);

  for (let i = 0; i < PROTOTYPE_SPECIMENS.length; i++) {
    const spec = PROTOTYPE_SPECIMENS[i]!;
    const analysis = layout.analyses[i]!;

    const vertex: Vertex = {
      id: spec.id,
      label: spec.label,
      createdAtSeq: i + 1,
      position: spec.position,
      buildingStyleId: spec.styleId,
      orientation: spec.orientation,
    };
    root.add(createBuildingGroup(vertex, registry, spec.orientation));

    if (overlays.showClearance) {
      for (const cell of analysis.clearanceCells) {
        overlaysGroup.add(
          makeOverlayTile(cell.gx, cell.gz, Y_CLEARANCE_TILE, 0x6366f1, 0.18, 0.92, 'overlay_clearance'),
        );
      }
    }

    if (overlays.showCells) {
      for (const cell of analysis.centerInsideCells) {
        overlaysGroup.add(
          makeOverlayTile(cell.gx, cell.gz, Y_CENTER_CELL_TILE, 0x14b8a6, 0.28, 0.92, 'overlay_center_cell'),
        );
      }
      for (const cell of analysis.areaOnlyCells) {
        overlaysGroup.add(
          makeOverlayTile(cell.gx, cell.gz, Y_AREA_ONLY_TILE, 0xf59e0b, 0.34, 0.92, 'overlay_area_only_cell'),
        );
      }
    }

    if (overlays.showAabb) {
      const { minX, maxX, minY, maxY } = analysis.aabb;
      overlaysGroup.add(
        makeClosedLineLoop(
          [
            { x: minX, y: minY },
            { x: maxX, y: minY },
            { x: maxX, y: maxY },
            { x: minX, y: maxY },
          ],
          Y_AABB_OUTLINE,
          0x475569,
          `overlay_aabb_${spec.id}`,
        ),
      );
    }

    if (overlays.showFootprint) {
      overlaysGroup.add(
        makeClosedLineLoop(
          analysis.footprint.corners,
          Y_FOOTPRINT_OUTLINE,
          0x0f766e,
          `overlay_footprint_${spec.id}`,
        ),
      );
      overlaysGroup.add(makeAccessSideTicks(analysis));
    }
  }

  return root;
}
