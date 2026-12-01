import * as THREE from 'three';
import {
  DEFAULT_TERRAIN_DIMENSIONS,
  RENDERER_PALETTE,
  VOXEL_MATERIAL_DEFAULTS,
  type TerrainDimensions,
} from './config.ts';
import { addBox } from './assets/voxelPrimitives.ts';

const P = RENDERER_PALETTE;
const FOLIAGE_OPTS = { roughness: VOXEL_MATERIAL_DEFAULTS.foliageRoughness, castShadow: true, receiveShadow: true } as const;

/**
 * Build the flat miniature diorama platform:
 * - Wood-toned diorama bevel rim
 * - Distinct greener outer border strip (`#8FA654`)
 * - Lighter warm sage-beige central buildable plot (`#C7CC8A`)
 */
export function createTerrainGroup(
  dims: TerrainDimensions = DEFAULT_TERRAIN_DIMENSIONS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'diorama_terrain';

  const borderW = dims.buildableWidth + dims.borderWidth * 2;
  const borderD = dims.buildableDepth + dims.borderWidth * 2;
  const rimW = borderW + dims.rimThickness * 2;
  const rimD = borderD + dims.rimThickness * 2;

  // Wood-toned diorama board rim
  addBox(group, rimW, 0.72, rimD, 0, -0.46, 0, P.terrainRim, {
    name: 'terrain_rim',
    roughness: 0.9,
    castShadow: false,
    receiveShadow: true,
  });

  // Richer green perimeter grass strip (top surface at y = 0.0)
  addBox(group, borderW, 0.16, borderD, 0, -0.08, 0, P.terrainBorder, {
    name: 'terrain_border',
    roughness: 0.92,
    castShadow: false,
    receiveShadow: true,
  });

  // Lighter warm central buildable plot (top surface at y = 0.02)
  addBox(group, dims.buildableWidth, 0.18, dims.buildableDepth, 0, -0.07, 0, P.terrainGround, {
    name: 'terrain_buildable',
    roughness: 0.95,
    castShadow: false,
    receiveShadow: true,
  });

  return group;
}

/**
 * Create a toggleable faint placement grid lying on top of the central buildable plot.
 * Does not cast/receive shadows or affect placement.
 */
