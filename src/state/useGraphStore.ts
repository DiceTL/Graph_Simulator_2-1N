import { create } from 'zustand';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  moveAndRotateVertex,
  pickNextBuildingStyleId,
  removeEdge,
  removeVertex,
  renameVertex,
  reverseEdge,
  rotateVertex,
  STARTER_BUILDING_STYLE_IDS,
  updateEdgeWeight,
  updateVertexStyle,
  type BuildingOrientation,
  type GraphData,
  type Point2D,
} from '../core/graph/index.ts';
import {
  computeMovePreviewOctilinearRoutes,
  computeOctilinearNetwork,
  findNextAvailablePlacementSlot,
  snapPointToGrid,
  stepDiscreteOrientation,
  validateBuildingPlacement,
  type OctilinearNetworkResult,
  type OctilinearRoute,
  type PlacementPreviewState,
  type RoutedRoad,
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

export type EditorTool = 'select' | 'place' | 'road' | 'erase' | 'edit';
export type ToolboxSection = 'build' | 'algorithms' | 'world';

interface HistorySnapshot {
  readonly graph: GraphData;
  readonly lastAssignedStyleId: string | null;
}

const MAX_UNDO_HISTORY = 100;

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

let moveCheckCache: {
  readonly graph: GraphData;
  readonly ignoreVertexId: string;
  readonly network: OctilinearNetworkResult;
} | null = null;

function getMoveCheckNetwork(graph: GraphData, ignoreVertexId: string): OctilinearNetworkResult {
  if (
    moveCheckCache &&
    moveCheckCache.graph === graph &&
    moveCheckCache.ignoreVertexId === ignoreVertexId
  ) {
    return moveCheckCache.network;
  }
  const checkGraph: GraphData = {
    ...graph,
    vertices: graph.vertices.filter((v) => v.id !== ignoreVertexId),
    edges: graph.edges.filter(
      (e) => e.sourceId !== ignoreVertexId && e.targetId !== ignoreVertexId,
    ),
  };
  const network = computeOctilinearNetwork(checkGraph);
  moveCheckCache = { graph, ignoreVertexId, network };
  return network;
}

function mapOctilinearToPreviewRoutes(routes: readonly OctilinearRoute[]): readonly RoutedRoad[] {
  return routes.map((route) => ({
    edgeId: route.edgeId,
    sourceId: route.sourceId,
    targetId: route.targetId,
    weight: route.weight,
    directed: route.directed,
    points: route.waypoints,
    gridCells: [],
    crossings: [],
    laneOffset: route.laneOffset,
    isFallback: route.status === 'unresolved_capacity',
  }));
}

function findNextOpenSlot(graph: GraphData): Point2D | null {
  const precomputed = computeOctilinearNetwork(graph);
  const cand = findNextAvailablePlacementSlot(graph.vertices);
  if (cand && validateBuildingPlacement(graph, cand, 0, { precomputedNetwork: precomputed }).valid) {
    return cand;
  }
  for (let r = 0; r <= 12; r += 2) {
    for (let x = -14; x <= 14; x += 2) {
      for (const y of r === 0 ? [0] : [-r, r]) {
        const pt = { x, y };
        if (validateBuildingPlacement(graph, pt, 0, { precomputedNetwork: precomputed }).valid) {
          return pt;
        }
      }
    }
  }
  return cand;
}

function buildGraphFromSpec(
  nodes: readonly { readonly pos: Point2D; readonly style?: (typeof STARTER_BUILDING_STYLE_IDS)[number]; readonly orientation?: BuildingOrientation }[],
  edges: readonly { readonly from: number; readonly to: number; readonly weight: number }[],
  directed = false,
): GraphData {
  let g = createEmptyGraph({ directed, weighted: true, neighborOrder: 'creation' });
  const ids: string[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    const res = addVertex(g, {
      position: n.pos,
      buildingStyleId: n.style ?? STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length],
      orientation: n.orientation ?? 0,
    });
    if (res.ok) {
      g = res.graph;
      ids.push(res.value.id);
    }
  }
  for (const e of edges) {
    const src = ids[e.from];
    const tgt = ids[e.to];
    if (!src || !tgt) continue;
    const res = addEdge(g, { sourceId: src, targetId: tgt, weight: e.weight });
    if (res.ok) g = res.graph;
  }
  return g;
}

