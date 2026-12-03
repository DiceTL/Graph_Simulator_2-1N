import {
  addEdge,
  addVertex,
  createEmptyGraph,
  STARTER_BUILDING_STYLE_IDS,
  type BuildingOrientation,
  type GraphData,
  type Point2D,
} from '../../../core/graph/index.ts';
import type { BoardPreset, PrototypeFixtureDefinition, PrototypeFixtureId } from './types.ts';

interface NodeSpec {
  readonly pos: Point2D;
  readonly label?: string;
  readonly style?: (typeof STARTER_BUILDING_STYLE_IDS)[number];
  readonly orientation?: BuildingOrientation;
}

interface EdgeSpec {
  readonly from: number;
  readonly to: number;
  readonly weight: number;
}

function makeGraph(
  nodes: readonly NodeSpec[],
  edges: readonly EdgeSpec[],
  options?: {
    readonly directed?: boolean;
    readonly weighted?: boolean;
    readonly defaultOrientation?: BuildingOrientation;
  },
): GraphData {
  let g = createEmptyGraph({
    directed: options?.directed ?? false,
    weighted: options?.weighted ?? true,
    neighborOrder: 'creation',
  });
  const ids: string[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    const style = n.style ?? STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length]!;
    const orientation = n.orientation ?? options?.defaultOrientation ?? 0;
    const res = addVertex(g, {
      position: n.pos,
      label: n.label,
      buildingStyleId: style,
      orientation,
    });
    if (!res.ok) {
      throw new Error(`Fixture vertex ${i} invalid: ${res.message}`);
    }
    g = res.graph;
    ids.push(res.value.id);
  }
  for (const e of edges) {
    const sourceId = ids[e.from];
    const targetId = ids[e.to];
    if (!sourceId || !targetId) {
      throw new Error(`Fixture edge (${e.from}, ${e.to}) references missing index.`);
    }
    const res = addEdge(g, { sourceId, targetId, weight: e.weight });
    if (!res.ok) {
      throw new Error(`Fixture edge (${e.from}, ${e.to}) invalid: ${res.message}`);
    }
    g = res.graph;
  }
  return g;
}

function scaleForBoard(p: Point2D, board?: BoardPreset): Point2D {
  if (board !== 'B2') return p;
  // Mildly expand onto the 40x28 board while preserving exact integer coordinates and geometry
  return {
    x: Math.round(p.x * (17 / 14)),
    y: Math.round(p.y * (11 / 9)),
  };
}