export function createTerrainGrid(
  dims: TerrainDimensions = DEFAULT_TERRAIN_DIMENSIONS,
  step = 1,
): THREE.LineSegments {
  const halfW = dims.buildableWidth / 2;
  const halfD = dims.buildableDepth / 2;
  const y = 0.026;
  const positions: number[] = [];

  for (let x = -halfW; x <= halfW + 1e-6; x += step) {
    positions.push(x, y, -halfD, x, y, halfD);
  }
  for (let z = -halfD; z <= halfD + 1e-6; z += step) {
    positions.push(-halfW, y, z, halfW, y, z);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

  const material = new THREE.LineBasicMaterial({
    color: P.terrainGrid,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });

  const grid = new THREE.LineSegments(geometry, material);
  grid.name = 'terrain_grid';
  grid.renderOrder = 1;
  return grid;
}

interface VoxelTreeSpec {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly trunkHeight: number;
  readonly toneShift: 0 | 1 | 2;
}

const LEAF_TONES: readonly [number, number, number] = [
  P.foliageMid,
  P.foliageDark,
  P.foliageLight,
];

/**
 * Chunky stacked-box voxel tree (4-layer rounded ball canopy + brown trunk).
 * Max horizontal half-extent is `0.84 * scale`, keeping trees safely inside the border strip.
 */
function addVoxelTree(parent: THREE.Group, spec: VoxelTreeSpec): void {
  const tree = new THREE.Group();
  tree.name = 'perimeter_tree';
  tree.position.set(spec.x, 0, spec.z);
  parent.add(tree);

  const s = spec.scale;
  const th = spec.trunkHeight;
  const c0 = LEAF_TONES[spec.toneShift]!;
  const c1 = LEAF_TONES[(spec.toneShift + 1) % 3]!;
  const c2 = LEAF_TONES[(spec.toneShift + 2) % 3]!;

  // Short brown trunk
  addBox(tree, 0.34 * s, th, 0.34 * s, 0, th / 2, 0, P.trunkWood, {
    roughness: 0.9,
    castShadow: true,
    receiveShadow: true,
  });

  // 5 stacked chunky box layers forming a rounded voxel ball canopy
  const baseY = th;
  addBox(tree, 1.18 * s, 0.34 * s, 1.14 * s, 0, baseY + 0.12 * s, 0, c1, FOLIAGE_OPTS);
  addBox(tree, 1.52 * s, 0.44 * s, 1.48 * s, 0.03 * s, baseY + 0.46 * s, -0.02 * s, c0, FOLIAGE_OPTS);
  addBox(tree, 1.44 * s, 0.42 * s, 1.54 * s, -0.03 * s, baseY + 0.84 * s, 0.02 * s, c2, FOLIAGE_OPTS);
  addBox(tree, 1.08 * s, 0.34 * s, 1.06 * s, 0.02 * s, baseY + 1.18 * s, 0, c0, FOLIAGE_OPTS);
  addBox(tree, 0.66 * s, 0.24 * s, 0.66 * s, 0, baseY + 1.44 * s, 0, c2, FOLIAGE_OPTS);
}

/** Smaller stacked-box voxel bush / shrub for border clusters. */
function addVoxelBush(
  parent: THREE.Group,
  x: number,
  z: number,
  scale = 1,
  withFlowers = false,
): void {
  const bush = new THREE.Group();
  bush.name = 'perimeter_bush';
  bush.position.set(x, 0, z);
  parent.add(bush);

  addBox(bush, 0.68 * scale, 0.32 * scale, 0.64 * scale, 0, 0.16 * scale, 0, P.foliageDark, FOLIAGE_OPTS);
  addBox(bush, 0.52 * scale, 0.26 * scale, 0.54 * scale, 0.04 * scale, 0.4 * scale, -0.02 * scale, P.foliageMid, FOLIAGE_OPTS);
  addBox(bush, 0.3 * scale, 0.16 * scale, 0.3 * scale, -0.03 * scale, 0.58 * scale, 0.02 * scale, P.foliageLight, FOLIAGE_OPTS);

  if (withFlowers) {
    addBox(bush, 0.11 * scale, 0.1 * scale, 0.11 * scale, 0.16 * scale, 0.54 * scale, 0.14 * scale, P.flowerPink, {
      castShadow: false,
      roughness: 0.85,
    });
    addBox(bush, 0.1 * scale, 0.1 * scale, 0.1 * scale, -0.14 * scale, 0.52 * scale, -0.1 * scale, P.flowerYellow, {
      castShadow: false,
      roughness: 0.85,
    });
  }
}

/** Low 2-layer rectangular voxel hedge strip (matching bottom-right reference hedges). */
function addVoxelHedge(
  parent: THREE.Group,
  x: number,
  z: number,
  width: number,
  depth: number,
  height = 0.56,
): void {
  const hedge = new THREE.Group();
  hedge.name = 'perimeter_hedge';
  hedge.position.set(x, 0, z);
  parent.add(hedge);

  addBox(hedge, width, height * 0.62, depth, 0, height * 0.31, 0, P.hedgeBase, FOLIAGE_OPTS);
  addBox(
    hedge,
    Math.max(width - 0.08, 0.2),
    height * 0.42,
    Math.max(depth - 0.08, 0.2),
    0,
    height * 0.79,
    0,
    P.hedgeTop,
    FOLIAGE_OPTS,
  );
}

/**
 * Rectangular raised wooden flower planter topped with colorful voxel flower boxes
 * (pink, purple, white, yellow) matching the left/bottom-left perimeter in the reference.
 */
function addFlowerBed(
  parent: THREE.Group,
  x: number,
  z: number,
  width: number,
  depth: number,
): void {
  const bed = new THREE.Group();
  bed.name = 'perimeter_flower_bed';
  bed.position.set(x, 0, z);
  parent.add(bed);

  // Raised wooden planter box + dark soil interior
  addBox(bed, width, 0.22, depth, 0, 0.11, 0, P.planterWood, {
    roughness: 0.9,
    castShadow: true,
    receiveShadow: true,
  });
  addBox(bed, width - 0.16, 0.08, depth - 0.16, 0, 0.2, 0, P.planterSoil, {
    roughness: 0.95,
    castShadow: false,
    receiveShadow: true,
  });

  // Deterministic grid of green foliage tufts and colorful flower voxel boxes
  const flowerColors = [P.flowerPink, P.flowerPurple, P.flowerWhite, P.flowerYellow];
  const cols = Math.max(2, Math.floor((width - 0.24) / 0.24));
  const rows = Math.max(2, Math.floor((depth - 0.24) / 0.24));
  const startX = -((cols - 1) * 0.22) / 2;
  const startZ = -((rows - 1) * 0.22) / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const fx = startX + c * 0.22 + ((idx % 3) - 1) * 0.025;
      const fz = startZ + r * 0.22 + (((idx + 1) % 3) - 1) * 0.025;
      // Small foliage tuft
      addBox(bed, 0.16, 0.12, 0.16, fx, 0.29, fz, idx % 2 === 0 ? P.foliageMid : P.foliageDark, {
        roughness: 0.9,
        castShadow: false,
      });
      // Flower blossom box on top
      if (idx % 3 !== 2) {
        const flowerColor = flowerColors[idx % flowerColors.length]!;
        addBox(bed, 0.11, 0.1, 0.11, fx, 0.38, fz, flowerColor, {
          roughness: 0.85,
          castShadow: false,
        });
      }
    }
  }
}

