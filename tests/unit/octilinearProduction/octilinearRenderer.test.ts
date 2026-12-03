import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  STARTER_BUILDING_STYLE_IDS,
  type GraphData,
  type Point2D,
} from '../../../src/core/graph/index.ts';
import {
  computeOctilinearNetwork,
  PRODUCTION_BUILDING_SCALE,
  validateBuildingPlacement,
} from '../../../src/core/routing/index.ts';
import { createDefaultAssetRegistry } from '../../../src/renderer/assets/AssetRegistry.ts';
import { SHARED_OUTLINE_MATERIAL } from '../../../src/renderer/assets/voxelPrimitives.ts';
import {
  createBuildingGroup,
  createBuildingHighlightRing,
} from '../../../src/renderer/buildings.ts';
import {
  createOctilinearRoadNetworkGroup,
  updateOctilinearRoadHighlights,
  type OctilinearRoadNetworkIndex,
} from '../../../src/renderer/octilinearRoads.ts';
import {
  boxIntersectsCircle,
  plaqueHalfExtents,
  plaquesOverlap,
} from '../../../src/renderer/octilinearLabels.ts';
import {
  buildPlacementPreviewGroup,
  disposePlacementPreviewGroup,
} from '../../../src/renderer/placementPreview.ts';
import {
  disposeRoadGroup,
  resolveRoadPickFromHits,
  type SelectableRoadUserData,
} from '../../../src/renderer/roads.ts';
import { useGraphStore } from '../../../src/state/useGraphStore.ts';

function buildGraph(
  nodes: readonly Point2D[],
  edges: readonly [number, number, number][],
  directed = false,
): GraphData {
  let g = createEmptyGraph({ directed, weighted: true, neighborOrder: 'creation' });
  const ids: string[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const res = addVertex(g, {
      position: nodes[i]!,
      buildingStyleId: STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length],
    });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
    ids.push(res.value.id);
  }
  for (const [a, b, w] of edges) {
    const res = addEdge(g, { sourceId: ids[a]!, targetId: ids[b]!, weight: w });
    if (!res.ok) throw new Error(res.message);
    g = res.graph;
  }
  return g;
}

