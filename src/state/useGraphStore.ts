import { create } from 'zustand';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  pickNextBuildingStyleId,
  removeVertex,
  STARTER_BUILDING_STYLE_IDS,
  type GraphData,
  type Point2D,
} from '../core/graph/index.ts';
import type { CameraProjectionMode } from '../renderer/camera.ts';

/**
 * Curated 6-building starter town showcasing all 6 locked starter building styles
 * arranged cleanly on the central buildable plot (matching `warm-town-reference.webp`).
 */
export function createStarterGraph(): GraphData {
  let graph = createEmptyGraph({ directed: false, weighted: false, neighborOrder: 'creation' });

  const starterNodes: readonly { position: Point2D; style: (typeof STARTER_BUILDING_STYLE_IDS)[number] }[] = [
    { position: { x: -7, y: -4 }, style: 'cottage_terracotta' }, // A
    { position: { x: 0, y: -4.2 }, style: 'timber_house' }, // B
    { position: { x: -7.2, y: 3.6 }, style: 'stepped_townhouse' }, // C
    { position: { x: 0, y: 3.8 }, style: 'bakery_shop' }, // D
    { position: { x: 7.2, y: -4 }, style: 'brick_apartment' }, // E
    { position: { x: 7.2, y: 3.6 }, style: 'clock_hall' }, // F
  ];

  const ids: string[] = [];
  for (const node of starterNodes) {
    const res = addVertex(graph, { position: node.position, buildingStyleId: node.style });
    if (res.ok) {
      graph = res.graph;
      ids.push(res.value.id);
    }
  }

  const starterEdges: readonly [number, number][] = [
    [0, 1], // A - B
    [0, 3], // A - D
    [1, 4], // B - E
    [2, 3], // C - D
    [3, 5], // D - F
  ];

  for (const [sIdx, tIdx] of starterEdges) {
    const sourceId = ids[sIdx];
    const targetId = ids[tIdx];
    if (!sourceId || !targetId) continue;
    const edgeRes = addEdge(graph, { sourceId, targetId, weight: 1 });
    if (edgeRes.ok) graph = edgeRes.graph;
  }

  return graph;
}

interface GraphStoreState {
  graph: GraphData;
  showGrid: boolean;
  cameraProjection: CameraProjectionMode;
  cameraZoom: number;
  cameraCommandSeq: number;
  cameraCommand: 'none' | 'zoomIn' | 'zoomOut' | 'reset';
  lastAssignedStyleId: string | null;
  lastError: string | null;
  addBuilding: (position: Point2D, buildingStyleId?: string) => void;
  connectBuildings: (sourceId: string, targetId: string, weight?: number) => void;
  removeBuilding: (vertexId: string) => void;
  toggleGrid: () => void;
  setShowGrid: (visible: boolean) => void;
  setCameraProjection: (mode: CameraProjectionMode) => void;
  setCameraZoomDisplay: (zoom: number) => void;
  requestCameraZoomIn: () => void;
  requestCameraZoomOut: () => void;
  requestCameraReset: () => void;
  resetStarterTown: () => void;
}

const initialGraph = createStarterGraph();
const initialLastStyle =
  initialGraph.vertices[initialGraph.vertices.length - 1]?.buildingStyleId ?? null;

export const useGraphStore = create<GraphStoreState>((set) => ({
  graph: initialGraph,
  showGrid: false,
  cameraProjection: 'perspective',
  cameraZoom: 1,
  cameraCommandSeq: 0,
  cameraCommand: 'none',
  lastAssignedStyleId: initialLastStyle,
  lastError: null,

  addBuilding: (position, buildingStyleId) =>
    set((state) => {
      const style =
        buildingStyleId ??
        pickNextBuildingStyleId(state.lastAssignedStyleId, STARTER_BUILDING_STYLE_IDS);
      const res = addVertex(state.graph, { position, buildingStyleId: style });
      if (!res.ok) return { lastError: res.message };
      return {
        graph: res.graph,
        lastAssignedStyleId: res.value.buildingStyleId,
        lastError: null,
      };
    }),

  connectBuildings: (sourceId, targetId, weight = 1) =>
    set((state) => {
      const res = addEdge(state.graph, { sourceId, targetId, weight });
      if (!res.ok) return { lastError: res.message };
      return { graph: res.graph, lastError: null };
    }),

  removeBuilding: (vertexId) =>
    set((state) => {
      const res = removeVertex(state.graph, vertexId);
      if (!res.ok) return { lastError: res.message };
      return { graph: res.graph, lastError: null };
    }),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),

  setShowGrid: (visible) => set({ showGrid: visible }),

  setCameraProjection: (mode) => set({ cameraProjection: mode }),

  setCameraZoomDisplay: (zoom) => set({ cameraZoom: zoom }),

  requestCameraZoomIn: () =>
    set((state) => ({ cameraCommand: 'zoomIn', cameraCommandSeq: state.cameraCommandSeq + 1 })),

  requestCameraZoomOut: () =>
    set((state) => ({ cameraCommand: 'zoomOut', cameraCommandSeq: state.cameraCommandSeq + 1 })),

  requestCameraReset: () =>
    set((state) => ({ cameraCommand: 'reset', cameraCommandSeq: state.cameraCommandSeq + 1 })),

  resetStarterTown: () => {
    const fresh = createStarterGraph();
    const lastStyle = fresh.vertices[fresh.vertices.length - 1]?.buildingStyleId ?? null;
    set({ graph: fresh, lastAssignedStyleId: lastStyle, lastError: null });
  },
}));
