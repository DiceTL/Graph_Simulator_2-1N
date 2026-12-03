import * as THREE from 'three';
import {
  getBuildingAccessSides,
  getOverpassDeckCenterY,
  OVERPASS_DECK_THICK,
  PRODUCTION_BUILDING_SCALE,
  ROAD_GRID_CELL_SIZE,
  type GridCell,
  type OctilinearRoute,
  type PlacementPreviewState,
  type RoutedRoad,
} from '../core/routing/index.ts';
import type { Point2D } from '../core/graph/index.ts';
import type { AssetRegistry } from './assets/AssetRegistry.ts';
import { disposeRoadGroup } from './roads.ts';

const PREVIEW_VALID_COLOR = 0x14b8a6;
const PREVIEW_INVALID_COLOR = 0xd9534f;
const Y_CELL_HIGHLIGHT = 0.028;
const Y_ENTRANCE_INDICATOR = 0.048;
const Y_ROUTE_PREVIEW = 0.075;
const PREVIEW_VISUAL_HALF_CELLS = 2; // 5x5 grid squares around snapped center
const PREVIEW_VISUAL_EXPANSION = ROAD_GRID_CELL_SIZE;

function prepareNaturalPreviewModel(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
}

/**
 * Compute the fixed 5x5 visual placement grid cells around `position`,
 * independent of building orientation so squares do not extend at diagonal angles
 * and without altering actual building occupancy or OBB/SAT collision validation.
 */
export function getExpandedVisualFootprintCells(position: Point2D): readonly GridCell[] {
  const cx = Math.round(position.x);
  const cz = Math.round(position.y);
  const cells: GridCell[] = [];
  for (let gx = cx - PREVIEW_VISUAL_HALF_CELLS; gx <= cx + PREVIEW_VISUAL_HALF_CELLS; gx++) {
    for (let gz = cz - PREVIEW_VISUAL_HALF_CELLS; gz <= cz + PREVIEW_VISUAL_HALF_CELLS; gz++) {
      cells.push({ gx, gz });
    }
  }
  return cells;
}

function createOctilinearRoutePreviewRibbons(
  routes: readonly OctilinearRoute[],
  colorHex: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'move_route_previews';
  if (routes.length === 0) return group;

  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });

  for (const route of routes) {
    for (const seg of route.segments) {
      const dx = seg.p1.x - seg.p0.x;
      const dz = seg.p1.y - seg.p0.y;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const ux = dx / len;
      const uz = dz / len;
      const rx = -uz * route.laneOffset;
      const rz = ux * route.laneOffset;
      const y =
        seg.elevation === 'overpass'
          ? getOverpassDeckCenterY(seg.elevationLevel ?? 1) + OVERPASS_DECK_THICK / 2 + 0.02
          : Y_ROUTE_PREVIEW;
      const geom = new THREE.PlaneGeometry(len + 0.12, Math.max(0.24, route.asphaltWidth * 0.65));
      const mesh = new THREE.Mesh(geom, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -Math.atan2(dz, dx);
      mesh.position.set((seg.p0.x + seg.p1.x) / 2 + rx, y, (seg.p0.y + seg.p1.y) / 2 + rz);
      group.add(mesh);
    }
  }
  return group;
}

function createRoutePreviewRibbons(routes: readonly RoutedRoad[], colorHex: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'move_route_previews';
  if (routes.length === 0) return group;

  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });

  for (const route of routes) {
    const pts = route.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const geom = new THREE.PlaneGeometry(len + 0.16, 0.24);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -Math.atan2(dz, dx);
      mesh.position.set((a.x + b.x) / 2, Y_ROUTE_PREVIEW, (a.y + b.y) / 2);
      group.add(mesh);
    }
  }
  return group;
}

/**
 * Build a natural-material placement/movement preview group for Place or Move mode:
 * displays the actual selected building model with its normal materials and colors,
 * plus separate occupied footprint cells, rotated footprint boundary, primary entrance
 * indicator, valid/invalid placement feedback, and lightweight Move-mode road ribbons.
 */
export function buildPlacementPreviewGroup(
  preview: PlacementPreviewState,
  assetRegistry: AssetRegistry,
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'placement_preview';

  const colorHex = preview.validation.valid ? PREVIEW_VALID_COLOR : PREVIEW_INVALID_COLOR;

  // 1. Natural-material building model (normal colors, materials, and outlines preserved, B3 2.6/3.0 scale)
  const built = assetRegistry.buildBuilding(preview.buildingStyleId);
  const model = built.group;
  model.name = 'preview_building_model';
  prepareNaturalPreviewModel(model);
  model.scale.setScalar(PRODUCTION_BUILDING_SCALE);
  model.position.set(preview.snappedPosition.x, 0.02, preview.snappedPosition.y);
  model.rotation.y = THREE.MathUtils.degToRad(preview.orientation);
  root.add(model);

  // 2. Separate fixed 5x5 visual footprint cell highlights (1 cell border beyond 3x3)
  const expandedCells = getExpandedVisualFootprintCells(preview.snappedPosition);
  if (expandedCells.length > 0) {
    const cellsGroup = new THREE.Group();
    cellsGroup.name = 'preview_footprint_cells';
    const cellGeom = new THREE.PlaneGeometry(0.94, 0.94);
    const cellMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    for (const cell of expandedCells) {
      const quad = new THREE.Mesh(cellGeom, cellMat);
      quad.rotation.x = -Math.PI / 2;
      quad.position.set(cell.gx, Y_CELL_HIGHLIGHT, cell.gz);
      cellsGroup.add(quad);
    }
    root.add(cellsGroup);
  }

  // 3. Primary entrance indicator (rotated local front +Z side)
  const sides = getBuildingAccessSides(preview.snappedPosition, preview.orientation);
  const frontSide = sides.find((s) => s.localSide === 'front');
  if (frontSide) {
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.42);
    arrowShape.lineTo(0.32, -0.18);
    arrowShape.lineTo(-0.32, -0.18);
    arrowShape.closePath();
    const arrowGeom = new THREE.ShapeGeometry(arrowShape);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const arrow = new THREE.Mesh(arrowGeom, arrowMat);
    arrow.name = 'preview_entrance_indicator';
    arrow.rotation.x = -Math.PI / 2;
    const angle = Math.atan2(frontSide.normal.x, frontSide.normal.y);
    arrow.rotation.z = angle - Math.PI;
    const isDiagonal = Math.abs(frontSide.normal.x) > 0.1 && Math.abs(frontSide.normal.y) > 0.1;
    const arrowOffset = PREVIEW_VISUAL_EXPANSION + 0.42 + (isDiagonal ? ROAD_GRID_CELL_SIZE : 0);
    arrow.position.set(
      frontSide.anchor.x + frontSide.normal.x * arrowOffset,
      Y_ENTRANCE_INDICATOR,
      frontSide.anchor.y + frontSide.normal.y * arrowOffset,
    );
    root.add(arrow);
  }

  // 5. Lightweight incident road preview ribbons in Move mode
  if (preview.mode === 'move') {
    if (preview.previewOctilinearRoutes && preview.previewOctilinearRoutes.length > 0) {
      root.add(createOctilinearRoutePreviewRibbons(preview.previewOctilinearRoutes, colorHex));
    } else if (preview.previewRoutes.length > 0) {
      root.add(createRoutePreviewRibbons(preview.previewRoutes, colorHex));
    }
  }

  return root;
}

export function disposePlacementPreviewGroup(group: THREE.Group): void {
  disposeRoadGroup(group);
}
