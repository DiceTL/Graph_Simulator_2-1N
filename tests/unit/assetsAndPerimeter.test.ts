import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  pickNextBuildingStyleId,
  STARTER_BUILDING_STYLE_IDS,
} from '../../src/core/graph/index.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  computePlacementCapacity,
  DEFAULT_BUILDABLE_AREA,
  findNextAvailablePlacementSlot,
  isPositionWithinBuildableArea,
} from '../../src/core/routing/index.ts';
import {
  createDefaultAssetRegistry,
  SHARED_BUILDING_FOOTPRINT,
  SHARED_ENTRANCE_ANCHOR,
} from '../../src/renderer/buildings.ts';
import {
  appendMergedBoxAssemblyOutlines,
  SHARED_OUTLINE_MATERIAL,
} from '../../src/renderer/assets/voxelPrimitives.ts';
import { DEFAULT_TERRAIN_DIMENSIONS } from '../../src/renderer/config.ts';
import {
  createPerimeterFoliageGroup,
  createTerrainGrid,
  createTerrainGroup,
} from '../../src/renderer/perimeter.ts';
import { createStarterGraph, useGraphStore } from '../../src/state/useGraphStore.ts';

describe('T1.1 Building Style IDs & Non-Repeating Assignment', () => {
  it('locks the 6 required starter buildingStyleId values', () => {
    expect(STARTER_BUILDING_STYLE_IDS).toEqual([
      'cottage_terracotta',
      'timber_house',
      'stepped_townhouse',
      'bakery_shop',
      'brick_apartment',
      'clock_hall',
    ]);
  });

  it('never immediately repeats the previous building style when alternatives exist', () => {
    let prev: string | null = null;
    const seen: string[] = [];
    for (let i = 0; i < 18; i++) {
      const next = pickNextBuildingStyleId(prev, STARTER_BUILDING_STYLE_IDS);
      if (prev !== null) {
        expect(next).not.toBe(prev);
      }
      seen.push(next);
      prev = next;
    }
    expect(new Set(seen).size).toBe(6);
  });

  it('persists all 6 starter buildingStyleIds in the starter town and avoids immediate repeats on add', () => {
    const starter = createStarterGraph();
    expect(starter.vertices.map((v) => v.buildingStyleId)).toEqual([...STARTER_BUILDING_STYLE_IDS]);

    useGraphStore.getState().resetStarterTown();
    const before = useGraphStore.getState().lastAssignedStyleId;
    useGraphStore.getState().addBuilding({ x: -3.5, y: 0 });
    const afterFirst = useGraphStore.getState().graph.vertices.at(-1)?.buildingStyleId;
    expect(afterFirst).toBeDefined();
    expect(afterFirst).not.toBe(before);

    useGraphStore.getState().addBuilding({ x: 3.5, y: 0 });
    const afterSecond = useGraphStore.getState().graph.vertices.at(-1)?.buildingStyleId;
    expect(afterSecond).toBeDefined();
    expect(afterSecond).not.toBe(afterFirst);
  });
});

