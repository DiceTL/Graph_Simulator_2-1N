import { seqToDefaultLabel, validateVertexLabel } from './labels.ts';
import {
  DISCRETE_ORIENTATIONS,
  type BuildingOrientation,
  type Edge,
  type GraphData,
  type GraphErrorCode,
  type GraphResult,
  type GraphSettings,
  type Point2D,
  type Vertex,
} from './types.ts';

export const DEFAULT_BUILDING_STYLE_ID = 'cottage_terracotta';
export const DEFAULT_BUILDING_ORIENTATION: BuildingOrientation = 0;
export const MIN_EDGE_WEIGHT = 1;
export const MAX_EDGE_WEIGHT = 99;

export function isValidOrientation(value: number): value is BuildingOrientation {
  return (
    Number.isFinite(value) &&
    (DISCRETE_ORIENTATIONS as readonly number[]).includes(value)
  );
}

function fail<T = void>(code: GraphErrorCode, message: string): GraphResult<T> {
  return { ok: false, code, message };
}

function isValidPosition(pos: Point2D): boolean {
  return Number.isFinite(pos.x) && Number.isFinite(pos.y);
}

function isValidWeight(weight: number): boolean {
  return Number.isInteger(weight) && weight >= MIN_EDGE_WEIGHT && weight <= MAX_EDGE_WEIGHT;
}

/** Create an empty GraphData instance with default or overridden settings. */
export function createEmptyGraph(settings?: Partial<GraphSettings>): GraphData {
  return {
    settings: {
      directed: settings?.directed ?? false,
      weighted: settings?.weighted ?? false,
      neighborOrder: settings?.neighborOrder ?? 'creation',
    },
    counters: {
      nextVertexSeq: 1,
      nextEdgeSeq: 1,
    },
    vertices: [],
    edges: [],
  };
}

export interface AddVertexInput {
  readonly position: Point2D;
  readonly buildingStyleId?: string;
  readonly label?: string;
  readonly orientation?: BuildingOrientation;
}

/** Add a new vertex with a stable internal ID and non-recycled monotonic sequence/label. */
export function addVertex(graph: GraphData, input: AddVertexInput): GraphResult<Vertex> {
  if (!isValidPosition(input.position)) {
    return fail('INVALID_POSITION', 'Vertex position must have finite x and y coordinates.');
  }

  const orientation = input.orientation ?? DEFAULT_BUILDING_ORIENTATION;
  if (!isValidOrientation(orientation)) {
    return fail(
      'INVALID_ORIENTATION',
      `Vertex orientation must be one of: ${DISCRETE_ORIENTATIONS.join(', ')}.`,
    );
  }

  let seq = graph.counters.nextVertexSeq;
  let resolvedLabel: string;

  if (input.label !== undefined) {
    const check = validateVertexLabel(input.label, graph.vertices);
    if (!check.ok) return fail(check.code, check.message);
    resolvedLabel = check.label;
  } else {
    // Advance past any default label already claimed by a manual rename.
    while (true) {
      const candidate = seqToDefaultLabel(seq);
      const check = validateVertexLabel(candidate, graph.vertices);
      if (check.ok) {
        resolvedLabel = check.label;
        break;
      }
      seq += 1;
    }
  }

  const vertex: Vertex = {
    id: `v_${seq}`,
    label: resolvedLabel,
    createdAtSeq: seq,
    position: { x: input.position.x, y: input.position.y },
    buildingStyleId: input.buildingStyleId ?? DEFAULT_BUILDING_STYLE_ID,
    orientation,
  };

  return {
    ok: true,
    value: vertex,
    graph: {
      ...graph,
      counters: {
        ...graph.counters,
        nextVertexSeq: seq + 1,
      },
      vertices: [...graph.vertices, vertex],
    },
  };
}

/** Atomically remove a vertex and all incident edges without recycling IDs or labels. */
export function removeVertex(graph: GraphData, vertexId: string): GraphResult<Vertex> {
  const target = graph.vertices.find((v) => v.id === vertexId);
  if (!target) {
    return fail('VERTEX_NOT_FOUND', `Vertex "${vertexId}" does not exist.`);
  }

  return {
    ok: true,
    value: target,
    graph: {
      ...graph,
      vertices: graph.vertices.filter((v) => v.id !== vertexId),
      edges: graph.edges.filter((e) => e.sourceId !== vertexId && e.targetId !== vertexId),
    },
  };
}

/** Rename an existing vertex while preserving its stable ID, sequence, and edges. */
export function renameVertex(graph: GraphData, vertexId: string, newLabel: string): GraphResult<Vertex> {
  const target = graph.vertices.find((v) => v.id === vertexId);
  if (!target) {
    return fail('VERTEX_NOT_FOUND', `Vertex "${vertexId}" does not exist.`);
  }

  const check = validateVertexLabel(newLabel, graph.vertices, vertexId);
  if (!check.ok) return fail(check.code, check.message);

  const updated: Vertex = { ...target, label: check.label };
  return {
    ok: true,
    value: updated,
    graph: {
      ...graph,
      vertices: graph.vertices.map((v) => (v.id === vertexId ? updated : v)),
    },
  };
}

