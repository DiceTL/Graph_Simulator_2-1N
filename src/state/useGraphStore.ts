import { create } from 'zustand';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  pickNextBuildingStyleId,
  removeVertex,
  STARTER_BUILDING_STYLE_IDS,
  type BuildingOrientation,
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
import {
  DEFAULT_PROTOTYPE_OVERLAYS,
  PROTOTYPE_SPECIMENS,
  type OrientationPrototypeOverlays,
} from '../renderer/orientationPrototype.ts';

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

function buildFixtureGraph(fixture: string | null): GraphData {
  if (fixture === 'k6') {
    let g = createEmptyGraph({ directed: false, weighted: true, neighborOrder: 'creation' });
    const nodes: readonly { pos: Point2D; style: (typeof STARTER_BUILDING_STYLE_IDS)[number] }[] = [
      { pos: { x: -10, y: -6 }, style: 'cottage_terracotta' },
      { pos: { x: 0, y: -8 }, style: 'timber_house' },
      { pos: { x: 10, y: -6 }, style: 'stepped_townhouse' },
      { pos: { x: 10, y: 6 }, style: 'bakery_shop' },
      { pos: { x: 0, y: 8 }, style: 'brick_apartment' },
      { pos: { x: -10, y: 6 }, style: 'clock_hall' },
    ];
    const ids: string[] = [];
    for (const n of nodes) {
      const res = addVertex(g, { position: n.pos, buildingStyleId: n.style });
      if (res.ok) {
        g = res.graph;
        ids.push(res.value.id);
      }
    }
    let w = 2;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const res = addEdge(g, { sourceId: ids[i]!, targetId: ids[j]!, weight: w });
        if (res.ok) g = res.graph;
        w = (w % 9) + 1;
      }
    }
    return g;
  }

  if (fixture === 'star9') {
    let g = createEmptyGraph({ directed: false, weighted: true, neighborOrder: 'creation' });
    const hub = addVertex(g, { position: { x: 0, y: 0 }, buildingStyleId: 'clock_hall' });
    if (!hub.ok) return createStarterGraph();
    g = hub.graph;
    const spokes: readonly { pos: Point2D; style: (typeof STARTER_BUILDING_STYLE_IDS)[number] }[] = [
      { pos: { x: 0, y: -8 }, style: 'cottage_terracotta' },
      { pos: { x: 10, y: -8 }, style: 'timber_house' },
      { pos: { x: 12, y: 0 }, style: 'stepped_townhouse' },
      { pos: { x: 10, y: 8 }, style: 'bakery_shop' },
      { pos: { x: 0, y: 8 }, style: 'brick_apartment' },
      { pos: { x: -10, y: 8 }, style: 'cottage_terracotta' },
      { pos: { x: -12, y: 0 }, style: 'timber_house' },
      { pos: { x: -10, y: -8 }, style: 'bakery_shop' },
    ];
    for (let i = 0; i < spokes.length; i++) {
      const sp = addVertex(g, { position: spokes[i]!.pos, buildingStyleId: spokes[i]!.style });
      if (sp.ok) {
        g = sp.graph;
        const edgeRes = addEdge(g, { sourceId: hub.value.id, targetId: sp.value.id, weight: i + 1 });
        if (edgeRes.ok) g = edgeRes.graph;
      }
    }
    return g;
  }

  if (fixture === 'crossing') {
    let g = createEmptyGraph({ directed: false, weighted: true, neighborOrder: 'creation' });
    const coords: readonly Point2D[] = [
      { x: -11, y: 0 }, // A
      { x: 11, y: 0 },  // B
      { x: 0, y: -8 },  // C
      { x: 0, y: 8 },   // D
      { x: -5, y: -5 }, // E (guide obstacle)
      { x: 5, y: -5 },  // F (guide obstacle)
      { x: -5, y: 5 },  // G (guide obstacle)
      { x: 5, y: 5 },   // H (guide obstacle)
    ];
    const ids: string[] = [];
    for (let i = 0; i < coords.length; i++) {
      const res = addVertex(g, {
        position: coords[i]!,
        buildingStyleId: STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length],
      });
      if (res.ok) {
        g = res.graph;
        ids.push(res.value.id);
      }
    }
    const e1 = addEdge(g, { sourceId: ids[0]!, targetId: ids[1]!, weight: 4 });
    if (e1.ok) g = e1.graph;
    const e2 = addEdge(g, { sourceId: ids[2]!, targetId: ids[3]!, weight: 7 });
    if (e2.ok) g = e2.graph;
    return g;
  }

  if (fixture === 'diagonal') {
    let g = createEmptyGraph({ directed: false, weighted: true, neighborOrder: 'creation' });
    const nodes: readonly {
      pos: Point2D;
      style: (typeof STARTER_BUILDING_STYLE_IDS)[number];
      orientation: BuildingOrientation;
    }[] = [
      { pos: { x: -8, y: -4 }, style: 'timber_house', orientation: 45 },
      { pos: { x: 0, y: -5 }, style: 'bakery_shop', orientation: 135 },
      { pos: { x: 8, y: -4 }, style: 'cottage_terracotta', orientation: 0 },
      { pos: { x: -5, y: 5 }, style: 'brick_apartment', orientation: 315 },
      { pos: { x: 6, y: 5 }, style: 'clock_hall', orientation: 90 },
    ];
    const ids: string[] = [];
    for (const n of nodes) {
      const res = addVertex(g, {
        position: n.pos,
        buildingStyleId: n.style,
        orientation: n.orientation,
      });
      if (res.ok) {
        g = res.graph;
        ids.push(res.value.id);
      }
    }
    const pairs: readonly [number, number, number][] = [
      [0, 1, 3],
      [1, 2, 5],
      [0, 3, 4],
      [1, 4, 6],
      [3, 4, 2],
    ];
    for (const [s, t, w] of pairs) {
      const res = addEdge(g, { sourceId: ids[s]!, targetId: ids[t]!, weight: w });
      if (res.ok) g = res.graph;
    }
    return g;
  }

  return createStarterGraph();
}

