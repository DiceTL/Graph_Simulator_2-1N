export type NeighborOrder = 'creation' | 'label';

export interface GraphSettings {
  readonly directed: boolean;
  readonly weighted: boolean;
  readonly neighborOrder: NeighborOrder;
}

export interface GraphCounters {
  readonly nextVertexSeq: number;
  readonly nextEdgeSeq: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface Vertex {
  readonly id: string;
  readonly label: string;
  readonly createdAtSeq: number;
  readonly position: Point2D;
  readonly buildingStyleId: string;
}

export interface Edge {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly weight: number;
  readonly createdAtSeq: number;
}

export interface GraphData {
  readonly settings: GraphSettings;
  readonly counters: GraphCounters;
  readonly vertices: readonly Vertex[];
  readonly edges: readonly Edge[];
}

export type GraphErrorCode =
  | 'SELF_LOOP'
  | 'PARALLEL_EDGE'
  | 'VERTEX_NOT_FOUND'
  | 'EDGE_NOT_FOUND'
  | 'INVALID_LABEL'
  | 'DUPLICATE_LABEL'
  | 'INVALID_WEIGHT'
  | 'INVALID_POSITION';

export type GraphResult<T = void> =
  | { readonly ok: true; readonly graph: GraphData; readonly value: T }
  | { readonly ok: false; readonly code: GraphErrorCode; readonly message: string };