/** Move a vertex to a new 2D ground position without altering ID, label, or connectivity. */
export function moveVertex(graph: GraphData, vertexId: string, position: Point2D): GraphResult<Vertex> {
  if (!isValidPosition(position)) {
    return fail('INVALID_POSITION', 'Vertex position must have finite x and y coordinates.');
  }

  const target = graph.vertices.find((v) => v.id === vertexId);
  if (!target) {
    return fail('VERTEX_NOT_FOUND', `Vertex "${vertexId}" does not exist.`);
  }

  const updated: Vertex = {
    ...target,
    position: { x: position.x, y: position.y },
  };

  return {
    ok: true,
    value: updated,
    graph: {
      ...graph,
      vertices: graph.vertices.map((v) => (v.id === vertexId ? updated : v)),
    },
  };
}

/** Rotate a vertex to one of the 8 discrete orientations without altering ID, label, or connectivity. */
export function rotateVertex(
  graph: GraphData,
  vertexId: string,
  orientation: BuildingOrientation,
): GraphResult<Vertex> {
  if (!isValidOrientation(orientation)) {
    return fail(
      'INVALID_ORIENTATION',
      `Vertex orientation must be one of: ${DISCRETE_ORIENTATIONS.join(', ')}.`,
    );
  }

  const target = graph.vertices.find((v) => v.id === vertexId);
  if (!target) {
    return fail('VERTEX_NOT_FOUND', `Vertex "${vertexId}" does not exist.`);
  }

  const updated: Vertex = {
    ...target,
    orientation,
  };

  return {
    ok: true,
    value: updated,
    graph: {
      ...graph,
      vertices: graph.vertices.map((v) => (v.id === vertexId ? updated : v)),
    },
  };
}

/** Update a vertex's position and discrete orientation atomically. */
export function moveAndRotateVertex(
  graph: GraphData,
  vertexId: string,
  position: Point2D,
  orientation: BuildingOrientation,
): GraphResult<Vertex> {
  if (!isValidPosition(position)) {
    return fail('INVALID_POSITION', 'Vertex position must have finite x and y coordinates.');
  }
  if (!isValidOrientation(orientation)) {
    return fail(
      'INVALID_ORIENTATION',
      `Vertex orientation must be one of: ${DISCRETE_ORIENTATIONS.join(', ')}.`,
    );
  }
  const target = graph.vertices.find((v) => v.id === vertexId);
  if (!target) {
    return fail('VERTEX_NOT_FOUND', `Vertex "${vertexId}" does not exist.`);
  }

  const updated: Vertex = {
    ...target,
    position: { x: position.x, y: position.y },
    orientation,
  };

  return {
    ok: true,
    value: updated,
    graph: {
      ...graph,
      vertices: graph.vertices.map((v) => (v.id === vertexId ? updated : v)),
    },
  };
}

/** Update a vertex's cosmetic buildingStyleId without altering ID, label, or connectivity. */
export function updateVertexStyle(
  graph: GraphData,
  vertexId: string,
  buildingStyleId: string,
): GraphResult<Vertex> {
  const target = graph.vertices.find((v) => v.id === vertexId);
  if (!target) {
    return fail('VERTEX_NOT_FOUND', `Vertex "${vertexId}" does not exist.`);
  }

  const updated: Vertex = {
    ...target,
    buildingStyleId,
  };

  return {
    ok: true,
    value: updated,
    graph: {
      ...graph,
      vertices: graph.vertices.map((v) => (v.id === vertexId ? updated : v)),
    },
  };
}

/** Reverse a directed edge's direction if the reverse edge does not already exist. */
export function reverseEdge(graph: GraphData, edgeId: string): GraphResult<Edge> {
  const target = graph.edges.find((e) => e.id === edgeId);
  if (!target) {
    return fail('EDGE_NOT_FOUND', `Edge "${edgeId}" does not exist.`);
  }

  if (graph.settings.directed) {
    const hasReverse = graph.edges.some(
      (e) => e.id !== edgeId && e.sourceId === target.targetId && e.targetId === target.sourceId,
    );
    if (hasReverse) {
      return fail(
        'PARALLEL_EDGE',
        `A directed edge from "${target.targetId}" to "${target.sourceId}" already exists.`,
      );
    }
  }

  const updated: Edge = {
    ...target,
    sourceId: target.targetId,
    targetId: target.sourceId,
  };

  return {
    ok: true,
    value: updated,
    graph: {
      ...graph,
      edges: graph.edges.map((e) => (e.id === edgeId ? updated : e)),
    },
  };
}

export interface AddEdgeInput {
  readonly sourceId: string;
  readonly targetId: string;
  readonly weight?: number;
}

