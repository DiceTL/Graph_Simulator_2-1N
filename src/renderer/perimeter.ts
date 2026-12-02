import * as THREE from 'three';
import {
  DEFAULT_TERRAIN_DIMENSIONS,
  RENDERER_PALETTE,
  VOXEL_MATERIAL_DEFAULTS,
  type TerrainDimensions,
} from './config.ts';
import {
  addBox,
  createBatchedOutlineSegments,
  createOutlineCollector,
} from './assets/voxelPrimitives.ts';

const P = RENDERER_PALETTE;
const FOLIAGE_OPTS = { roughness: VOXEL_MATERIAL_DEFAULTS.foliageRoughness, castShadow: true, receiveShadow: true } as const;

/**
 * Build the flat miniature diorama platform:
 * - Wood-toned diorama bevel rim (outlined)
 * - Distinct greener outer border strip (`#8FA654`)
 * - Lighter warm sage-beige central buildable plot (`#C7CC8A`, outlined)
 */
export function createTerrainGroup(
  dims: TerrainDimensions = DEFAULT_TERRAIN_DIMENSIONS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'diorama_terrain';
  const outlines = createOutlineCollector();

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
    outline: true,
    outlineCollector: outlines,
  });

  // Richer green perimeter grass strip (top surface at y = 0.0)
  addBox(group, borderW, 0.16, borderD, 0, -0.08, 0, P.terrainBorder, {
    name: 'terrain_border',
    roughness: 0.92,
    castShadow: false,
    receiveShadow: true,
    outline: true,
    outlineCollector: outlines,
  });

  // Lighter warm central buildable plot (top surface at y = 0.02)
  addBox(group, dims.buildableWidth, 0.18, dims.buildableDepth, 0, -0.07, 0, P.terrainGround, {
    name: 'terrain_buildable',
    roughness: 0.95,
    castShadow: false,
    receiveShadow: true,
    outline: true,
    outlineCollector: outlines,
  });

  const terrainLines = createBatchedOutlineSegments(outlines, 'terrain_outlines');
  if (terrainLines) {
    group.add(terrainLines);
  }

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
 * Chunky stacked-box voxel tree (5-layer irregular rounded canopy + brown trunk).
 * Max horizontal half-extent is `0.75 * scale`, keeping trees safely inside the narrow border strip.
 */
function addVoxelTree(parent: THREE.Group, outlines: number[], spec: VoxelTreeSpec): void {
  const tree = new THREE.Group();
  tree.name = 'perimeter_tree';
  tree.position.set(spec.x, 0, spec.z);
  parent.add(tree);

  const s = spec.scale;
  const th = spec.trunkHeight;
  const c0 = LEAF_TONES[spec.toneShift]!;
  const c1 = LEAF_TONES[(spec.toneShift + 1) % 3]!;
  const c2 = LEAF_TONES[(spec.toneShift + 2) % 3]!;

  // Short brown trunk (offset into group-local outlines by adding spec.x/spec.z manually via helper)
  const addLocalBox = (
    w: number,
    h: number,
    d: number,
    lx: number,
    ly: number,
    lz: number,
    color: number,
    outline: boolean,
    opts = FOLIAGE_OPTS,
  ) => {
    addBox(tree, w, h, d, lx, ly, lz, color, opts);
    if (outline) {
      const geo = new THREE.BoxGeometry(w, h, d);
      const edges = new THREE.EdgesGeometry(geo, 30);
      const pos = edges.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        outlines.push(pos.getX(i) + spec.x + lx, pos.getY(i) + ly, pos.getZ(i) + spec.z + lz);
      }
      edges.dispose();
      geo.dispose();
    }
  };

  addLocalBox(0.32 * s, th, 0.32 * s, 0, th / 2, 0, P.trunkWood, true, {
    roughness: 0.9,
    castShadow: true,
    receiveShadow: true,
  });

  // 5 stacked chunky box layers forming an irregular voxel canopy
  const baseY = th;
  addLocalBox(1.12 * s, 0.32 * s, 1.08 * s, 0, baseY + 0.12 * s, 0, c1, false);
  addLocalBox(1.44 * s, 0.42 * s, 1.4 * s, 0.03 * s, baseY + 0.45 * s, -0.02 * s, c0, true);
  addLocalBox(1.36 * s, 0.4 * s, 1.44 * s, -0.03 * s, baseY + 0.82 * s, 0.02 * s, c2, true);
  addLocalBox(1.02 * s, 0.32 * s, 1.0 * s, 0.02 * s, baseY + 1.14 * s, 0, c0, true);
  addLocalBox(0.62 * s, 0.22 * s, 0.62 * s, 0, baseY + 1.38 * s, 0, c2, true);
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

  addBox(bush, 0.64 * scale, 0.3 * scale, 0.6 * scale, 0, 0.15 * scale, 0, P.foliageDark, FOLIAGE_OPTS);
  addBox(bush, 0.48 * scale, 0.24 * scale, 0.5 * scale, 0.04 * scale, 0.38 * scale, -0.02 * scale, P.foliageMid, FOLIAGE_OPTS);
  addBox(bush, 0.28 * scale, 0.15 * scale, 0.28 * scale, -0.03 * scale, 0.54 * scale, 0.02 * scale, P.foliageLight, FOLIAGE_OPTS);

  if (withFlowers) {
    addBox(bush, 0.1 * scale, 0.09 * scale, 0.1 * scale, 0.15 * scale, 0.5 * scale, 0.12 * scale, P.flowerPink, {
      castShadow: false,
      roughness: 0.85,
    });
    addBox(bush, 0.09 * scale, 0.09 * scale, 0.09 * scale, -0.13 * scale, 0.48 * scale, -0.09 * scale, P.flowerYellow, {
      castShadow: false,
      roughness: 0.85,
    });
  }
}

