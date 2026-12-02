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
import {
  BUILDING_HALF_FOOTPRINT,
  collectOccupiedRoadCells,
  findNextAvailablePlacementSlotForGraph,
} from '../core/routing/index.ts';
import {
  DEFAULT_CAMERA_STATE,
  FIXED_CAMERA_RIG,
  type CameraCalibrationSnapshot,
  type CameraProjectionMode,
} from '../renderer/camera.ts';

/**
 * Curated 6-building starter town showcasing all 6 locked starter building styles
 * arranged cleanly on the central buildable plot (matching `warm-town-reference.webp`).
 */
export function createStarterGraph(): GraphData {
  let graph = createEmptyGraph({ directed: false, weighted: true, neighborOrder: 'creation' });

  const starterNodes: readonly { position: Point2D; style: (typeof STARTER_BUILDING_STYLE_IDS)[number] }[] = [
    { position: { x: -10, y: -6 }, style: 'cottage_terracotta' }, // A
    { position: { x: 0, y: -7 }, style: 'timber_house' }, // B
    { position: { x: -10, y: 5 }, style: 'stepped_townhouse' }, // C
    { position: { x: 0, y: 6 }, style: 'bakery_shop' }, // D
    { position: { x: 10, y: -6 }, style: 'brick_apartment' }, // E
    { position: { x: 10, y: 5 }, style: 'clock_hall' }, // F
  ];

  const ids: string[] = [];
  for (const node of starterNodes) {
    const res = addVertex(graph, { position: node.position, buildingStyleId: node.style });
    if (res.ok) {
      graph = res.graph;
      ids.push(res.value.id);
    }
  }

  const starterEdges: readonly [number, number, number][] = [
    [0, 1, 4], // A - B
    [0, 3, 7], // A - D
    [1, 4, 3], // B - E
    [2, 3, 5], // C - D
    [3, 5, 6], // D - F
  ];

  for (const [sIdx, tIdx, weight] of starterEdges) {
    const sourceId = ids[sIdx];
    const targetId = ids[tIdx];
    if (!sourceId || !targetId) continue;
    const edgeRes = addEdge(graph, { sourceId, targetId, weight });
    if (edgeRes.ok) graph = edgeRes.graph;
  }

  return graph;
}

interface GraphStoreState {
  graph: GraphData;
  showGrid: boolean;
  cameraProjection: CameraProjectionMode;
  cameraFovDeg: number;
  cameraSnapshot: CameraCalibrationSnapshot;
  cameraCommandSeq: number;
  cameraCommand: 'none' | 'zoomIn' | 'zoomOut' | 'reset';
  lastAssignedStyleId: string | null;
  lastError: string | null;
  addBuilding: (position: Point2D, buildingStyleId?: string) => void;
  connectBuildings: (sourceId: string, targetId: string, weight?: number) => void;
  removeBuilding: (vertexId: string) => void;
  toggleGrid: () => void;
  toggleDirected: () => void;
  setShowGrid: (visible: boolean) => void;
  setCameraProjection: (mode: CameraProjectionMode) => void;
  setCameraFovDeg: (fovDeg: number) => void;
  setCameraSnapshot: (snapshot: CameraCalibrationSnapshot) => void;
  requestCameraZoomIn: () => void;
  requestCameraZoomOut: () => void;
  requestCameraReset: () => void;
  resetStarterTown: () => void;
}

const initialGraph = createStarterGraph();
const initialLastStyle =
  initialGraph.vertices[initialGraph.vertices.length - 1]?.buildingStyleId ?? null;
const initialDistance = Math.hypot(
  FIXED_CAMERA_RIG.offsetX,
  FIXED_CAMERA_RIG.offsetY,
  FIXED_CAMERA_RIG.offsetZ,
);
const initialCameraSnapshot: CameraCalibrationSnapshot = {
  panX: DEFAULT_CAMERA_STATE.panX,
  panY: DEFAULT_CAMERA_STATE.panY,
  zoom: DEFAULT_CAMERA_STATE.zoom,
  projection: 'perspective',
  azimuthDeg: FIXED_CAMERA_RIG.azimuthDeg,
  elevationDeg: FIXED_CAMERA_RIG.elevationDeg,
  fovDeg: FIXED_CAMERA_RIG.perspectiveFovDeg,
  distance: initialDistance,
  offsetX: FIXED_CAMERA_RIG.offsetX,
  offsetY: FIXED_CAMERA_RIG.offsetY,
  offsetZ: FIXED_CAMERA_RIG.offsetZ,
};

export const useGraphStore = create<GraphStoreState>((set) => ({
  graph: initialGraph,
  showGrid: false,
  cameraProjection: 'perspective',
  cameraFovDeg: FIXED_CAMERA_RIG.perspectiveFovDeg,
  cameraSnapshot: initialCameraSnapshot,
  cameraCommandSeq: 0,
  cameraCommand: 'none',
  lastAssignedStyleId: initialLastStyle,
  lastError: null,

  addBuilding: (position, buildingStyleId) =>
    set((state) => {
      const style =
        buildingStyleId ??
        pickNextBuildingStyleId(state.lastAssignedStyleId, STARTER_BUILDING_STYLE_IDS);

      // Prevent spawning a new building on top of an already-routed road tile.
      const occupiedRoadCells = collectOccupiedRoadCells(state.graph);
      const roadClearance = BUILDING_HALF_FOOTPRINT + 0.75;
      const overlapsRoad = occupiedRoadCells.some(
        (cell) =>
          Math.abs(cell.gx - position.x) < roadClearance &&
          Math.abs(cell.gz - position.y) < roadClearance,
      );
      const resolvedPosition =
        overlapsRoad
          ? (findNextAvailablePlacementSlotForGraph(state.graph) ?? position)
          : position;

      const res = addVertex(state.graph, { position: resolvedPosition, buildingStyleId: style });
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

  toggleDirected: () =>
    set((state) => ({
      graph: {
        ...state.graph,
        settings: {
          ...state.graph.settings,
          directed: !state.graph.settings.directed,
        },
      },
      lastError: null,
    })),

  setShowGrid: (visible) => set({ showGrid: visible }),

  setCameraProjection: (mode) => set({ cameraProjection: mode }),

  setCameraFovDeg: (fovDeg) => set({ cameraFovDeg: fovDeg }),

  setCameraSnapshot: (snapshot) => set({ cameraSnapshot: snapshot }),

  requestCameraZoomIn: () =>
    set((state) => ({ cameraCommand: 'zoomIn', cameraCommandSeq: state.cameraCommandSeq + 1 })),

  requestCameraZoomOut: () =>
    set((state) => ({ cameraCommand: 'zoomOut', cameraCommandSeq: state.cameraCommandSeq + 1 })),

  requestCameraReset: () =>
    set((state) => ({
      cameraFovDeg: FIXED_CAMERA_RIG.perspectiveFovDeg,
      cameraCommand: 'reset',
      cameraCommandSeq: state.cameraCommandSeq + 1,
    })),

  resetStarterTown: () => {
    const fresh = createStarterGraph();
    const lastStyle = fresh.vertices[fresh.vertices.length - 1]?.buildingStyleId ?? null;
    set({ graph: fresh, lastAssignedStyleId: lastStyle, lastError: null });
  },
}));