/** Sparse small gray/brown voxel rock cluster on the outer border strip. */
function addVoxelRock(parent: THREE.Group, x: number, z: number, scale = 1): void {
  const rock = new THREE.Group();
  rock.name = 'perimeter_rock';
  rock.position.set(x, 0, z);
  parent.add(rock);

  addBox(rock, 0.42 * scale, 0.22 * scale, 0.36 * scale, 0, 0.11 * scale, 0, P.rockLight, {
    roughness: 0.92,
  });
  addBox(rock, 0.26 * scale, 0.16 * scale, 0.24 * scale, 0.12 * scale, 0.24 * scale, -0.04 * scale, P.rockDark, {
    roughness: 0.92,
  });
}

/**
 * Construct all perimeter-only voxel foliage (trees, bushes, hedges, flower beds, rocks)
 * once into a dedicated `perimeter_foliage` group.
 * Every element is strictly constrained to the outer green border strip with zero overlap
 * or canopy overhang onto the central buildable plot.
 */
export function createPerimeterFoliageGroup(
  dims: TerrainDimensions = DEFAULT_TERRAIN_DIMENSIONS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'perimeter_foliage';

  const halfX = dims.buildableWidth / 2;
  const halfZ = dims.buildableDepth / 2;
  const midStrip = dims.borderWidth * 0.54; // ~1.30 units outside buildable edge

  const leftX = -(halfX + midStrip);
  const rightX = halfX + midStrip;
  const topZ = -(halfZ + midStrip);
  const bottomZ = halfZ + midStrip;

  // --- LEFT EDGE & TOP-LEFT / BOTTOM-LEFT CORNERS (matching reference) ---
  // Top-left corner: large tree + small bush + horizontal raised flower bed
  addVoxelTree(group, { x: leftX - 0.1, z: topZ + 0.15, scale: 1.05, trunkHeight: 0.95, toneShift: 0 });
  addVoxelBush(group, leftX + 0.05, -halfZ + 0.9, 0.85, true);
  addFlowerBed(group, -halfX + 1.55, topZ + 0.1, 1.9, 0.95);

  // Mid-left edge: medium-large tree + long vertical flower bed + small bush
  addVoxelTree(group, { x: leftX - 0.05, z: -0.9, scale: 0.96, trunkHeight: 0.85, toneShift: 1 });
  addFlowerBed(group, leftX + 0.05, 1.95, 1.0, 2.2);
  addVoxelBush(group, leftX - 0.25, 3.65, 0.72, false);

  // Bottom-left corner: medium-large tree + raised flower bed + small flower bush
  addVoxelTree(group, { x: leftX - 0.08, z: bottomZ - 0.65, scale: 1.0, trunkHeight: 0.9, toneShift: 2 });
  addFlowerBed(group, -halfX + 1.75, bottomZ - 0.05, 2.0, 0.95);
  addVoxelBush(group, -halfX + 0.2, bottomZ + 0.15, 0.65, true);

  // --- RIGHT EDGE & CORNERS (matching reference) ---
  // Upper-right tree cluster near the brick apartment + short hedge + bushes
  addVoxelTree(group, { x: rightX + 0.05, z: -halfZ + 0.5, scale: 1.04, trunkHeight: 0.92, toneShift: 2 });
  addVoxelTree(group, { x: rightX + 0.12, z: -halfZ + 2.55, scale: 0.84, trunkHeight: 0.72, toneShift: 0 });
  addVoxelHedge(group, rightX - 0.15, -halfZ + 1.55, 0.52, 1.5, 0.48);
  addVoxelBush(group, rightX - 0.05, -halfZ + 4.1, 0.82, true);
  addVoxelBush(group, halfX - 1.2, topZ + 0.15, 0.75, false);

  // Mid-right sparse accent bush & small rock
  addVoxelBush(group, rightX + 0.1, 1.6, 0.72, false);
  addVoxelRock(group, rightX - 0.05, 3.1, 0.9);

  // Bottom-right corner: crisp L-shaped low box hedges (matching reference!)
  addVoxelHedge(group, halfX - 1.15, bottomZ + 0.05, 3.0, 0.56, 0.56);
  addVoxelHedge(group, rightX - 0.05, halfZ - 0.25, 0.56, 2.6, 0.56);

  // Sparse top-edge & bottom-edge rocks/bushes so perimeter feels balanced without clutter
  addVoxelRock(group, -2.4, topZ + 0.1, 0.85);
  addVoxelBush(group, 3.6, topZ + 0.12, 0.68, true);
  addVoxelRock(group, -3.5, bottomZ + 0.12, 0.78);

  return group;
}
