import { create } from 'zustand';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
  removeVertex,
  type GraphData,
  type Point2D,
} from '../core/graph/index.ts';

const STARTER_STYLES = ['cottage_terracotta', 'timber_house'] as const;

export function createStarterGraph(): GraphData {
  let graph = createEmptyGraph({ directed: false, weighted: false, neighborOrder: 'creation' });
  const a = addVertex(graph, {
    position: { x: -5, y: -2 },
    buildingStyleId: 'cottage_terracotta',
  });
  if (a.ok) graph = a.graph;

  const b = addVertex(graph, {
    position: { x: 5, y: 2 },
    buildingStyleId: 'timber_house',
  });
  if (b.ok) graph = b.graph;

  if (a.ok && b.ok) {
    const road = addEdge(graph, { sourceId: a.value.id, targetId: b.value.id, weight: 1 });
    if (road.ok) graph = road.graph;
  }

  return graph;
}

interface GraphStoreState {
  graph: GraphData;
  lastError: string | null;
  addBuilding: (position: Point2D, buildingStyleId?: string) => void;
  connectBuildings: (sourceId: string, targetId: string, weight?: number) => void;
  removeBuilding: (vertexId: string) => void;
  resetStarterTown: () => void;
}

export const useGraphStore = create<GraphStoreState>((set) => ({
  graph: createStarterGraph(),
  lastError: null,

  addBuilding: (position, buildingStyleId) =>
    set((state) => {
      const style =
        buildingStyleId ?? STARTER_STYLES[state.graph.vertices.length % STARTER_STYLES.length];
      const res = addVertex(state.graph, { position, buildingStyleId: style });
      if (!res.ok) return { lastError: res.message };
      return { graph: res.graph, lastError: null };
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

  resetStarterTown: () => set({ graph: createStarterGraph(), lastError: null }),
}));
