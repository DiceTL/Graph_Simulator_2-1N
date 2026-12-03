import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyGraph,
  DISCRETE_ORIENTATIONS,
  STARTER_BUILDING_STYLE_IDS,
} from '../../src/core/graph/index.ts';
import {
  validateBuildingPlacement,
  type PlacementPreviewState,
} from '../../src/core/routing/index.ts';
import { createDefaultAssetRegistry } from '../../src/renderer/assets/AssetRegistry.ts';
import { SHARED_OUTLINE_MATERIAL } from '../../src/renderer/assets/voxelPrimitives.ts';
import { createBuildingGroup } from '../../src/renderer/buildings.ts';
import {
  buildPlacementPreviewGroup,
  disposePlacementPreviewGroup,
  getExpandedVisualFootprintCells,
} from '../../src/renderer/placementPreview.ts';

function collectMeshColors(root: THREE.Object3D): number[] {
  const colors: number[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
      colors.push(obj.material.color.getHex());
    }
  });
  return colors;
}

describe('T1.4b Natural-Material Building Placement Preview', () => {
  it('preserves the building model normal materials, colors, and outlines instead of applying a cyan hologram tint', () => {
    const registry = createDefaultAssetRegistry();
    const graph = createEmptyGraph();
    const styleId = STARTER_BUILDING_STYLE_IDS[0];
    const baseline = registry.buildBuilding(styleId);
    const baselineColors = collectMeshColors(baseline.group);

    const validation = validateBuildingPlacement(graph, { x: 0, y: 0 }, 45);
    const previewState: PlacementPreviewState = {
      mode: 'place',
      movingVertexId: null,
      buildingStyleId: styleId,
      snappedPosition: { x: 0, y: 0 },
      orientation: 45,
      validation,
      previewRoutes: [],
    };

    const previewGroup = buildPlacementPreviewGroup(previewState, registry);
    const modelGroup = previewGroup.getObjectByName('preview_building_model');
    expect(modelGroup).toBeDefined();
    expect(modelGroup!.rotation.y).toBeCloseTo(THREE.MathUtils.degToRad(45), 6);

    const previewColors = collectMeshColors(modelGroup!);
    expect(previewColors).toEqual(baselineColors);
    expect(previewColors.every((hex) => hex !== 0x14b8a6 && hex !== 0xd9534f)).toBe(true);

    let hasOpaqueStandardMesh = false;
    let hasVisibleOutline = false;
    modelGroup!.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        expect(obj.material.transparent).toBe(false);
        expect(obj.material.opacity).toBe(1);
        hasOpaqueStandardMesh = true;
      }
      if (obj instanceof THREE.LineSegments) {
        expect(obj.visible).toBe(true);
        hasVisibleOutline = true;
      }
    });
    expect(hasOpaqueStandardMesh).toBe(true);
    expect(hasVisibleOutline).toBe(true);

    disposePlacementPreviewGroup(previewGroup);
  });

  it('communicates valid vs invalid placement via separate footprint, outline, and entrance indicators', () => {
    const registry = createDefaultAssetRegistry();
    const graph = createEmptyGraph();
    const styleId = STARTER_BUILDING_STYLE_IDS[1];

    const validState: PlacementPreviewState = {
      mode: 'place',
      movingVertexId: null,
      buildingStyleId: styleId,
      snappedPosition: { x: 2, y: 2 },
      orientation: 90,
      validation: validateBuildingPlacement(graph, { x: 2, y: 2 }, 90),
      previewRoutes: [],
    };
    expect(validState.validation.valid).toBe(true);

    const validGroup = buildPlacementPreviewGroup(validState, registry);
    const validCells = validGroup.getObjectByName('preview_footprint_cells') as THREE.Group | undefined;
    const validOutline = validGroup.getObjectByName('preview_footprint_outline');
    const validEntrance = validGroup.getObjectByName('preview_entrance_indicator') as THREE.Mesh | undefined;

    expect(validCells).toBeDefined();
    expect(validOutline).toBeUndefined();
    expect(validEntrance).toBeDefined();
    expect((validEntrance!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0x14b8a6);
    expect(((validCells!.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex()).toBe(
      0x14b8a6,
    );

    const invalidValidation = validateBuildingPlacement(graph, { x: 100, y: 100 }, 90);
    expect(invalidValidation.valid).toBe(false);

    const invalidGroup = buildPlacementPreviewGroup(
      { ...validState, snappedPosition: { x: 100, y: 100 }, validation: invalidValidation },
      registry,
    );
    const invalidCells = invalidGroup.getObjectByName('preview_footprint_cells') as THREE.Group | undefined;
    const invalidOutline = invalidGroup.getObjectByName('preview_footprint_outline');
    const invalidEntrance = invalidGroup.getObjectByName('preview_entrance_indicator') as THREE.Mesh | undefined;
    expect(invalidCells).toBeDefined();
    expect(invalidOutline).toBeUndefined();
    expect(invalidEntrance).toBeDefined();
    expect((invalidEntrance!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0xd9534f);
    expect(((invalidCells!.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex()).toBe(
      0xd9534f,
    );

    disposePlacementPreviewGroup(validGroup);
    disposePlacementPreviewGroup(invalidGroup);
  });

  it('disposes preview geometries and materials cleanly without mutating placed buildings or SHARED_OUTLINE_MATERIAL', () => {
    const registry = createDefaultAssetRegistry();
    const graph = createEmptyGraph();
    const styleId = STARTER_BUILDING_STYLE_IDS[2];

    const placedBuilding = createBuildingGroup(
      { id: 'v1', label: 'A', position: { x: -6, y: 0 }, buildingStyleId: styleId, orientation: 0, createdAtSeq: 1 },
      registry,
    );
    const placedColorsBefore = collectMeshColors(placedBuilding);
    const sharedDisposeSpy = vi.spyOn(SHARED_OUTLINE_MATERIAL, 'dispose');

    for (let i = 0; i < 3; i++) {
      const group = buildPlacementPreviewGroup(
        {
          mode: 'place',
          movingVertexId: null,
          buildingStyleId: styleId,
          snappedPosition: { x: i * 2, y: 0 },
          orientation: 0,
          validation: validateBuildingPlacement(graph, { x: i * 2, y: 0 }, 0),
          previewRoutes: [],
        },
        registry,
      );
      disposePlacementPreviewGroup(group);
    }

    expect(sharedDisposeSpy).not.toHaveBeenCalled();
    expect(collectMeshColors(placedBuilding)).toEqual(placedColorsBefore);
    sharedDisposeSpy.mockRestore();
  });

  it('keeps the expanded 5x5 visual footprint squares fixed across all 8 orientations without outer border lines or changing actual occupancy', () => {
    const registry = createDefaultAssetRegistry();
    const graph = createEmptyGraph();
    const styleId = STARTER_BUILDING_STYLE_IDS[0];

    // Cardinal 0°: 3x3 actual occupancy (9 cells) vs 5x5 expanded visual area (25 cells)
    const validation0 = validateBuildingPlacement(graph, { x: 0, y: 0 }, 0);
    expect(validation0.intersectingCells.length).toBe(9);

    const group0 = buildPlacementPreviewGroup(
      {
        mode: 'place',
        movingVertexId: null,
        buildingStyleId: styleId,
        snappedPosition: { x: 0, y: 0 },
        orientation: 0,
        validation: validation0,
        previewRoutes: [],
      },
      registry,
    );
    const cellsGroup0 = group0.getObjectByName('preview_footprint_cells');
    expect(cellsGroup0?.children.length).toBe(25);
    expect(group0.getObjectByName('preview_footprint_outline')).toBeUndefined();
    disposePlacementPreviewGroup(group0);

    // All 8 orientations: visual squares stay fixed at 5x5 (25 cells), never extending diagonally
    for (const orientation of DISCRETE_ORIENTATIONS) {
      const validation = validateBuildingPlacement(graph, { x: 0, y: 0 }, orientation);
      const expanded = getExpandedVisualFootprintCells({ x: 0, y: 0 });
      expect(expanded.length).toBe(25);

      const expandedKeys = new Set(expanded.map((c) => `${c.gx},${c.gz}`));
      for (const actual of validation.intersectingCells) {
        expect(expandedKeys.has(`${actual.gx},${actual.gz}`)).toBe(true);
      }

      if (orientation % 90 === 0) {
        expect(validation.intersectingCells.length).toBe(9);
      } else {
        expect(validation.intersectingCells.length).toBe(21);
      }
    }

    // Move mode also uses the fixed 5x5 visual footprint with no outer lines
    const moveGroup = buildPlacementPreviewGroup(
      {
        mode: 'move',
        movingVertexId: 'v1',
        buildingStyleId: styleId,
        snappedPosition: { x: 0, y: 0 },
        orientation: 45,
        validation: validateBuildingPlacement(graph, { x: 0, y: 0 }, 45),
        previewRoutes: [],
      },
      registry,
    );
    const moveEntrance = moveGroup.getObjectByName('preview_entrance_indicator') as THREE.Mesh;
    expect(Math.hypot(moveEntrance.position.x, moveEntrance.position.z)).toBeCloseTo(1.5 + 2.42, 4);
    expect(moveGroup.getObjectByName('preview_footprint_cells')?.children.length).toBe(25);
    expect(moveGroup.getObjectByName('preview_footprint_outline')).toBeUndefined();
    disposePlacementPreviewGroup(moveGroup);
  });
});