/** Add a simple-graph edge, enforcing no self-loops, no same-direction parallel edges, and weight 1..99. */
export function addEdge(graph: GraphData, input: AddEdgeInput): GraphResult<Edge> {
  const { sourceId, targetId } = input;
  const weight = input.weight ?? MIN_EDGE_WEIGHT;

  if (sourceId === targetId) {
    return fail('SELF_LOOP', 'Self-loops are not permitted in simple graphs.');
  }

  const hasSource = graph.vertices.some((v) => v.id === sourceId);
  if (!hasSource) {
    return fail('VERTEX_NOT_FOUND', `Source vertex "${sourceId}" does not exist.`);
  }

  const hasTarget = graph.vertices.some((v) => v.id === targetId);
  if (!hasTarget) {
    return fail('VERTEX_NOT_FOUND', `Target vertex "${targetId}" does not exist.`);
  }

  if (!isValidWeight(weight)) {
    return fail(
      'INVALID_WEIGHT',
      `Edge weight must be an integer between ${MIN_EDGE_WEIGHT} and ${MAX_EDGE_WEIGHT}.`,
    );
  }

  const isParallel = graph.edges.some((e) => {
    if (graph.settings.directed) {
      return e.sourceId === sourceId && e.targetId === targetId;
    }
    return (
      (e.sourceId === sourceId && e.targetId === targetId) ||
      (e.sourceId === targetId && e.targetId === sourceId)
    );
  });

  if (isParallel) {
    return fail(
      'PARALLEL_EDGE',
      graph.settings.directed
        ? `A directed edge from "${sourceId}" to "${targetId}" already exists.`
        : `An undirected edge between "${sourceId}" and "${targetId}" already exists.`,
    );
  }

  const seq = graph.counters.nextEdgeSeq;
  const edge: Edge = {
    id: `e_${seq}`,
    sourceId,
    targetId,
    weight,
    createdAtSeq: seq,
  };

  return {
    ok: true,
    value: edge,
    graph: {
      ...graph,
      counters: {
        ...graph.counters,
        nextEdgeSeq: seq + 1,
      },
      edges: [...graph.edges, edge],
    },
  };
}

/** Remove an edge by ID without decrementing `nextEdgeSeq`. */
export function removeEdge(graph: GraphData, edgeId: string): GraphResult<Edge> {
  const target = graph.edges.find((e) => e.id === edgeId);
  if (!target) {
    return fail('EDGE_NOT_FOUND', `Edge "${edgeId}" does not exist.`);
  }

  return {
    ok: true,
    value: target,
    graph: {
      ...graph,
      edges: graph.edges.filter((e) => e.id !== edgeId),
    },
  };
}

/** Update the integer weight (1..99) of an existing edge. */
export function updateEdgeWeight(graph: GraphData, edgeId: string, weight: number): GraphResult<Edge> {
  const target = graph.edges.find((e) => e.id === edgeId);
  if (!target) {
    return fail('EDGE_NOT_FOUND', `Edge "${edgeId}" does not exist.`);
  }

  if (!isValidWeight(weight)) {
    return fail(
      'INVALID_WEIGHT',
      `Edge weight must be an integer between ${MIN_EDGE_WEIGHT} and ${MAX_EDGE_WEIGHT}.`,
    );
  }

  const updated: Edge = { ...target, weight };
  return {
    ok: true,
    value: updated,
    graph: {
      ...graph,
      edges: graph.edges.map((e) => (e.id === edgeId ? updated : e)),
    },
  };
}

/** Validate all simple-graph invariants on an arbitrary `GraphData` object. */
export function validateGraphInvariants(graph: GraphData): { readonly ok: true } | { readonly ok: false; readonly errors: string[] } {
  const errors: string[] = [];
  const vertexIds = new Set<string>();
  const labelsLower = new Set<string>();

  for (const v of graph.vertices) {
    if (vertexIds.has(v.id)) {
      errors.push(`Duplicate vertex ID "${v.id}".`);
    }
    vertexIds.add(v.id);

    if (!isValidPosition(v.position)) {
      errors.push(`Vertex "${v.id}" has non-finite position.`);
    }

    if (!isValidOrientation(v.orientation)) {
      errors.push(`Vertex "${v.id}" has invalid orientation ${String(v.orientation)}.`);
    }

    const trimmed = v.label.trim();
    if (trimmed.length === 0 || trimmed.length > 16) {
      errors.push(`Vertex "${v.id}" has invalid label "${v.label}".`);
    } else {
      const lower = trimmed.toLowerCase();
      if (labelsLower.has(lower)) {
        errors.push(`Duplicate vertex label "${trimmed}".`);
      }
      labelsLower.add(lower);
    }
  }

  const edgePairs = new Set<string>();
  for (const e of graph.edges) {
    if (e.sourceId === e.targetId) {
      errors.push(`Edge "${e.id}" is a self-loop on "${e.sourceId}".`);
    }
    if (!vertexIds.has(e.sourceId) || !vertexIds.has(e.targetId)) {
      errors.push(`Edge "${e.id}" references missing vertex.`);
    }
    if (!isValidWeight(e.weight)) {
      errors.push(`Edge "${e.id}" has invalid weight ${e.weight}.`);
    }
    const pairKey = graph.settings.directed
      ? `${e.sourceId}->${e.targetId}`
      : [e.sourceId, e.targetId].sort().join('--');
    if (edgePairs.has(pairKey)) {
      errors.push(`Duplicate parallel edge "${e.id}" (${pairKey}).`);
    }
    edgePairs.add(pairKey);
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
