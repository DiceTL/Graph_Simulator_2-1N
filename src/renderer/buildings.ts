import * as THREE from 'three';
import type { Vertex } from '../core/graph/index.ts';
import {
  PRODUCTION_BUILDING_SCALE,
  type DiscreteOrientation,
} from '../core/routing/index.ts';
import { AssetRegistry, defaultAssetRegistry } from './assets/AssetRegistry.ts';
import { createVertexLabelSprite } from './assets/voxelPrimitives.ts';

export { AssetRegistry, createDefaultAssetRegistry, defaultAssetRegistry } from './assets/AssetRegistry.ts';
export { SHARED_BUILDING_FOOTPRINT, SHARED_ENTRANCE_ANCHOR } from './assets/types.ts';
export type { BuildingAssetDefinition, BuildingBuildResult, BuildingFootprint, LocalAnchor3D } from './assets/types.ts';

const VERTEX_LABEL_CLEARANCE_Y = 0.72;
export const BUILDING_HIGHLIGHT_HEIGHT_RATIO = 0.5;
const DEFAULT_BUILDING_HEIGHT = 2.4;

/**
 * Create a complete procedural voxel building + single floating vertex label badge for `vertex`.
 * Pure renderer consumer: reads only `vertex.id`, `vertex.label`, `vertex.position`, and `vertex.buildingStyleId`.
 * Optional transient `orientation` rotates only the building architecture, keeping the floating label upright.
 */
export function createBuildingGroup(
  vertex: Vertex,
  registry: AssetRegistry = defaultAssetRegistry,
  orientation: DiscreteOrientation = vertex.orientation ?? 0,
  scale = PRODUCTION_BUILDING_SCALE,
): THREE.Group {
  const root = new THREE.Group();
  root.name = `vertex_${vertex.id}`;
  root.position.set(vertex.position.x, 0, vertex.position.y);

  const built = registry.buildBuilding(vertex.buildingStyleId);
  const scaledRoofTopY = built.roofTopY * scale;
  const buildingData = {
    selectableKind: 'building',
    vertexId: vertex.id,
    roofTopY: scaledRoofTopY,
  };
  root.userData = buildingData;

  built.group.scale.setScalar(scale);
  built.group.rotation.y = THREE.MathUtils.degToRad(orientation);
  built.group.traverse((obj) => {
    obj.userData = { ...obj.userData, ...buildingData };
  });
  root.add(built.group);

  const labelSprite = createVertexLabelSprite(vertex.label);
  labelSprite.position.set(0, scaledRoofTopY + VERTEX_LABEL_CLEARANCE_Y, 0);
  labelSprite.userData = { ...labelSprite.userData, ...buildingData };
  root.add(labelSprite);

  return root;
}

/**
 * Create a thin, restrained mid-height perimeter selection indicator (~50% of building height)
 * aligned with the building's rotated footprint without recoloring building architecture.
 */
export function createBuildingHighlightRing(
  vertex: Vertex,
  colorHex: number,
  buildingHeight = DEFAULT_BUILDING_HEIGHT * PRODUCTION_BUILDING_SCALE,
  opacity = 0.9,
  scale = PRODUCTION_BUILDING_SCALE,
): THREE.Group {
  const midHeightY = buildingHeight * BUILDING_HIGHLIGHT_HEIGHT_RATIO;
  const group = new THREE.Group();
  group.name = `building_highlight_${vertex.id}`;
  group.position.set(vertex.position.x, midHeightY, vertex.position.y);
  group.rotation.y = THREE.MathUtils.degToRad(vertex.orientation ?? 0);
  group.userData = {
    vertexId: vertex.id,
    buildingHeight,
    midHeightY,
  };

  const half = 1.62 * scale;
  const thick = 0.08;
  const h = 0.06;
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
  });

  const north = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + thick, h, thick), mat);
  north.position.set(0, 0, -half);
  const south = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + thick, h, thick), mat);
  south.position.set(0, 0, half);
  const east = new THREE.Mesh(new THREE.BoxGeometry(thick, h, half * 2 - thick), mat);
  east.position.set(half, 0, 0);
  const west = new THREE.Mesh(new THREE.BoxGeometry(thick, h, half * 2 - thick), mat);
  west.position.set(-half, 0, 0);

  group.add(north, south, east, west);
  return group;
}