describe('T1.1 AssetRegistry & 6 Procedural Voxel Buildings', () => {
  it('registers all 6 styles with identical shared footprint and front entrance anchor', () => {
    const registry = createDefaultAssetRegistry();
    expect(registry.listBuildingStyleIds()).toEqual([...STARTER_BUILDING_STYLE_IDS]);

    const roofHeights: number[] = [];

    for (const styleId of STARTER_BUILDING_STYLE_IDS) {
      const def = registry.getBuilding(styleId);
      expect(def).toBeDefined();
      expect(def?.footprint).toEqual(SHARED_BUILDING_FOOTPRINT);
      expect(def?.entranceAnchor).toEqual(SHARED_ENTRANCE_ANCHOR);
      expect(def?.entranceAnchor).toEqual({ x: 0, y: 0, z: BUILDING_HALF_FOOTPRINT });

      const built = registry.buildBuilding(styleId);
      expect(built.footprint).toEqual(SHARED_BUILDING_FOOTPRINT);
      expect(built.entranceAnchor).toEqual(SHARED_ENTRANCE_ANCHOR);

      let meshCount = 0;
      let hasPlinth = false;

      built.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(built.group);

      built.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          meshCount += 1;
          expect(obj.geometry).toBeInstanceOf(THREE.BoxGeometry);
          expect(obj.material).toBeInstanceOf(THREE.MeshStandardMaterial);
          const mat = obj.material as THREE.MeshStandardMaterial;
          expect(mat.map).toBeNull();
          if (obj.name === 'foundation_plinth') {
            hasPlinth = true;
            const plinthBox = new THREE.Box3().setFromObject(obj);
            expect(plinthBox.max.x - plinthBox.min.x).toBeCloseTo(BUILDING_HALF_FOOTPRINT * 2, 4);
            expect(plinthBox.max.z - plinthBox.min.z).toBeCloseTo(BUILDING_HALF_FOOTPRINT * 2, 4);
          }
        }
      });

      expect(meshCount).toBeGreaterThan(8);
      expect(hasPlinth).toBe(true);
      // Every building stays within the shared logical footprint
      expect(box.min.x).toBeGreaterThanOrEqual(-BUILDING_HALF_FOOTPRINT - 0.05);
      expect(box.max.x).toBeLessThanOrEqual(BUILDING_HALF_FOOTPRINT + 0.05);
      expect(box.min.z).toBeGreaterThanOrEqual(-BUILDING_HALF_FOOTPRINT - 0.05);
      expect(box.max.z).toBeLessThanOrEqual(BUILDING_HALF_FOOTPRINT + 0.05);
      // Reliable roofTopY sits at or above the highest architectural element
      expect(built.roofTopY).toBeGreaterThanOrEqual(box.max.y - 0.02);

      roofHeights.push(built.roofTopY);
    }

    // All 6 silhouettes have distinct roof heights
    expect(new Set(roofHeights.map((h) => Number(h.toFixed(2)))).size).toBe(6);
  });

  it('keeps the bakery cosmetic BAKERY sign separate from and below the rooftop label zone', () => {
    const registry = createDefaultAssetRegistry();
    const bakery = registry.buildBuilding('bakery_shop');
    const sign = bakery.group.getObjectByName('cosmetic_bakery_sign');
    expect(sign).toBeDefined();

    bakery.group.updateMatrixWorld(true);
    const signBox = new THREE.Box3().setFromObject(sign!);
    expect(signBox.max.y).toBeLessThan(bakery.roofTopY);
  });

  it('allows swapping a registered building builder via AssetRegistry', () => {
    const registry = createDefaultAssetRegistry();
    const customGroup = new THREE.Group();
    customGroup.name = 'custom_override';

    registry.registerBuilding({
      id: 'cottage_terracotta',
      displayName: 'Custom Override',
      footprint: SHARED_BUILDING_FOOTPRINT,
      entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      build: () => ({
        group: customGroup,
        roofTopY: 5,
        footprint: SHARED_BUILDING_FOOTPRINT,
        entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      }),
    });

    const built = registry.buildBuilding('cottage_terracotta');
    expect(built.group.name).toBe('custom_override');
    expect(built.roofTopY).toBe(5);
  });
});