function buildFixtureGraph(fixture: string | null): GraphData {
  if (fixture === 'cross2') {
    return buildGraphFromSpec(
      [
        { pos: { x: -10, y: 0 }, style: 'cottage_terracotta' },
        { pos: { x: 10, y: 0 }, style: 'timber_house' },
        { pos: { x: 0, y: -8 }, style: 'stepped_townhouse' },
        { pos: { x: 0, y: 8 }, style: 'bakery_shop' },
      ],
      [
        { from: 0, to: 1, weight: 4 },
        { from: 2, to: 3, weight: 7 },
      ],
    );
  }

  if (fixture === 'cross3') {
    return buildGraphFromSpec(
      [
        { pos: { x: -10, y: 0 }, style: 'cottage_terracotta' },
        { pos: { x: 10, y: 0 }, style: 'timber_house' },
        { pos: { x: 0, y: -8 }, style: 'stepped_townhouse' },
        { pos: { x: 0, y: 8 }, style: 'bakery_shop' },
        { pos: { x: -8, y: -8 }, style: 'brick_apartment' },
        { pos: { x: 8, y: 8 }, style: 'clock_hall' },
      ],
      [
        { from: 0, to: 1, weight: 4 },
        { from: 2, to: 3, weight: 7 },
        { from: 4, to: 5, weight: 5 },
      ],
    );
  }

  if (fixture === 'cross4') {
    return buildGraphFromSpec(
      [
        { pos: { x: -11, y: 0 }, style: 'cottage_terracotta' },
        { pos: { x: 11, y: 0 }, style: 'timber_house' },
        { pos: { x: 0, y: -9 }, style: 'stepped_townhouse' },
        { pos: { x: 0, y: 9 }, style: 'bakery_shop' },
        { pos: { x: -9, y: -9 }, style: 'brick_apartment' },
        { pos: { x: 9, y: 9 }, style: 'clock_hall' },
        { pos: { x: 9, y: -9 }, style: 'cottage_terracotta' },
        { pos: { x: -9, y: 9 }, style: 'timber_house' },
      ],
      [
        { from: 0, to: 1, weight: 4 },
        { from: 2, to: 3, weight: 7 },
        { from: 4, to: 5, weight: 5 },
        { from: 6, to: 7, weight: 3 },
      ],
    );
  }

  if (fixture === 'cross5') {
    return buildGraphFromSpec(
      [
        { pos: { x: -13, y: 0 }, style: 'cottage_terracotta' },
        { pos: { x: 13, y: 0 }, style: 'timber_house' },
        { pos: { x: 0, y: -9 }, style: 'stepped_townhouse' },
        { pos: { x: 0, y: 9 }, style: 'bakery_shop' },
        { pos: { x: -8, y: -8 }, style: 'brick_apartment' },
        { pos: { x: 8, y: 8 }, style: 'clock_hall' },
        { pos: { x: 8, y: -8 }, style: 'cottage_terracotta' },
        { pos: { x: -8, y: 8 }, style: 'timber_house' },
        { pos: { x: -14, y: -5 }, style: 'bakery_shop' },
        { pos: { x: 14, y: 5 }, style: 'brick_apartment' },
      ],
      [
        { from: 0, to: 1, weight: 4 },
        { from: 2, to: 3, weight: 7 },
        { from: 4, to: 5, weight: 5 },
        { from: 6, to: 7, weight: 3 },
        { from: 8, to: 9, weight: 9 },
      ],
    );
  }

  if (fixture === 'near_miss') {
    return buildGraphFromSpec(
      [
        { pos: { x: -12, y: -3 }, style: 'cottage_terracotta' },
        { pos: { x: 12, y: -3 }, style: 'timber_house' },
        { pos: { x: -12, y: 3 }, style: 'stepped_townhouse' },
        { pos: { x: 12, y: 3 }, style: 'bakery_shop' },
        { pos: { x: 0, y: -4 }, style: 'brick_apartment' },
        { pos: { x: 0, y: 4 }, style: 'clock_hall' },
      ],
      [
        { from: 0, to: 1, weight: 4 },
        { from: 2, to: 3, weight: 6 },
      ],
    );
  }

  if (fixture === 'nearby_two') {
    return buildGraphFromSpec(
      [
        { pos: { x: -13, y: 0 }, style: 'cottage_terracotta' },
        { pos: { x: 13, y: 0 }, style: 'timber_house' },
        { pos: { x: -3, y: -8 }, style: 'stepped_townhouse' },
        { pos: { x: -3, y: 8 }, style: 'bakery_shop' },
        { pos: { x: 3, y: -8 }, style: 'brick_apartment' },
        { pos: { x: 3, y: 8 }, style: 'clock_hall' },
      ],
      [
        { from: 0, to: 1, weight: 4 },
        { from: 2, to: 3, weight: 5 },
        { from: 4, to: 5, weight: 8 },
      ],
    );
  }

  if (fixture === 'planar_k4') {
    return buildGraphFromSpec(
      [
        { pos: { x: 0, y: -8 }, style: 'cottage_terracotta' },
        { pos: { x: -10, y: 7 }, style: 'timber_house' },
        { pos: { x: 10, y: 7 }, style: 'stepped_townhouse' },
        { pos: { x: 0, y: 1 }, style: 'bakery_shop' },
      ],
      [
        { from: 0, to: 1, weight: 3 },
        { from: 1, to: 2, weight: 5 },
        { from: 2, to: 0, weight: 4 },
        { from: 3, to: 0, weight: 2 },
        { from: 3, to: 1, weight: 6 },
        { from: 3, to: 2, weight: 7 },
      ],
    );
  }

  if (fixture === 'k4' || fixture === 'k4_square') {
    return buildGraphFromSpec(
      [
        { pos: { x: -7, y: -7 }, style: 'cottage_terracotta' },
        { pos: { x: 7, y: -7 }, style: 'timber_house' },
        { pos: { x: 7, y: 7 }, style: 'stepped_townhouse' },
        { pos: { x: -7, y: 7 }, style: 'bakery_shop' },
      ],
      [
        { from: 0, to: 1, weight: 3 },
        { from: 1, to: 2, weight: 4 },
        { from: 2, to: 3, weight: 5 },
        { from: 3, to: 0, weight: 6 },
        { from: 0, to: 2, weight: 8 },
        { from: 1, to: 3, weight: 2 },
      ],
    );
  }

  if (fixture === 'k33') {
    return buildGraphFromSpec(
      [
        { pos: { x: -10, y: -7 }, style: 'cottage_terracotta' },
        { pos: { x: 0, y: -7 }, style: 'timber_house' },
        { pos: { x: 10, y: -7 }, style: 'stepped_townhouse' },
        { pos: { x: -10, y: 7 }, style: 'bakery_shop' },
        { pos: { x: 0, y: 7 }, style: 'brick_apartment' },
        { pos: { x: 10, y: 7 }, style: 'clock_hall' },
      ],
      [
        { from: 0, to: 3, weight: 2 },
        { from: 0, to: 4, weight: 4 },
        { from: 0, to: 5, weight: 6 },
        { from: 1, to: 3, weight: 3 },
        { from: 1, to: 4, weight: 5 },
        { from: 1, to: 5, weight: 7 },
        { from: 2, to: 3, weight: 8 },
        { from: 2, to: 4, weight: 1 },
        { from: 2, to: 5, weight: 9 },
      ],
    );
  }

  if (fixture === 'k5') {
    const edges: { from: number; to: number; weight: number }[] = [];
    let w = 2;
    for (let i = 0; i < 5; i++) {
      for (let j = i + 1; j < 5; j++) {
        edges.push({ from: i, to: j, weight: w });
        w = (w % 9) + 1;
      }
    }
    return buildGraphFromSpec(
      [
        { pos: { x: 0, y: -8 }, style: 'cottage_terracotta' },
        { pos: { x: 10, y: -2 }, style: 'timber_house' },
        { pos: { x: 6, y: 8 }, style: 'stepped_townhouse' },
        { pos: { x: -6, y: 8 }, style: 'bakery_shop' },
        { pos: { x: -10, y: -2 }, style: 'brick_apartment' },
      ],
      edges,
    );
  }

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

  if (fixture === 'star_k1_9') {
    const leaves: Point2D[] = [
      { x: -12, y: -8 },
      { x: -4, y: -8 },
      { x: 4, y: -8 },
      { x: 12, y: -8 },
      { x: 12, y: 0 },
      { x: 12, y: 8 },
      { x: 0, y: 8 },
      { x: -12, y: 8 },
      { x: -12, y: 0 },
    ];
    return buildGraphFromSpec(
      [{ pos: { x: 0, y: 0 }, style: 'clock_hall' }, ...leaves.map((pos) => ({ pos }))],
      leaves.map((_, i) => ({ from: 0, to: i + 1, weight: i + 1 })),
    );
  }

  if (fixture === 'star_k1_12') {
    const leaves: Point2D[] = [
      { x: -13, y: -9 },
      { x: -7, y: -9 },
      { x: 0, y: -9 },
      { x: 7, y: -9 },
      { x: 13, y: -9 },
      { x: 13, y: 0 },
      { x: 13, y: 9 },
      { x: 7, y: 9 },
      { x: 0, y: 9 },
      { x: -7, y: 9 },
      { x: -13, y: 9 },
      { x: -13, y: 0 },
    ];
    return buildGraphFromSpec(
      [{ pos: { x: 0, y: 0 }, style: 'clock_hall' }, ...leaves.map((pos) => ({ pos }))],
      leaves.map((_, i) => ({ from: 0, to: i + 1, weight: (i % 9) + 1 })),
    );
  }

  if (fixture === 'directed_reciprocal_crossing') {
    return buildGraphFromSpec(
      [
        { pos: { x: -10, y: 0 }, style: 'cottage_terracotta' },
        { pos: { x: 10, y: 0 }, style: 'timber_house' },
        { pos: { x: 0, y: -8 }, style: 'stepped_townhouse' },
        { pos: { x: 0, y: 8 }, style: 'bakery_shop' },
      ],
      [
        { from: 0, to: 1, weight: 4 },
        { from: 1, to: 0, weight: 7 },
        { from: 2, to: 3, weight: 5 },
      ],
      true,
    );
  }

  if (fixture === 'narrow_corridor_stress') {
    return buildGraphFromSpec(
      [
        { pos: { x: -13, y: -8 }, style: 'cottage_terracotta' },
        { pos: { x: -13, y: -2 }, style: 'timber_house' },
        { pos: { x: -13, y: 3 }, style: 'stepped_townhouse' },
        { pos: { x: -13, y: 8 }, style: 'bakery_shop' },
        { pos: { x: 13, y: -8 }, style: 'brick_apartment' },
        { pos: { x: 13, y: -2 }, style: 'clock_hall' },
        { pos: { x: 13, y: 3 }, style: 'cottage_terracotta' },
        { pos: { x: 13, y: 8 }, style: 'timber_house' },
        { pos: { x: 0, y: -4 }, style: 'brick_apartment' },
        { pos: { x: 0, y: 4 }, style: 'brick_apartment' },
        { pos: { x: 0, y: -9.5 }, style: 'stepped_townhouse' },
        { pos: { x: 0, y: 9.5 }, style: 'stepped_townhouse' },
      ],
      [
        { from: 0, to: 4, weight: 3 },
        { from: 1, to: 5, weight: 5 },
        { from: 2, to: 6, weight: 7 },
        { from: 3, to: 7, weight: 4 },
        { from: 1, to: 6, weight: 8 },
      ],
    );
  }

  if (fixture === 'congested_fallback') {
    return buildGraphFromSpec(
      [
        { pos: { x: -12, y: 0 }, style: 'cottage_terracotta' },
        { pos: { x: 12, y: 0 }, style: 'timber_house' },
        { pos: { x: -4, y: -9 }, style: 'stepped_townhouse' },
        { pos: { x: -4, y: 9 }, style: 'bakery_shop' },
        { pos: { x: 1, y: -9 }, style: 'brick_apartment' },
        { pos: { x: 1, y: 9 }, style: 'clock_hall' },
        { pos: { x: 9, y: -9 }, style: 'cottage_terracotta' },
        { pos: { x: -9, y: 9 }, style: 'timber_house' },
        { pos: { x: -9, y: -9 }, style: 'stepped_townhouse' },
        { pos: { x: 9, y: 9 }, style: 'bakery_shop' },
        { pos: { x: -14, y: -5 }, style: 'brick_apartment' },
        { pos: { x: 14, y: 5 }, style: 'clock_hall' },
      ],
      [
        { from: 0, to: 1, weight: 3 },
        { from: 2, to: 3, weight: 6 },
        { from: 4, to: 5, weight: 5 },
        { from: 6, to: 7, weight: 8 },
        { from: 8, to: 9, weight: 4 },
        { from: 10, to: 11, weight: 9 },
      ],
    );
  }

  if (fixture === 'town12') {
    return buildGraphFromSpec(
      [
        { pos: { x: -12, y: -7 } },
        { pos: { x: -4, y: -7 } },
        { pos: { x: 4, y: -7 } },
        { pos: { x: 12, y: -7 } },
        { pos: { x: -12, y: 0 } },
        { pos: { x: -4, y: 0 } },
        { pos: { x: 4, y: 0 } },
        { pos: { x: 12, y: 0 } },
        { pos: { x: -12, y: 7 } },
        { pos: { x: -4, y: 7 } },
        { pos: { x: 4, y: 7 } },
        { pos: { x: 12, y: 7 } },
      ],
      [
        { from: 0, to: 1, weight: 3 },
        { from: 1, to: 2, weight: 5 },
        { from: 2, to: 3, weight: 2 },
        { from: 0, to: 4, weight: 4 },
        { from: 1, to: 5, weight: 6 },
        { from: 2, to: 6, weight: 3 },
        { from: 3, to: 7, weight: 7 },
        { from: 4, to: 5, weight: 5 },
        { from: 5, to: 6, weight: 4 },
        { from: 6, to: 7, weight: 6 },
        { from: 4, to: 8, weight: 2 },
        { from: 5, to: 9, weight: 8 },
        { from: 6, to: 10, weight: 3 },
        { from: 7, to: 11, weight: 5 },
        { from: 8, to: 9, weight: 4 },
        { from: 9, to: 10, weight: 7 },
        { from: 10, to: 11, weight: 2 },
        { from: 1, to: 6, weight: 9 },
        { from: 2, to: 5, weight: 6 },
      ],
    );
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

function pushUndo(
  stack: readonly HistorySnapshot[],
  graph: GraphData,
  lastAssignedStyleId: string | null,
): readonly HistorySnapshot[] {
  const next = [...stack, { graph, lastAssignedStyleId }];
  return next.length > MAX_UNDO_HISTORY ? next.slice(next.length - MAX_UNDO_HISTORY) : next;
}

export interface GraphStoreState {
  graph: GraphData;
  projectName: string;
  showGrid: boolean;
  activeTool: EditorTool;
  toolboxOpen: boolean;
  toolboxSection: ToolboxSection;
  roadSourceVertexId: string | null;
  placementPreview: PlacementPreviewState | null;
  undoStack: readonly HistorySnapshot[];
  redoStack: readonly HistorySnapshot[];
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

  // Editor & UI actions
  setProjectName: (name: string) => void;
  setActiveTool: (tool: EditorTool) => void;
  setToolboxOpen: (open: boolean) => void;
  toggleToolbox: () => void;
  openToolboxSection: (section: ToolboxSection) => void;
  clearError: () => void;
  cancelActiveMode: () => void;

  // Holographic placement & move preview actions
  updatePlacementPreviewPosition: (worldPoint: Point2D) => void;
  startMovePreview: (vertexId: string) => void;
  rotateActivePreviewOrSelection: (deltaSteps: -1 | 1) => void;
  confirmPlacementPreview: () => boolean;
  cancelPlacementPreview: () => void;

  // Build Road tool helper
  handleRoadToolVertexClick: (vertexId: string) => void;
  startConnectFromVertex: (vertexId: string) => void;

  // Committed graph mutations (all undoable)
  addBuilding: (position: Point2D, buildingStyleId?: string, orientation?: BuildingOrientation) => void;
  connectBuildings: (sourceId: string, targetId: string, weight?: number) => boolean;
  removeBuilding: (vertexId: string) => void;
  removeRoad: (edgeId: string) => void;
  renameBuilding: (vertexId: string, newLabel: string) => boolean;
  rotateBuilding: (vertexId: string, deltaSteps: -1 | 1) => boolean;
  changeBuildingStyle: (vertexId: string, buildingStyleId: string) => boolean;
  editEdgeWeight: (edgeId: string, weight: number) => boolean;
  reverseSelectedEdge: (edgeId: string) => boolean;
  addReciprocalEdge: (edgeId: string) => boolean;
  clearWorld: () => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Selection & hover
  selectVertex: (vertexId: string | null) => void;
  selectEdge: (edgeId: string | null, coLocatedEdgeIds?: readonly string[]) => void;
  setHoveredEdge: (edgeId: string | null, coLocatedEdgeIds?: readonly string[]) => void;
  clearSelection: () => void;

  // View & camera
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
const initialLastStyle =
  initialProto.initialGraph.vertices[initialProto.initialGraph.vertices.length - 1]?.buildingStyleId ?? null;

function createPlacePreview(
  graph: GraphData,
  lastAssignedStyleId: string | null,
  position: Point2D,
  orientation: BuildingOrientation = 0,
): PlacementPreviewState {
  const snapped = snapPointToGrid(position);
  const styleId = pickNextBuildingStyleId(lastAssignedStyleId, STARTER_BUILDING_STYLE_IDS);
  const validation = validateBuildingPlacement(graph, snapped, orientation);
  return {
    mode: 'place',
    movingVertexId: null,
    buildingStyleId: styleId,
    snappedPosition: snapped,
    orientation,
    validation,
    previewRoutes: [],
    previewOctilinearRoutes: [],
  };
}

export const useGraphStore = create<GraphStoreState>((set, get) => ({
  graph: initialProto.initialGraph,
  projectName: 'My Graph',
  showGrid: initialProto.showGrid,
  activeTool: 'select',
  toolboxOpen: false,
  toolboxSection: 'build',
  roadSourceVertexId: null,
  placementPreview: null,
  undoStack: [],
  redoStack: [],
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

  setProjectName: (name) => set({ projectName: name }),

  setActiveTool: (tool) =>
    set((state) => {
      if (tool === 'place') {
        const defaultPos = findNextOpenSlot(state.graph) ?? { x: 0, y: 0 };
        const prevOrientation =
          state.placementPreview?.mode === 'place' ? state.placementPreview.orientation : 0;
        return {
          activeTool: 'place',
          roadSourceVertexId: null,
          selectedVertexId: null,
          selectedEdgeId: null,
          coLocatedEdgeIds: [],
          lastError: null,
          placementPreview: createPlacePreview(
            state.graph,
            state.lastAssignedStyleId,
            defaultPos,
            prevOrientation,
          ),
        };
      }
      return {
        activeTool: tool,
        roadSourceVertexId: null,
        placementPreview: null,
        lastError: null,
      };
    }),

  setToolboxOpen: (open) => set({ toolboxOpen: open }),
  toggleToolbox: () => set((state) => ({ toolboxOpen: !state.toolboxOpen })),
  openToolboxSection: (section) => set({ toolboxOpen: true, toolboxSection: section }),
  clearError: () => set({ lastError: null }),

  cancelActiveMode: () =>
    set((state) => {
      if (state.placementPreview?.mode === 'move') {
        return { placementPreview: null, lastError: null };
      }
      if (state.placementPreview?.mode === 'place' || state.activeTool !== 'select') {
        return {
          activeTool: 'select',
          placementPreview: null,
          roadSourceVertexId: null,
          lastError: null,
        };
      }
      if (state.selectedVertexId || state.selectedEdgeId) {
        return {
          selectedVertexId: null,
          selectedEdgeId: null,
          coLocatedEdgeIds: [],
          lastError: null,
        };
      }
      if (state.toolboxOpen) {
        return { toolboxOpen: false };
      }
      return state;
    }),

  updatePlacementPreviewPosition: (worldPoint) =>
    set((state) => {
      const preview = state.placementPreview;
      if (!preview || preview.mode === 'none') return state;
      const snapped = snapPointToGrid(worldPoint);
      if (
        snapped.x === preview.snappedPosition.x &&
        snapped.y === preview.snappedPosition.y
      ) {
        return state;
      }

      const precomputedNetwork =
        preview.mode === 'move' && preview.movingVertexId
          ? getMoveCheckNetwork(state.graph, preview.movingVertexId)
          : computeOctilinearNetwork(state.graph);
      const validation = validateBuildingPlacement(state.graph, snapped, preview.orientation, {
        ignoreVertexId: preview.movingVertexId,
        precomputedNetwork,
      });
      const previewOctilinearRoutes =
        preview.mode === 'move' && preview.movingVertexId
          ? computeMovePreviewOctilinearRoutes(
              state.graph,
              preview.movingVertexId,
              snapped,
            )
          : [];
      const previewRoutes = mapOctilinearToPreviewRoutes(previewOctilinearRoutes);

      return {
        placementPreview: {
          ...preview,
          snappedPosition: snapped,
          validation,
          previewRoutes,
          previewOctilinearRoutes,
        },
      };
    }),

  startMovePreview: (vertexId) =>
    set((state) => {
      const vertex = state.graph.vertices.find((v) => v.id === vertexId);
      if (!vertex) return state;
      const snapped = snapPointToGrid(vertex.position);
      const precomputedNetwork = getMoveCheckNetwork(state.graph, vertex.id);
      const validation = validateBuildingPlacement(state.graph, snapped, vertex.orientation, {
        ignoreVertexId: vertex.id,
        precomputedNetwork,
      });
      const previewOctilinearRoutes = computeMovePreviewOctilinearRoutes(
        state.graph,
        vertex.id,
        snapped,
      );
      const previewRoutes = mapOctilinearToPreviewRoutes(previewOctilinearRoutes);
      return {
        activeTool: 'select',
        selectedVertexId: vertex.id,
        selectedEdgeId: null,
        coLocatedEdgeIds: [],
        roadSourceVertexId: null,
        lastError: null,
        placementPreview: {
          mode: 'move',
          movingVertexId: vertex.id,
          buildingStyleId: vertex.buildingStyleId,
          snappedPosition: snapped,
          orientation: vertex.orientation,
          validation,
          previewRoutes,
          previewOctilinearRoutes,
        },
      };
    }),

  rotateActivePreviewOrSelection: (deltaSteps) => {
    const state = get();
    if (state.placementPreview && state.placementPreview.mode !== 'none') {
      const preview = state.placementPreview;
      const nextOrientation = stepDiscreteOrientation(preview.orientation, deltaSteps);
      const precomputedNetwork =
        preview.mode === 'move' && preview.movingVertexId
          ? getMoveCheckNetwork(state.graph, preview.movingVertexId)
          : computeOctilinearNetwork(state.graph);
      const validation = validateBuildingPlacement(
        state.graph,
        preview.snappedPosition,
        nextOrientation,
        { ignoreVertexId: preview.movingVertexId, precomputedNetwork },
      );
      // B3 road attachments are rotation-invariant: zero re-routing on Q/E rotation
      set({
        placementPreview: {
          ...preview,
          orientation: nextOrientation,
          validation,
        },
      });
      return;
    }

    if (state.selectedVertexId) {
      state.rotateBuilding(state.selectedVertexId, deltaSteps);
    }
  },

  confirmPlacementPreview: () => {
    const state = get();
    const preview = state.placementPreview;
    if (!preview || preview.mode === 'none') return false;

    if (!preview.validation.valid) {
      set({ lastError: preview.validation.message });
      return false;
    }

    if (preview.mode === 'place') {
      const res = addVertex(state.graph, {
        position: preview.snappedPosition,
        buildingStyleId: preview.buildingStyleId,
        orientation: preview.orientation,
      });
      if (!res.ok) {
        set({ lastError: res.message });
        return false;
      }
      set({
        graph: res.graph,
        undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
        redoStack: [],
        lastAssignedStyleId: res.value.buildingStyleId,
        lastError: null,
        activeTool: 'select',
        placementPreview: null,
        selectedVertexId: null,
        selectedEdgeId: null,
        coLocatedEdgeIds: [],
      });
      return true;
    }

    if (preview.mode === 'move' && preview.movingVertexId) {
      const existing = state.graph.vertices.find((v) => v.id === preview.movingVertexId);
      if (!existing) {
        set({ placementPreview: null });
        return false;
      }
      // No-op if dropped at identical position and orientation
      if (
        existing.position.x === preview.snappedPosition.x &&
        existing.position.y === preview.snappedPosition.y &&
        existing.orientation === preview.orientation
      ) {
        set({ placementPreview: null, lastError: null });
        return true;
      }
      try {
        const res = moveAndRotateVertex(
          state.graph,
          preview.movingVertexId,
          preview.snappedPosition,
          preview.orientation,
        );
        if (!res.ok) {
          set({ lastError: res.message });
          return false;
        }
        const finalNet = computeOctilinearNetwork(res.graph);
        const diag =
          finalNet.clearanceReport.unresolvedRouteCount > 0
            ? `${finalNet.clearanceReport.unresolvedRouteCount} route(s) reached unresolved physical capacity; logical edges preserved.`
            : null;
        set({
          graph: res.graph,
          undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
          redoStack: [],
          placementPreview: null,
          lastError: diag,
        });
        return true;
      } catch (err) {
        set({
          lastError: err instanceof Error ? err.message : 'Failed to compute routes for moved building.',
        });
        return false;
      }
    }

    return false;
  },

  cancelPlacementPreview: () => set({ placementPreview: null, lastError: null }),

  handleRoadToolVertexClick: (vertexId) => {
    const state = get();
    if (!state.roadSourceVertexId) {
      set({ roadSourceVertexId: vertexId, selectedVertexId: vertexId, lastError: null });
      return;
    }
    if (state.roadSourceVertexId === vertexId) {
      set({
        lastError: 'Self-loops are not permitted in simple graphs.',
        roadSourceVertexId: null,
      });
      return;
    }
    const ok = state.connectBuildings(state.roadSourceVertexId, vertexId, 1);
    if (ok) {
      set({ roadSourceVertexId: null, selectedVertexId: null });
    }
  },

  startConnectFromVertex: (vertexId) =>
    set({
      activeTool: 'road',
      roadSourceVertexId: vertexId,
      selectedVertexId: vertexId,
      selectedEdgeId: null,
      coLocatedEdgeIds: [],
      placementPreview: null,
      lastError: null,
    }),

  addBuilding: (position, buildingStyleId, orientation = 0) =>
    set((state) => {
      const style =
        buildingStyleId ??
        pickNextBuildingStyleId(state.lastAssignedStyleId, STARTER_BUILDING_STYLE_IDS);

      const check = validateBuildingPlacement(state.graph, position, orientation);
      const resolvedPosition = check.valid
        ? position
        : (findNextOpenSlot(state.graph) ?? position);

      const res = addVertex(state.graph, {
        position: resolvedPosition,
        buildingStyleId: style,
        orientation,
      });
      if (!res.ok) return { lastError: res.message };
      return {
        graph: res.graph,
        undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
        redoStack: [],
        lastAssignedStyleId: res.value.buildingStyleId,
        lastError: null,
      };
    }),

  connectBuildings: (sourceId, targetId, weight = 1) => {
    const state = get();
    const res = addEdge(state.graph, { sourceId, targetId, weight });
    if (!res.ok) {
      set({ lastError: res.message });
      return false;
    }
    set({
      graph: res.graph,
      undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
      redoStack: [],
      lastError: null,
    });
    return true;
  },

  removeBuilding: (vertexId) =>
    set((state) => {
      const res = removeVertex(state.graph, vertexId);
      if (!res.ok) return { lastError: res.message };
      const stillHasSelectedEdge =
        state.selectedEdgeId !== null && res.graph.edges.some((e) => e.id === state.selectedEdgeId);
      return {
        graph: res.graph,
        undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
        redoStack: [],
        lastError: null,
        selectedVertexId: state.selectedVertexId === vertexId ? null : state.selectedVertexId,
        selectedEdgeId: stillHasSelectedEdge ? state.selectedEdgeId : null,
        coLocatedEdgeIds: stillHasSelectedEdge ? state.coLocatedEdgeIds : [],
        roadSourceVertexId: state.roadSourceVertexId === vertexId ? null : state.roadSourceVertexId,
        placementPreview:
          state.placementPreview?.movingVertexId === vertexId ? null : state.placementPreview,
      };
    }),

  removeRoad: (edgeId) =>
    set((state) => {
      const res = removeEdge(state.graph, edgeId);
      if (!res.ok) return { lastError: res.message };
      return {
        graph: res.graph,
        undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
        redoStack: [],
        lastError: null,
        selectedEdgeId: state.selectedEdgeId === edgeId ? null : state.selectedEdgeId,
        coLocatedEdgeIds: state.selectedEdgeId === edgeId ? [] : state.coLocatedEdgeIds,
        hoveredEdgeId: state.hoveredEdgeId === edgeId ? null : state.hoveredEdgeId,
      };
    }),

  renameBuilding: (vertexId, newLabel) => {
    const state = get();
    const res = renameVertex(state.graph, vertexId, newLabel);
    if (!res.ok) {
      set({ lastError: res.message });
      return false;
    }
    set({
      graph: res.graph,
      undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
      redoStack: [],
      lastError: null,
    });
    return true;
  },

  rotateBuilding: (vertexId, deltaSteps) => {
    const state = get();
    const target = state.graph.vertices.find((v) => v.id === vertexId);
    if (!target) return false;
    const nextOrientation = stepDiscreteOrientation(target.orientation, deltaSteps);
    // B3 rotation is aesthetic-only and cannot invalidate a valid lot placement
    const res = rotateVertex(state.graph, vertexId, nextOrientation);
    if (!res.ok) {
      set({ lastError: res.message });
      return false;
    }
    set({
      graph: res.graph,
      undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
      redoStack: [],
      lastError: null,
    });
    return true;
  },

  changeBuildingStyle: (vertexId, buildingStyleId) => {
    const state = get();
    const res = updateVertexStyle(state.graph, vertexId, buildingStyleId);
    if (!res.ok) {
      set({ lastError: res.message });
      return false;
    }
    set({
      graph: res.graph,
      undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
      redoStack: [],
      lastError: null,
    });
    return true;
  },

  editEdgeWeight: (edgeId, weight) => {
    const state = get();
    const res = updateEdgeWeight(state.graph, edgeId, weight);
    if (!res.ok) {
      set({ lastError: res.message });
      return false;
    }
    set({
      graph: res.graph,
      undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
      redoStack: [],
      lastError: null,
    });
    return true;
  },

  reverseSelectedEdge: (edgeId) => {
    const state = get();
    const res = reverseEdge(state.graph, edgeId);
    if (!res.ok) {
      set({ lastError: res.message });
      return false;
    }
    set({
      graph: res.graph,
      undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
      redoStack: [],
      lastError: null,
    });
    return true;
  },

  addReciprocalEdge: (edgeId) => {
    const state = get();
    const edge = state.graph.edges.find((e) => e.id === edgeId);
    if (!edge) return false;
    return state.connectBuildings(edge.targetId, edge.sourceId, edge.weight);
  },

  clearWorld: () =>
    set((state) => {
      if (state.graph.vertices.length === 0 && state.graph.edges.length === 0) return state;
      const empty = createEmptyGraph(state.graph.settings);
      return {
        graph: empty,
        undoStack: pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId),
        redoStack: [],
        lastAssignedStyleId: null,
        selectedVertexId: null,
        selectedEdgeId: null,
        hoveredEdgeId: null,
        coLocatedEdgeIds: [],
        hoveredTileEdgeIds: [],
        roadSourceVertexId: null,
        placementPreview: null,
        lastError: null,
      };
    }),

  undo: () =>
    set((state) => {
      if (state.undoStack.length === 0) return state;
      const prev = state.undoStack[state.undoStack.length - 1]!;
      const nextUndo = state.undoStack.slice(0, -1);
      const nextRedo = pushUndo(state.redoStack, state.graph, state.lastAssignedStyleId);
      const hasSelectedV =
        state.selectedVertexId !== null &&
        prev.graph.vertices.some((v) => v.id === state.selectedVertexId);
      const hasSelectedE =
        state.selectedEdgeId !== null &&
        prev.graph.edges.some((e) => e.id === state.selectedEdgeId);
      return {
        graph: prev.graph,
        lastAssignedStyleId: prev.lastAssignedStyleId,
        undoStack: nextUndo,
        redoStack: nextRedo,
        placementPreview: null,
        roadSourceVertexId: null,
        selectedVertexId: hasSelectedV ? state.selectedVertexId : null,
        selectedEdgeId: hasSelectedE ? state.selectedEdgeId : null,
        coLocatedEdgeIds: hasSelectedE ? state.coLocatedEdgeIds : [],
        lastError: null,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.redoStack.length === 0) return state;
      const next = state.redoStack[state.redoStack.length - 1]!;
      const nextRedo = state.redoStack.slice(0, -1);
      const nextUndo = pushUndo(state.undoStack, state.graph, state.lastAssignedStyleId);
      const hasSelectedV =
        state.selectedVertexId !== null &&
        next.graph.vertices.some((v) => v.id === state.selectedVertexId);
      const hasSelectedE =
        state.selectedEdgeId !== null &&
        next.graph.edges.some((e) => e.id === state.selectedEdgeId);
      return {
        graph: next.graph,
        lastAssignedStyleId: next.lastAssignedStyleId,
        undoStack: nextUndo,
        redoStack: nextRedo,
        placementPreview: null,
        roadSourceVertexId: null,
        selectedVertexId: hasSelectedV ? state.selectedVertexId : null,
        selectedEdgeId: hasSelectedE ? state.selectedEdgeId : null,
        coLocatedEdgeIds: hasSelectedE ? state.coLocatedEdgeIds : [],
        lastError: null,
      };
    }),

  selectVertex: (vertexId) =>
    set({
      selectedVertexId: vertexId,
      selectedEdgeId: null,
      coLocatedEdgeIds: [],
      lastError: null,
    }),

  selectEdge: (edgeId, coLocatedEdgeIds = []) =>
    set({
      selectedVertexId: null,
      selectedEdgeId: edgeId,
      coLocatedEdgeIds: edgeId ? (coLocatedEdgeIds.length > 0 ? coLocatedEdgeIds : [edgeId]) : [],
      lastError: null,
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
      undoStack: [],
      redoStack: [],
      lastAssignedStyleId: lastStyle,
      lastError: null,
      selectedVertexId: null,
      selectedEdgeId: null,
      hoveredEdgeId: null,
      coLocatedEdgeIds: [],
      hoveredTileEdgeIds: [],
      roadSourceVertexId: null,
      placementPreview: null,
    });
  },
}));
