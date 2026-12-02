import type * as THREE from 'three';
import { BUILDING_HALF_FOOTPRINT } from '../../core/routing/index.ts';

export interface LocalAnchor3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface BuildingFootprint {
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly width: number;
  readonly depth: number;
}

/** Exact shared 2D ground footprint obeyed by every procedural building style. */
export const SHARED_BUILDING_FOOTPRINT: BuildingFootprint = {
  halfWidth: BUILDING_HALF_FOOTPRINT,
  halfDepth: BUILDING_HALF_FOOTPRINT,
  width: BUILDING_HALF_FOOTPRINT * 2,
  depth: BUILDING_HALF_FOOTPRINT * 2,
} as const;

/** Exact shared front-face road entrance anchor in building-local coordinates. */
export const SHARED_ENTRANCE_ANCHOR: LocalAnchor3D = {
  x: 0,
  y: 0,
  z: BUILDING_HALF_FOOTPRINT,
} as const;

/** Exact shared outward front-face normal (+Z) for perpendicular road entry/exit. */
export const SHARED_ENTRANCE_NORMAL: LocalAnchor3D = {
  x: 0,
  y: 0,
  z: 1,
} as const;

export interface BuildingBuildResult {
  readonly group: THREE.Group;
  readonly roofTopY: number;
  readonly footprint: BuildingFootprint;
  readonly entranceAnchor: LocalAnchor3D;
  readonly entranceNormal?: LocalAnchor3D;
}

export type BuildingBuilder = () => BuildingBuildResult;

export interface BuildingAssetDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly footprint: BuildingFootprint;
  readonly entranceAnchor: LocalAnchor3D;
  readonly build: BuildingBuilder;
}