describe('T1.1 Perimeter Terrain, Voxel Foliage & Toggleable Grid', () => {
  it('places all perimeter foliage strictly outside the central buildable plot using BoxGeometry only', () => {
    const dims = DEFAULT_TERRAIN_DIMENSIONS;
    const halfX = dims.buildableWidth / 2;
    const halfZ = dims.buildableDepth / 2;

    const foliage = createPerimeterFoliageGroup(dims);
    foliage.updateMatrixWorld(true);

    let meshCount = 0;
    const categoryNames = new Set<string>();

    foliage.traverse((obj) => {
      if (obj.name.startsWith('perimeter_')) {
        categoryNames.add(obj.name);
      }
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        expect(obj.geometry).toBeInstanceOf(THREE.BoxGeometry);
        expect(obj.material).toBeInstanceOf(THREE.MeshStandardMaterial);

        const box = new THREE.Box3().setFromObject(obj);
        const overlapsCentralPlot =
          box.max.x > -halfX && box.min.x < halfX && box.max.z > -halfZ && box.min.z < halfZ;
        expect(overlapsCentralPlot).toBe(false);
      }
    });

    expect(meshCount).toBeGreaterThan(40);
    expect(categoryNames.has('perimeter_tree')).toBe(true);
    expect(categoryNames.has('perimeter_bush')).toBe(true);
    expect(categoryNames.has('perimeter_hedge')).toBe(true);
    expect(categoryNames.has('perimeter_flower_bed')).toBe(true);
    expect(categoryNames.has('perimeter_rock')).toBe(true);
  });

  it('builds terrain layers and toggleable central terrain grid cleanly', () => {
    const terrain = createTerrainGroup(DEFAULT_TERRAIN_DIMENSIONS);
    expect(terrain.getObjectByName('terrain_rim')).toBeDefined();
    expect(terrain.getObjectByName('terrain_border')).toBeDefined();
    expect(terrain.getObjectByName('terrain_buildable')).toBeDefined();

    const grid = createTerrainGrid(DEFAULT_TERRAIN_DIMENSIONS, 1);
    expect(grid).toBeInstanceOf(THREE.LineSegments);
    expect(grid.geometry.getAttribute('position').count).toBeGreaterThan(0);
  });

  it('batches selective thin black outlines per building and preserves footprint under 90-degree Y rotations', () => {
    const registry = createDefaultAssetRegistry();

    for (const styleId of STARTER_BUILDING_STYLE_IDS) {
      const built = registry.buildBuilding(styleId);
      let meshCount = 0;
      const lineObjects: THREE.LineSegments[] = [];

      built.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) meshCount += 1;
        if (obj instanceof THREE.LineSegments) lineObjects.push(obj);
      });

      // Exactly 1 batched outline LineSegments per building using the shared black material
      expect(lineObjects).toHaveLength(1);
      const outlineObj = lineObjects[0]!;
      expect(outlineObj.material).toBe(SHARED_OUTLINE_MATERIAL);
      expect((outlineObj.material as THREE.LineBasicMaterial).color.getHex()).toBe(0x000000);

      // Connected architectural outlines: non-empty batched segments, fewer edges than naively outlining every mesh
      const segmentCount = outlineObj.geometry.getAttribute('position').count / 2;
      expect(segmentCount).toBeGreaterThanOrEqual(24);
      expect(segmentCount).toBeLessThan(meshCount * 12);

      // 360-degree rotation readiness: footprint bounds remain valid at 0°, 90°, 180°, 270°
      for (const quarter of [0, 1, 2, 3]) {
        built.group.rotation.y = (quarter * Math.PI) / 2;
        built.group.updateMatrixWorld(true);
        const rotBox = new THREE.Box3().setFromObject(built.group);
        expect(rotBox.min.x).toBeGreaterThanOrEqual(-BUILDING_HALF_FOOTPRINT - 0.05);
        expect(rotBox.max.x).toBeLessThanOrEqual(BUILDING_HALF_FOOTPRINT + 0.05);
        expect(rotBox.min.z).toBeGreaterThanOrEqual(-BUILDING_HALF_FOOTPRINT - 0.05);
        expect(rotBox.max.z).toBeLessThanOrEqual(BUILDING_HALF_FOOTPRINT + 0.05);
      }
    }
  });

  it('keeps logical buildable area, visual terrain, and usable placement capacity consistent and expanded', () => {
    expect(DEFAULT_TERRAIN_DIMENSIONS.buildableWidth).toBe(DEFAULT_BUILDABLE_AREA.width);
    expect(DEFAULT_TERRAIN_DIMENSIONS.buildableDepth).toBe(DEFAULT_BUILDABLE_AREA.depth);

    const previousCapacity = computePlacementCapacity({ width: 22, depth: 16 }, 1.4, 2.0);
    const currentCapacity = computePlacementCapacity();
    expect(currentCapacity).toBeGreaterThan(previousCapacity * 2);

    const starter = createStarterGraph();
    for (const v of starter.vertices) {
      expect(isPositionWithinBuildableArea(v.position)).toBe(true);
    }

    const nextSlot = findNextAvailablePlacementSlot(starter.vertices);
    expect(nextSlot).not.toBeNull();
    expect(isPositionWithinBuildableArea(nextSlot!)).toBe(true);
  });

  it('merges connected box assemblies into seam-free exterior outlines', () => {
    // Two flush adjacent 1x1x1 boxes sharing a coplanar wall should merge into 12 outer edges (24 vertices),
    // not 24 separate box edges (48 vertices)
    const adjacent: number[] = [];
    appendMergedBoxAssemblyOutlines(adjacent, [
      { x: -0.5, y: 0.5, z: 0, w: 1, h: 1, d: 1 },
      { x: 0.5, y: 0.5, z: 0, w: 1, h: 1, d: 1 },
    ]);
    expect(adjacent.length / 6).toBe(12);

    // Overlapping L-shaped parapet corner should eliminate duplicate corner lines (18 exterior edges, not 24)
    const corner: number[] = [];
    appendMergedBoxAssemblyOutlines(corner, [
      { x: 0, y: 0.5, z: 0, w: 2, h: 1, d: 0.4 },
      { x: -0.8, y: 0.5, z: -0.8, w: 0.4, h: 1, d: 2 },
    ]);
    expect(corner.length / 6).toBe(18);
  });
});