export const PROTOTYPE_FIXTURES: readonly PrototypeFixtureDefinition[] = [
  // --- Group A: CrossingZoneShowcase (7 individually focusable cases) ---
  {
    id: 'cross2',
    category: 'crossing_showcase',
    name: 'Cross 2 (Two-Route)',
    description: 'Two independent orthogonal routes crossing cleanly at (0, 0).',
    defaultZoom: 0.72,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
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
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'cross3',
    category: 'crossing_showcase',
    name: 'Cross 3 (Three-Route)',
    description: 'Three independent octilinear routes (0°, 90°, 45°) crossing at (0, 0).',
    defaultZoom: 0.7,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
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
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'cross4',
    category: 'crossing_showcase',
    name: 'Cross 4 (Four-Route)',
    description: 'All four octilinear axes (0°, 45°, 90°, 135°) intersecting at (0, 0).',
    defaultZoom: 0.68,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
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
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'cross5',
    category: 'crossing_showcase',
    name: 'Cross 5 (Five-Route Cluster / Overpass)',
    description:
      'Four octilinear axes crossing at (0, 0) plus a 5th route shifted onto a parallel track across the central cluster, triggering explicit overpass fallback.',
    defaultZoom: 0.65,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
        [
          { pos: { x: -13, y: 0 }, style: 'cottage_terracotta' }, // A: E-W z=0
          { pos: { x: 13, y: 0 }, style: 'timber_house' }, // B: E-W z=0
          { pos: { x: 0, y: -9 }, style: 'stepped_townhouse' }, // C: N-S x=0
          { pos: { x: 0, y: 9 }, style: 'bakery_shop' }, // D: N-S x=0
          { pos: { x: -8, y: -8 }, style: 'brick_apartment' }, // E: NW-SE
          { pos: { x: 8, y: 8 }, style: 'clock_hall' }, // F: NW-SE
          { pos: { x: 8, y: -8 }, style: 'cottage_terracotta' }, // G: NE-SW
          { pos: { x: -8, y: 8 }, style: 'timber_house' }, // H: NE-SW
          { pos: { x: -14, y: -5 }, style: 'bakery_shop' }, // I: 5th route (shifted parallel across center)
          { pos: { x: 14, y: 5 }, style: 'brick_apartment' }, // J: 5th route
        ],
        [
          { from: 0, to: 1, weight: 4 },
          { from: 2, to: 3, weight: 7 },
          { from: 4, to: 5, weight: 5 },
          { from: 6, to: 7, weight: 3 },
          { from: 8, to: 9, weight: 9 },
        ],
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'near_miss',
    category: 'crossing_showcase',
    name: 'Near-Miss (Zero Crossing Zone)',
    description:
      'Two independent routes guided through a narrow central pass with visible separation and zero Crossing Zone.',
    defaultZoom: 0.72,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
        [
          { pos: { x: -12, y: -3 }, style: 'cottage_terracotta' }, // A
          { pos: { x: 12, y: -3 }, style: 'timber_house' }, // B
          { pos: { x: -12, y: 3 }, style: 'stepped_townhouse' }, // C
          { pos: { x: 12, y: 3 }, style: 'bakery_shop' }, // D
          { pos: { x: 0, y: -4 }, style: 'brick_apartment' }, // E (north guide)
          { pos: { x: 0, y: 4 }, style: 'clock_hall' }, // F (south guide)
        ],
        [
          { from: 0, to: 1, weight: 4 },
          { from: 2, to: 3, weight: 6 },
        ],
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'nearby_two',
    category: 'crossing_showcase',
    name: 'Nearby Separate Crossing Zones',
    description:
      'One E-W route crossed by two distinct N-S routes separated cleanly into two disjoint Crossing Zones.',
    defaultZoom: 0.7,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
        [
          { pos: { x: -13, y: 0 }, style: 'cottage_terracotta' }, // A
          { pos: { x: 13, y: 0 }, style: 'timber_house' }, // B
          { pos: { x: -3, y: -8 }, style: 'stepped_townhouse' }, // C
          { pos: { x: -3, y: 8 }, style: 'bakery_shop' }, // D
          { pos: { x: 3, y: -8 }, style: 'brick_apartment' }, // E
          { pos: { x: 3, y: 8 }, style: 'clock_hall' }, // F
        ],
        [
          { from: 0, to: 1, weight: 4 },
          { from: 2, to: 3, weight: 5 },
          { from: 4, to: 5, weight: 8 },
        ],
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'congested_fallback',
    category: 'crossing_showcase',
    name: 'Congested Crossing (Overpass Fallback)',
    description:
      'Six independent routes forced across a guide-bounded central corridor, triggering explicit overpass fallback.',
    defaultZoom: 0.65,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
        [
          { pos: { x: -12, y: 0 }, style: 'cottage_terracotta' }, // A (E-W z=0)
          { pos: { x: 12, y: 0 }, style: 'timber_house' }, // B
          { pos: { x: -5, y: -9 }, style: 'stepped_townhouse' }, // C (shifted N-S crossing cluster)
          { pos: { x: -5, y: 9 }, style: 'bakery_shop' }, // D
          { pos: { x: 0, y: -9 }, style: 'brick_apartment' }, // E (N-S x=0)
          { pos: { x: 0, y: 9 }, style: 'clock_hall' }, // F
          { pos: { x: 7, y: -9 }, style: 'cottage_terracotta' }, // G (NE-SW)
          { pos: { x: -7, y: 9 }, style: 'timber_house' }, // H
          { pos: { x: -10, y: -9 }, style: 'stepped_townhouse' }, // I (NW-SE)
          { pos: { x: 10, y: 9 }, style: 'bakery_shop' }, // J
          { pos: { x: -14, y: -5 }, style: 'brick_apartment' }, // K (6th chord -> overpass fallback)
          { pos: { x: 14, y: 5 }, style: 'clock_hall' }, // L
        ],
        [
          { from: 0, to: 1, weight: 3 },
          { from: 2, to: 3, weight: 6 },
          { from: 4, to: 5, weight: 5 },
          { from: 6, to: 7, weight: 8 },
          { from: 8, to: 9, weight: 4 },
          { from: 10, to: 11, weight: 9 },
        ],
        { defaultOrientation: buildingRotation },
      ),
  },

  // --- Group B/C: Representative Graphs ---
  {
    id: 'planar_k4',
    category: 'representative_graph',
    name: 'Planar K4 (0 Crossings)',
    description: 'Planar drawing of K4 (outer triangle + interior vertex) producing zero crossings.',
    defaultZoom: 0.68,
    build: ({ board, buildingRotation } = {}) =>
      makeGraph(
        [
          { pos: scaleForBoard({ x: 0, y: -8 }, board), style: 'cottage_terracotta' },
          { pos: scaleForBoard({ x: -10, y: 7 }, board), style: 'timber_house' },
          { pos: scaleForBoard({ x: 10, y: 7 }, board), style: 'stepped_townhouse' },
          { pos: scaleForBoard({ x: 0, y: 1 }, board), style: 'bakery_shop' },
        ],
        [
          { from: 0, to: 1, weight: 3 },
          { from: 1, to: 2, weight: 5 },
          { from: 2, to: 0, weight: 4 },
          { from: 3, to: 0, weight: 2 },
          { from: 3, to: 1, weight: 6 },
          { from: 3, to: 2, weight: 7 },
        ],
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'k4_square',
    category: 'representative_graph',
    name: 'K4 Square (1 Crossing)',
    description: 'Convex square K4 (14×14) with 45° diagonals crossing cleanly at (0, 0).',
    defaultZoom: 0.68,
    build: ({ board, buildingRotation } = {}) =>
      makeGraph(
        [
          { pos: scaleForBoard({ x: -7, y: -7 }, board), style: 'cottage_terracotta' },
          { pos: scaleForBoard({ x: 7, y: -7 }, board), style: 'timber_house' },
          { pos: scaleForBoard({ x: 7, y: 7 }, board), style: 'stepped_townhouse' },
          { pos: scaleForBoard({ x: -7, y: 7 }, board), style: 'bakery_shop' },
        ],
        [
          { from: 0, to: 1, weight: 3 },
          { from: 1, to: 2, weight: 4 },
          { from: 2, to: 3, weight: 5 },
          { from: 3, to: 0, weight: 6 },
          { from: 0, to: 2, weight: 8 },
          { from: 1, to: 3, weight: 2 },
        ],
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'k33',
    category: 'representative_graph',
    name: 'K3,3 (Two-Row Bipartite)',
    description:
      'Classic two-row bipartite K3,3 drawing (cr(K3,3)=1 theoretically; two-row straight drawing has 9 pairwise crossings).',
    defaultZoom: 0.64,
    build: ({ board, buildingRotation } = {}) =>
      makeGraph(
        [
          { pos: scaleForBoard({ x: -10, y: -7 }, board), style: 'cottage_terracotta' },
          { pos: scaleForBoard({ x: 0, y: -7 }, board), style: 'timber_house' },
          { pos: scaleForBoard({ x: 10, y: -7 }, board), style: 'stepped_townhouse' },
          { pos: scaleForBoard({ x: -10, y: 7 }, board), style: 'bakery_shop' },
          { pos: scaleForBoard({ x: 0, y: 7 }, board), style: 'brick_apartment' },
          { pos: scaleForBoard({ x: 10, y: 7 }, board), style: 'clock_hall' },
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
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'k5',
    category: 'representative_graph',
    name: 'K5 (Convex Pentagon)',
    description:
      'Complete graph K5 in convex pentagon layout (cr(K5)=1 theoretically; convex straight drawing has 5 crossings).',
    defaultZoom: 0.64,
    build: ({ board, buildingRotation } = {}) => {
      const nodes: NodeSpec[] = [
        { pos: scaleForBoard({ x: 0, y: -8 }, board), style: 'cottage_terracotta' },
        { pos: scaleForBoard({ x: 10, y: -2 }, board), style: 'timber_house' },
        { pos: scaleForBoard({ x: 6, y: 8 }, board), style: 'stepped_townhouse' },
        { pos: scaleForBoard({ x: -6, y: 8 }, board), style: 'bakery_shop' },
        { pos: scaleForBoard({ x: -10, y: -2 }, board), style: 'brick_apartment' },
      ];
      const edges: EdgeSpec[] = [];
      let w = 2;
      for (let i = 0; i < 5; i++) {
        for (let j = i + 1; j < 5; j++) {
          edges.push({ from: i, to: j, weight: w });
          w = (w % 9) + 1;
        }
      }
      return makeGraph(nodes, edges, { defaultOrientation: buildingRotation });
    },
  },
  {
    id: 'k6',
    category: 'representative_graph',
    name: 'K6 (Convex Hexagon)',
    description:
      'Complete graph K6 in convex hexagon layout (cr(K6)=3 theoretically; convex straight drawing has 15 pairwise crossings).',
    defaultZoom: 0.62,
    build: ({ board, buildingRotation } = {}) => {
      const nodes: NodeSpec[] = [
        { pos: scaleForBoard({ x: -10, y: -6 }, board), style: 'cottage_terracotta' },
        { pos: scaleForBoard({ x: 0, y: -8 }, board), style: 'timber_house' },
        { pos: scaleForBoard({ x: 10, y: -6 }, board), style: 'stepped_townhouse' },
        { pos: scaleForBoard({ x: 10, y: 6 }, board), style: 'bakery_shop' },
        { pos: scaleForBoard({ x: 0, y: 8 }, board), style: 'brick_apartment' },
        { pos: scaleForBoard({ x: -10, y: 6 }, board), style: 'clock_hall' },
      ];
      const edges: EdgeSpec[] = [];
      let w = 2;
      for (let i = 0; i < 6; i++) {
        for (let j = i + 1; j < 6; j++) {
          edges.push({ from: i, to: j, weight: w });
          w = (w % 9) + 1;
        }
      }
      return makeGraph(nodes, edges, { defaultOrientation: buildingRotation });
    },
  },
  {
    id: 'directed_reciprocal_crossing',
    category: 'representative_graph',
    name: 'Directed Reciprocal Crossing',
    description:
      'Reciprocal directed pair (A → B | 4, B → A | 7) on adjacent lanes crossing single directed edge (C → D | 5).',
    defaultZoom: 0.7,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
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
        { directed: true, weighted: true, defaultOrientation: buildingRotation },
      ),
  },

  // --- Group D: Building Access & Capacity ---
  {
    id: 'star_k1_9',
    category: 'packing_capacity',
    name: 'Star K1,9 (Degree 9 Hub)',
    description: '10 vertices (1 center hub + 9 outer leaves), testing hub degree 9 (> 8) with zero merging.',
    defaultZoom: 0.6,
    build: ({ board, buildingRotation } = {}) => {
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
      const nodes: NodeSpec[] = [
        { pos: { x: 0, y: 0 }, style: 'clock_hall' },
        ...leaves.map((p, i) => ({
          pos: scaleForBoard(p, board),
          style: STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length]!,
        })),
      ];
      const edges: EdgeSpec[] = leaves.map((_, i) => ({ from: 0, to: i + 1, weight: i + 1 }));
      return makeGraph(nodes, edges, { defaultOrientation: buildingRotation });
    },
  },
  {
    id: 'star_k1_12',
    category: 'packing_capacity',
    name: 'Star K1,12 (Degree 12 Hub)',
    description:
      '13 vertices (1 center hub + 12 outer leaves), stressing perimeter slot density and non-merging fan-out.',
    defaultZoom: 0.58,
    build: ({ board, buildingRotation } = {}) => {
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
      const nodes: NodeSpec[] = [
        { pos: { x: 0, y: 0 }, style: 'clock_hall' },
        ...leaves.map((p, i) => ({
          pos: scaleForBoard(p, board),
          style: STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length]!,
        })),
      ];
      const edges: EdgeSpec[] = leaves.map((_, i) => ({ from: 0, to: i + 1, weight: (i % 9) + 1 }));
      return makeGraph(nodes, edges, { defaultOrientation: buildingRotation });
    },
  },
  {
    id: 'narrow_corridor_stress',
    category: 'packing_capacity',
    name: 'Narrow Corridor Stress',
    description:
      'Five independent routes squeezed between flanking obstacle walls to test narrowing, parallel tracks, and grade separation.',
    defaultZoom: 0.62,
    build: ({ buildingRotation } = {}) =>
      makeGraph(
        [
          // Left bank (4 buildings)
          { pos: { x: -13, y: -8 }, style: 'cottage_terracotta' }, // A (0)
          { pos: { x: -13, y: -2 }, style: 'timber_house' }, // B (1)
          { pos: { x: -13, y: 3 }, style: 'stepped_townhouse' }, // C (2)
          { pos: { x: -13, y: 8 }, style: 'bakery_shop' }, // D (3)
          // Right bank (4 buildings)
          { pos: { x: 13, y: -8 }, style: 'brick_apartment' }, // E (4)
          { pos: { x: 13, y: -2 }, style: 'clock_hall' }, // F (5)
          { pos: { x: 13, y: 3 }, style: 'cottage_terracotta' }, // G (6)
          { pos: { x: 13, y: 8 }, style: 'timber_house' }, // H (7)
          // Central corridor walls leaving z in [-1.8, +1.8] clear (outer blockades close top/bottom bypasses)
          { pos: { x: 0, y: -4 }, style: 'brick_apartment' }, // I (8)
          { pos: { x: 0, y: 4 }, style: 'brick_apartment' }, // J (9)
          { pos: { x: 0, y: -9.5 }, style: 'stepped_townhouse' }, // K (10)
          { pos: { x: 0, y: 9.5 }, style: 'stepped_townhouse' }, // L (11)
        ],
        [
          { from: 0, to: 4, weight: 3 },
          { from: 1, to: 5, weight: 5 },
          { from: 2, to: 6, weight: 7 },
          { from: 3, to: 7, weight: 4 },
          { from: 1, to: 6, weight: 8 },
        ],
        { defaultOrientation: buildingRotation },
      ),
  },
  {
    id: 'town12',
    category: 'packing_capacity',
    name: '12-Building Town Packing',
    description:
      'Realistic 12-building mixed-degree town (all 6 styles) testing full-board framing, packing capacity, and 0° vs 45° rotation invariance.',
    defaultZoom: 0.58,
    build: ({ board, buildingRotation } = {}) => {
      const grid: Point2D[] = [
        { x: -12, y: -7 }, // 0: A
        { x: -4, y: -7 }, // 1: B
        { x: 4, y: -7 }, // 2: C
        { x: 12, y: -7 }, // 3: D
        { x: -12, y: 0 }, // 4: E
        { x: -4, y: 0 }, // 5: F (central hub, deg 5)
        { x: 4, y: 0 }, // 6: G (central hub, deg 5)
        { x: 12, y: 0 }, // 7: H
        { x: -12, y: 7 }, // 8: I
        { x: -4, y: 7 }, // 9: J
        { x: 4, y: 7 }, // 10: K
        { x: 12, y: 7 }, // 11: L
      ];
      const nodes: NodeSpec[] = grid.map((p, i) => ({
        pos: scaleForBoard(p, board),
        style: STARTER_BUILDING_STYLE_IDS[i % STARTER_BUILDING_STYLE_IDS.length]!,
      }));
      const edges: EdgeSpec[] = [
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
        // Two diagonal chords creating realistic town crossings
        { from: 1, to: 6, weight: 9 },
        { from: 2, to: 5, weight: 6 },
      ];
      return makeGraph(nodes, edges, { defaultOrientation: buildingRotation });
    },
  },
];

export function getPrototypeFixture(id: PrototypeFixtureId): PrototypeFixtureDefinition {
  const found = PROTOTYPE_FIXTURES.find((f) => f.id === id);
  if (!found) {
    throw new Error(`Unknown prototype fixture "${id}".`);
  }
  return found;
}
