import * as THREE from 'three';
import type { Vertex } from '../core/graph/index.ts';
import type { DiscreteOrientation } from '../core/routing/index.ts';
import { AssetRegistry, defaultAssetRegistry } from './assets/AssetRegistry.ts';
import { createVertexLabelSprite } from './assets/voxelPrimitives.ts';

export { AssetRegistry, createDefaultAssetRegistry, defaultAssetRegistry } from './assets/AssetRegistry.ts';
export { SHARED_BUILDING_FOOTPRINT, SHARED_ENTRANCE_ANCHOR } from './assets/types.ts';
export type { BuildingAssetDefinition, BuildingBuildResult, BuildingFootprint, LocalAnchor3D } from './assets/types.ts';

const VERTEX_LABEL_CLEARANCE_Y = 0.72;

/**
 * Create a complete procedural voxel building + single floating vertex label badge for `vertex`.
 * Pure renderer consumer: reads only `vertex.id`, `vertex.label`, `vertex.position`, and `vertex.buildingStyleId`.
 * Optional transient `orientation` rotates only the building architecture, keeping the floating label upright.
 */
export function createBuildingGroup(
  vertex: Vertex,
  registry: AssetRegistry = defaultAssetRegistry,
  orientation: DiscreteOrientation = vertex.orientation ?? 0,
): THREE.Group {
  const root = new THREE.Group();
  root.name = `vertex_${vertex.id}`;
  root.position.set(vertex.position.x, 0, vertex.position.y);

  const built = registry.buildBuilding(vertex.buildingStyleId);
  built.group.rotation.y = THREE.MathUtils.degToRad(orientation);
  root.add(built.group);

  const labelSprite = createVertexLabelSprite(vertex.label);
  labelSprite.position.set(0, built.roofTopY + VERTEX_LABEL_CLEARANCE_Y, 0);
  root.add(labelSprite);

  return root;
}