/** Low 2-layer rectangular voxel hedge strip (matching bottom-right reference hedges). */
function addVoxelHedge(
  parent: THREE.Group,
  outlines: number[],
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
  // Crisp outer outline on hedge body
  const geo = new THREE.BoxGeometry(width, height * 0.62, depth);
  const edges = new THREE.EdgesGeometry(geo, 30);
  const pos = edges.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    outlines.push(pos.getX(i) + x, pos.getY(i) + height * 0.31, pos.getZ(i) + z);
  }
  edges.dispose();
  geo.dispose();
}

/**
 * Rectangular raised wooden flower planter topped with colorful voxel flower boxes
 * (pink, purple, white, yellow) matching the left/bottom-left perimeter in the reference.
 */
function addFlowerBed(
  parent: THREE.Group,
  outlines: number[],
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
  const geo = new THREE.BoxGeometry(width, 0.22, depth);
  const edges = new THREE.EdgesGeometry(geo, 30);
  const pos = edges.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    outlines.push(pos.getX(i) + x, pos.getY(i) + 0.11, pos.getZ(i) + z);
  }
  edges.dispose();
  geo.dispose();

  addBox(bed, width - 0.14, 0.08, depth - 0.14, 0, 0.2, 0, P.planterSoil, {
    roughness: 0.95,
    castShadow: false,
    receiveShadow: true,
  });

  // Deterministic grid of green foliage tufts and colorful flower voxel boxes
  const flowerColors = [P.flowerPink, P.flowerPurple, P.flowerWhite, P.flowerYellow];
  const cols = Math.max(2, Math.floor((width - 0.22) / 0.24));
  const rows = Math.max(2, Math.floor((depth - 0.22) / 0.24));
  const startX = -((cols - 1) * 0.22) / 2;
  const startZ = -((rows - 1) * 0.22) / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const fx = startX + c * 0.22 + ((idx % 3) - 1) * 0.02;
      const fz = startZ + r * 0.22 + (((idx + 1) % 3) - 1) * 0.02;
      addBox(bed, 0.15, 0.12, 0.15, fx, 0.29, fz, idx % 2 === 0 ? P.foliageMid : P.foliageDark, {
        roughness: 0.9,
        castShadow: false,
      });
      if (idx % 3 !== 2) {
        const flowerColor = flowerColors[idx % flowerColors.length]!;
        addBox(bed, 0.1, 0.09, 0.1, fx, 0.38, fz, flowerColor, {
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

  addBox(rock, 0.4 * scale, 0.2 * scale, 0.34 * scale, 0, 0.1 * scale, 0, P.rockLight, {
    roughness: 0.92,
  });
  addBox(rock, 0.24 * scale, 0.15 * scale, 0.22 * scale, 0.11 * scale, 0.22 * scale, -0.04 * scale, P.rockDark, {
    roughness: 0.92,
  });
}

/**
 * Construct all perimeter-only voxel foliage (trees, bushes, hedges, flower beds, rocks)
 * once into a dedicated `perimeter_foliage` group.
 * Every element is strictly constrained to the narrower outer green border strip with zero overlap
 * or canopy overhang onto the central buildable plot.
 */
export function createPerimeterFoliageGroup(
  dims: TerrainDimensions = DEFAULT_TERRAIN_DIMENSIONS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'perimeter_foliage';
  const outlines = createOutlineCollector();

  const halfX = dims.buildableWidth / 2;
  const halfZ = dims.buildableDepth / 2;
  const midStrip = dims.borderWidth * 0.52;

  const leftX = -(halfX + midStrip);
  const rightX = halfX + midStrip;
  const topZ = -(halfZ + midStrip);
  const bottomZ = halfZ + midStrip;

  // --- LEFT EDGE & TOP-LEFT / BOTTOM-LEFT CORNERS (matching reference) ---
  addVoxelTree(group, outlines, { x: leftX, z: topZ + 0.15, scale: 1.0, trunkHeight: 0.9, toneShift: 0 });
  addVoxelBush(group, leftX, -halfZ + 1.4, 0.82, true);
  addFlowerBed(group, outlines, -halfX + 2.2, topZ, 2.2, 0.9);

  // Mid-left edge: medium-large tree + vertical flower bed + small bush
  addVoxelTree(group, outlines, { x: leftX, z: -1.6, scale: 0.94, trunkHeight: 0.84, toneShift: 1 });
  addFlowerBed(group, outlines, leftX, 2.4, 0.9, 2.4);
  addVoxelBush(group, leftX - 0.1, 4.6, 0.72, false);

  // Bottom-left corner: tree + raised flower bed + small flower bush
  addVoxelTree(group, outlines, { x: leftX, z: bottomZ - 0.65, scale: 0.98, trunkHeight: 0.88, toneShift: 2 });
  addFlowerBed(group, outlines, -halfX + 2.4, bottomZ, 2.3, 0.9);
  addVoxelBush(group, -halfX + 0.4, bottomZ + 0.05, 0.65, true);

  // --- RIGHT EDGE & CORNERS (matching reference) ---
  addVoxelTree(group, outlines, { x: rightX, z: -halfZ + 0.8, scale: 1.0, trunkHeight: 0.9, toneShift: 2 });
  addVoxelTree(group, outlines, { x: rightX, z: -halfZ + 3.2, scale: 0.84, trunkHeight: 0.74, toneShift: 0 });
  addVoxelHedge(group, outlines, rightX, -halfZ + 2.0, 0.5, 1.35, 0.48);
  addVoxelBush(group, rightX, -halfZ + 5.2, 0.8, true);
  addVoxelBush(group, halfX - 1.8, topZ, 0.74, false);

  // Mid-right sparse accent bush & small rock
  addVoxelBush(group, rightX, 1.8, 0.72, false);
  addVoxelRock(group, rightX, 3.6, 0.9);

  // Bottom-right corner: crisp L-shaped low box hedges (matching reference!)
  addVoxelHedge(group, outlines, halfX - 1.8, bottomZ, 3.6, 0.54, 0.56);
  addVoxelHedge(group, outlines, rightX, halfZ - 0.8, 0.54, 3.0, 0.56);

  // Sparse top-edge & bottom-edge rocks/bushes so the wider perimeter stays balanced without clutter
  addVoxelRock(group, -4.5, topZ, 0.85);
  addVoxelBush(group, 5.2, topZ, 0.68, true);
  addVoxelRock(group, -5.2, bottomZ, 0.8);
  addVoxelBush(group, 4.4, bottomZ, 0.66, false);

  const foliageLines = createBatchedOutlineSegments(outlines, 'perimeter_outlines');
  if (foliageLines) {
    group.add(foliageLines);
  }

  return group;
}