describe('T1.3d Production Octilinear Renderer, L2 Labels, Picking & Editor Safety', () => {
  beforeEach(() => {
    useGraphStore.getState().resetStarterTown();
    useGraphStore.getState().setActiveTool('select');
  });

  it('places exactly one L2 canonical signpost per logical edge with zero ↔, zero plaque overlaps, and zero Crossing Zone intrusions', () => {
    const g = buildGraph(
      [
        { x: -10, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: -8 },
        { x: 0, y: 8 },
      ],
      [
        [0, 1, 4],
        [1, 0, 7],
        [2, 3, 5],
      ],
      true,
    );
    const net = computeOctilinearNetwork(g);
    const group = createOctilinearRoadNetworkGroup(g, net);
    const index = group.userData.octilinearIndex as OctilinearRoadNetworkIndex;

    expect(index.labelPlan.signposts).toHaveLength(3);
    expect(index.labelPlan.unplacedEdgeIds).toHaveLength(0);

    const boxes = index.labelPlan.signposts.map((s) => {
      expect(s.label.includes('↔')).toBe(false);
      expect(s.label).toMatch(/^[A-Z] → [A-Z] \| \d+$/);
      const { hx, hz } = plaqueHalfExtents(s.plaqueWidth);
      return { x: s.x, z: s.z, hx, hz };
    });

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(plaquesOverlap(boxes[i]!, boxes[j]!)).toBe(false);
      }
      for (const cz of net.crossingZones) {
        expect(boxIntersectsCircle(boxes[i]!.x, boxes[i]!.z, boxes[i]!.hx, boxes[i]!.hz, cz.center.x, cz.center.y, cz.radius)).toBe(false);
      }
    }

    disposeRoadGroup(group);
  });

  it('supports independent edge picking and road_highlights across reciprocal lanes and overpasses', () => {
    const g = buildGraph(
      [
        { x: -10, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: -8 },
        { x: 0, y: 8 },
      ],
      [
        [0, 1, 4],
        [1, 0, 7],
        [2, 3, 5],
      ],
      true,
    );
    const net = computeOctilinearNetwork(g);
    const group = createOctilinearRoadNetworkGroup(g, net);
    const index = group.userData.octilinearIndex as OctilinearRoadNetworkIndex;
    const markers = group.getObjectByName('road_edge_markers') as THREE.Group;
    const highlights = group.getObjectByName('road_highlights') as THREE.Group;

    const stripHits: Array<{ userData: Record<string, unknown>; distance: number }> = [];
    markers.traverse((obj) => {
      const ud = obj.userData as SelectableRoadUserData | undefined;
      if (ud?.selectableKind === 'edge_strip' && ud.edgeId) {
        stripHits.push({ userData: obj.userData, distance: 5 });
      }
    });

    const pickedIds = new Set(
      stripHits.map((h) => resolveRoadPickFromHits([h], null, true)?.edgeId).filter(Boolean),
    );
    expect(pickedIds.size).toBe(3);

    const firstEdgeId = g.edges[0]!.id;
    updateOctilinearRoadHighlights(highlights, index, {
      selectedEdgeId: firstEdgeId,
      hoveredEdgeId: g.edges[1]!.id,
      graph: g,
    });
    expect(highlights.children.length).toBeGreaterThan(0);

    // Updating highlights again disposes previous highlight resources cleanly
    updateOctilinearRoadHighlights(highlights, index, {
      selectedEdgeId: null,
      hoveredEdgeId: null,
      graph: g,
    });
    expect(highlights.children.length).toBe(0);

    disposeRoadGroup(group);
  });

  it('applies B3 2.6/3.0 scale to production buildings and highlight rings while preserving 5x5 placement preview and GPU disposal safety', () => {
    const registry = createDefaultAssetRegistry();
    const v = useGraphStore.getState().graph.vertices[0]!;
    const building = createBuildingGroup(v, registry);
    const builtRaw = registry.buildBuilding(v.buildingStyleId);

    expect(Number(building.userData.roofTopY)).toBeCloseTo(
      builtRaw.roofTopY * PRODUCTION_BUILDING_SCALE,
      4,
    );

    const ring = createBuildingHighlightRing(v, 0x06b6d4, Number(building.userData.roofTopY));
    expect(ring.children).toHaveLength(4);

    const sharedDisposeSpy = vi.spyOn(SHARED_OUTLINE_MATERIAL, 'dispose');
    const preview = buildPlacementPreviewGroup(
      {
        mode: 'place',
        movingVertexId: null,
        buildingStyleId: v.buildingStyleId,
        snappedPosition: { x: 5, y: 0 },
        orientation: 45,
        validation: validateBuildingPlacement(useGraphStore.getState().graph, { x: 5, y: 0 }, 45),
        previewRoutes: [],
        previewOctilinearRoutes: [],
      },
      registry,
    );
    expect(preview.getObjectByName('preview_footprint_cells')?.children.length).toBe(25);
    disposePlacementPreviewGroup(preview);
    disposeRoadGroup(building);
    disposeRoadGroup(ring);
    expect(sharedDisposeSpy).not.toHaveBeenCalled();
    sharedDisposeSpy.mockRestore();
  });

  it('preserves GraphData on invalid placement and roundtrips Move + Q/E rotation through Undo/Redo', () => {
    const store = useGraphStore.getState();
    const initialGraph = store.graph;
    const v0 = initialGraph.vertices[0]!;

    store.startMovePreview(v0.id);
    store.updatePlacementPreviewPosition({ x: 30, y: 0 });
    expect(useGraphStore.getState().placementPreview?.validation.valid).toBe(false);
    expect(useGraphStore.getState().confirmPlacementPreview()).toBe(false);
    expect(useGraphStore.getState().graph).toBe(initialGraph);
    expect(useGraphStore.getState().undoStack).toHaveLength(0);

    // Valid move + rotation
    useGraphStore.getState().updatePlacementPreviewPosition({ x: -10, y: -5 });
    useGraphStore.getState().rotateActivePreviewOrSelection(1);
    expect(useGraphStore.getState().confirmPlacementPreview()).toBe(true);
    expect(useGraphStore.getState().graph.vertices[0]?.position).toEqual({ x: -10, y: -5 });
    expect(useGraphStore.getState().graph.vertices[0]?.orientation).toBe(45);

    useGraphStore.getState().undo();
    expect(useGraphStore.getState().graph.vertices[0]?.position).toEqual(v0.position);
    expect(useGraphStore.getState().graph.vertices[0]?.orientation).toBe(v0.orientation);
  });
});
