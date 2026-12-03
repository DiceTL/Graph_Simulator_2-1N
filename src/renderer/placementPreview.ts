import * as THREE from 'three';
import {
  getBuildingAccessSides,
  type PlacementPreviewState,
  type RoutedRoad,
} from '../core/routing/index.ts';
import type { AssetRegistry } from './assets/AssetRegistry.ts';
import { disposeRoadGroup } from './roads.ts';

const PREVIEW_VALID_COLOR = 0x14b8a6;
const PREVIEW_INVALID_COLOR = 0xd9534f;
const PREVIEW_OPACITY = 0.48;
const Y_CELL_HIGHLIGHT = 0.028;
const Y_ENTRANCE_INDICATOR = 0.045;
const Y_ROUTE_PREVIEW = 0.075;

function applyHolographicMaterial(root: THREE.Object3D, colorHex: number): void {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: PREVIEW_OPACITY,
    depthWrite: false,
    roughness: 0.55,
    metalness: 0.05,
  });

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      // Dispose original per-mesh materials if they are not shared
      obj.material = mat;
      obj.castShadow = false;
      obj.receiveShadow = false;
    } else if (obj instanceof THREE.LineSegments) {
      obj.visible = false;
    }
  });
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
 * Build a translucent holographic preview group for Place or Move mode,
 * showing the exact building model, occupied footprint cells, primary entrance indicator,
 * valid/invalid tint, and lightweight incident road preview ribbons in Move mode.
 */
export function buildPlacementPreviewGroup(
  preview: PlacementPreviewState,
  assetRegistry: AssetRegistry,
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'placement_preview';

  const colorHex = preview.validation.valid ? PREVIEW_VALID_COLOR : PREVIEW_INVALID_COLOR;

  // 1. Translucent holographic building model
  const built = assetRegistry.buildBuilding(preview.buildingStyleId);
  const model = built.group;
  applyHolographicMaterial(model, colorHex);
  model.position.set(preview.snappedPosition.x, 0.02, preview.snappedPosition.y);
  model.rotation.y = THREE.MathUtils.degToRad(preview.orientation);
  root.add(model);

  // 2. Occupied footprint cell highlights
  if (preview.validation.intersectingCells.length > 0) {
    const cellGeom = new THREE.PlaneGeometry(0.94, 0.94);
    const cellMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    for (const cell of preview.validation.intersectingCells) {
      const quad = new THREE.Mesh(cellGeom, cellMat);
      quad.rotation.x = -Math.PI / 2;
      quad.position.set(cell.gx, Y_CELL_HIGHLIGHT, cell.gz);
      root.add(quad);
    }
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
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const arrow = new THREE.Mesh(arrowGeom, arrowMat);
    arrow.rotation.x = -Math.PI / 2;
    const angle = Math.atan2(frontSide.normal.x, frontSide.normal.y);
    arrow.rotation.z = angle - Math.PI;
    arrow.position.set(
      frontSide.anchor.x + frontSide.normal.x * 0.42,
      Y_ENTRANCE_INDICATOR,
      frontSide.anchor.y + frontSide.normal.y * 0.42,
    );
    root.add(arrow);
  }

  // 4. Lightweight incident road preview ribbons in Move mode
  if (preview.mode === 'move' && preview.previewRoutes.length > 0) {
    root.add(createRoutePreviewRibbons(preview.previewRoutes, colorHex));
  }

  return root;
}

export function disposePlacementPreviewGroup(group: THREE.Group): void {
  disposeRoadGroup(group);
}