interface GraphStoreState {
  graph: GraphData;
  showGrid: boolean;
  cameraProjection: CameraProjectionMode;
  cameraFovDeg: number;
  cameraSnapshot: CameraCalibrationSnapshot;
  cameraCommandSeq: number;
  cameraCommand: 'none' | 'zoomIn' | 'zoomOut' | 'reset';
  cameraViewOverrideSeq: number;
  cameraViewOverride: {
    readonly azimuthDeg?: number;
    readonly elevationDeg?: number;
    readonly panX?: number;
    readonly panY?: number;
    readonly zoom?: number;
    readonly projection?: CameraProjectionMode;
  } | null;
  prototypeActive: boolean;
  prototypeOverlays: OrientationPrototypeOverlays;
  prototypeUiHidden: boolean;
  lastAssignedStyleId: string | null;
  lastError: string | null;
  selectedVertexId: string | null;
  selectedEdgeId: string | null;
  hoveredEdgeId: string | null;
  coLocatedEdgeIds: readonly string[];
  hoveredTileEdgeIds: readonly string[];
  addBuilding: (position: Point2D, buildingStyleId?: string) => void;
  connectBuildings: (sourceId: string, targetId: string, weight?: number) => void;
  removeBuilding: (vertexId: string) => void;
  selectVertex: (vertexId: string | null) => void;
  selectEdge: (edgeId: string | null, coLocatedEdgeIds?: readonly string[]) => void;
  setHoveredEdge: (edgeId: string | null, coLocatedEdgeIds?: readonly string[]) => void;
  clearSelection: () => void;
  toggleGrid: () => void;
  toggleDirected: () => void;
  setShowGrid: (visible: boolean) => void;
  setCameraProjection: (mode: CameraProjectionMode) => void;
  setCameraFovDeg: (fovDeg: number) => void;
  setCameraSnapshot: (snapshot: CameraCalibrationSnapshot) => void;
  requestCameraZoomIn: () => void;
  requestCameraZoomOut: () => void;
  requestCameraReset: () => void;
  requestCameraViewOverride: (view: {
    readonly azimuthDeg?: number;
    readonly elevationDeg?: number;
    readonly panX?: number;
    readonly panY?: number;
    readonly zoom?: number;
    readonly projection?: CameraProjectionMode;
  }) => void;
  setPrototypeActive: (active: boolean) => void;
  setPrototypeOverlay: (key: keyof OrientationPrototypeOverlays, value: boolean) => void;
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

function readInitialUrlParams(): {
  initialGraph: GraphData;
  prototypeActive: boolean;
  showGrid: boolean;
  prototypeOverlays: OrientationPrototypeOverlays;
  prototypeUiHidden: boolean;
  cameraProjection: CameraProjectionMode;
  cameraViewOverride: GraphStoreState['cameraViewOverride'];
} {
  const defaults = {
    initialGraph: createStarterGraph(),
    prototypeActive: false,
    showGrid: false,
    prototypeOverlays: { ...DEFAULT_PROTOTYPE_OVERLAYS },
    prototypeUiHidden: false,
    cameraProjection: 'perspective' as CameraProjectionMode,
    cameraViewOverride: null as GraphStoreState['cameraViewOverride'],
  };
  if (typeof window === 'undefined' || !window.location?.search) return defaults;

  const params = new URLSearchParams(window.location.search);
  const fixture = params.get('fixture');
  const proto = params.get('prototype') === 't1.3a';
  const view = params.get('view');
  const projectionParam = params.get('projection');
  const projection: CameraProjectionMode =
    projectionParam === 'orthographic' ? 'orthographic' : 'perspective';
  const zoomParam = Number(params.get('zoom'));
  const zoom = Number.isFinite(zoomParam) && zoomParam > 0 ? zoomParam : undefined;
  const uiHidden = params.get('ui') === 'hidden';

  if (!proto) {
    if (!fixture && !view && !zoom && !uiHidden && !projectionParam) return defaults;
    const elevationDeg = view === 'topdown' ? 85 : FIXED_CAMERA_RIG.elevationDeg;
    const azimuthDeg = view === 'topdown' ? 0 : FIXED_CAMERA_RIG.azimuthDeg;
    return {
      ...defaults,
      initialGraph: buildFixtureGraph(fixture),
      showGrid: params.get('grid') === 'on',
      prototypeUiHidden: uiHidden,
      cameraProjection: projection,
      cameraViewOverride:
        view || zoom || projectionParam
          ? {
              azimuthDeg,
              elevationDeg,
              panX: view === 'topdown' ? 0 : DEFAULT_CAMERA_STATE.panX,
              panY: view === 'topdown' ? 0 : DEFAULT_CAMERA_STATE.panY,
              zoom: zoom ?? DEFAULT_CAMERA_STATE.zoom,
              projection,
            }
          : null,
    };
  }

  const focus = params.get('focus');
  const overlaysOff = params.get('overlays') === 'off';

  const specimen = focus
    ? PROTOTYPE_SPECIMENS.find((s) => s.id === `proto_${focus}` || s.label.toLowerCase() === focus.toLowerCase())
    : undefined;

  const elevationDeg = view === 'topdown' ? 85 : FIXED_CAMERA_RIG.elevationDeg;
  const azimuthDeg = view === 'topdown' ? 0 : FIXED_CAMERA_RIG.azimuthDeg;
  const panX = specimen ? specimen.position.x : view === 'topdown' ? 0 : DEFAULT_CAMERA_STATE.panX;
  const panY = specimen ? specimen.position.y : view === 'topdown' ? 0 : DEFAULT_CAMERA_STATE.panY;

  return {
    initialGraph: defaults.initialGraph,
    prototypeActive: true,
    showGrid: true,
    prototypeOverlays: overlaysOff
      ? { showFootprint: false, showCells: false, showClearance: false, showAabb: false }
      : { ...DEFAULT_PROTOTYPE_OVERLAYS },
    prototypeUiHidden: uiHidden,
    cameraProjection: projection,
    cameraViewOverride: {
      azimuthDeg,
      elevationDeg,
      panX,
      panY,
      zoom: zoom ?? DEFAULT_CAMERA_STATE.zoom,
      projection,
    },
  };
}

const initialProto = readInitialUrlParams();

export const useGraphStore = create<GraphStoreState>((set) => ({
  graph: initialProto.initialGraph,
  showGrid: initialProto.showGrid,
  cameraProjection: initialProto.cameraProjection,
  cameraFovDeg: FIXED_CAMERA_RIG.perspectiveFovDeg,
  cameraSnapshot: initialCameraSnapshot,
  cameraCommandSeq: 0,
  cameraCommand: 'none',
  cameraViewOverrideSeq: initialProto.cameraViewOverride ? 1 : 0,
  cameraViewOverride: initialProto.cameraViewOverride,
  prototypeActive: initialProto.prototypeActive,
  prototypeOverlays: initialProto.prototypeOverlays,
  prototypeUiHidden: initialProto.prototypeUiHidden,
  lastAssignedStyleId: initialLastStyle,
  lastError: null,
  selectedVertexId: null,
  selectedEdgeId: null,
  hoveredEdgeId: null,
  coLocatedEdgeIds: [],
  hoveredTileEdgeIds: [],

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
      const stillHasSelectedEdge =
        state.selectedEdgeId !== null && res.graph.edges.some((e) => e.id === state.selectedEdgeId);
      return {
        graph: res.graph,
        lastError: null,
        selectedVertexId: state.selectedVertexId === vertexId ? null : state.selectedVertexId,
        selectedEdgeId: stillHasSelectedEdge ? state.selectedEdgeId : null,
        coLocatedEdgeIds: stillHasSelectedEdge ? state.coLocatedEdgeIds : [],
      };
    }),

  selectVertex: (vertexId) =>
    set({
      selectedVertexId: vertexId,
      selectedEdgeId: null,
      coLocatedEdgeIds: [],
    }),

  selectEdge: (edgeId, coLocatedEdgeIds = []) =>
    set({
      selectedVertexId: null,
      selectedEdgeId: edgeId,
      coLocatedEdgeIds: edgeId ? (coLocatedEdgeIds.length > 0 ? coLocatedEdgeIds : [edgeId]) : [],
    }),

  setHoveredEdge: (edgeId, coLocatedEdgeIds = []) =>
    set((state) => {
      const nextCo = edgeId ? (coLocatedEdgeIds.length > 0 ? coLocatedEdgeIds : [edgeId]) : [];
      if (
        state.hoveredEdgeId === edgeId &&
        state.hoveredTileEdgeIds.length === nextCo.length &&
        state.hoveredTileEdgeIds.every((id, i) => id === nextCo[i])
      ) {
        return state;
      }
      return {
        hoveredEdgeId: edgeId,
        hoveredTileEdgeIds: nextCo,
      };
    }),

  clearSelection: () =>
    set({
      selectedVertexId: null,
      selectedEdgeId: null,
      coLocatedEdgeIds: [],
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

  requestCameraViewOverride: (view) =>
    set((state) => ({
      cameraProjection: view.projection ?? state.cameraProjection,
      cameraViewOverride: view,
      cameraViewOverrideSeq: state.cameraViewOverrideSeq + 1,
    })),

  setPrototypeActive: (active) =>
    set((state) => ({
      prototypeActive: active,
      showGrid: active ? true : state.showGrid,
    })),

  setPrototypeOverlay: (key, value) =>
    set((state) => ({
      prototypeOverlays: {
        ...state.prototypeOverlays,
        [key]: value,
      },
    })),

  resetStarterTown: () => {
    const fresh = createStarterGraph();
    const lastStyle = fresh.vertices[fresh.vertices.length - 1]?.buildingStyleId ?? null;
    set({
      graph: fresh,
      lastAssignedStyleId: lastStyle,
      lastError: null,
      selectedVertexId: null,
      selectedEdgeId: null,
      hoveredEdgeId: null,
      coLocatedEdgeIds: [],
      hoveredTileEdgeIds: [],
    });
  },
}));
