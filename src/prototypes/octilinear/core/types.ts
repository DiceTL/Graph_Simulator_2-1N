import type { BuildingOrientation, GraphData, Point2D } from '../../../core/graph/index.ts';

export type EnvelopePreset = 'W1' | 'W2' | 'W3';
export type BoardPreset = 'B1' | 'B2' | 'B3';
export type LabelStrategy = 'L1' | 'L2' | 'L3';

/**
 * Per-route physical routing status.
 * Note: Intentionally excludes any shared-corridor fallback mode so the
 * one-edge-one-route invariant is never silently relaxed.
 */
export type RouteStatus =
  | 'nominal'
  | 'narrowed'
  | 'grade_separated'
  | 'unresolved_capacity';

export type OctilinearAxis = 'ew' | 'ns' | 'diag_ne_sw' | 'diag_nw_se';
export type PerimeterSide = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export const INTERNAL_LATTICE_STEP = 0.5;
export const VISIBLE_MACRO_TILE_SIZE = 1.0;

export interface RoadEnvelopeSpec {
  readonly id: EnvelopePreset;
  readonly label: string;
  readonly totalWidth: number;
  readonly curbWidth: number;
  readonly asphaltWidth: number;
  readonly narrowedTotalWidth: number;
  readonly narrowedCurbWidth: number;
  readonly narrowedAsphaltWidth: number;
  /** Dedicated wider carriageway for reciprocal directed pairs (A->B and B->A). */
  readonly reciprocalTotalWidth: number;
  readonly reciprocalLaneAsphaltWidth: number;
  readonly reciprocalDividerWidth: number;
  readonly minVisibleGap: number;
  readonly narrowedMinGap: number;
}

export const ROAD_ENVELOPE_SPECS: Readonly<Record<EnvelopePreset, RoadEnvelopeSpec>> = {
  W1: {
    id: 'W1',
    label: 'W1 (0.42u)',
    totalWidth: 0.42,
    curbWidth: 0.06,
    asphaltWidth: 0.3,
    narrowedTotalWidth: 0.34,
    narrowedCurbWidth: 0.05,
    narrowedAsphaltWidth: 0.24,
    reciprocalTotalWidth: 0.68,
    reciprocalLaneAsphaltWidth: 0.26,
    reciprocalDividerWidth: 0.04,
    minVisibleGap: 0.08,
    narrowedMinGap: 0.06,
  },
  W2: {
    id: 'W2',
    label: 'W2 (0.50u)',
    totalWidth: 0.5,
    curbWidth: 0.07,
    asphaltWidth: 0.36,
    narrowedTotalWidth: 0.38,
    narrowedCurbWidth: 0.055,
    narrowedAsphaltWidth: 0.27,
    reciprocalTotalWidth: 0.76,
    reciprocalLaneAsphaltWidth: 0.29,
    reciprocalDividerWidth: 0.04,
    minVisibleGap: 0.08,
    narrowedMinGap: 0.06,
  },
  W3: {
    id: 'W3',
    label: 'W3 (0.60u)',
    totalWidth: 0.6,
    curbWidth: 0.08,
    asphaltWidth: 0.44,
    narrowedTotalWidth: 0.42,
    narrowedCurbWidth: 0.06,
    narrowedAsphaltWidth: 0.3,
    reciprocalTotalWidth: 0.86,
    reciprocalLaneAsphaltWidth: 0.33,
    reciprocalDividerWidth: 0.04,
    minVisibleGap: 0.08,
    narrowedMinGap: 0.06,
  },
};

export interface BoardConfigSpec {
  readonly id: BoardPreset;
  readonly label: string;
  readonly width: number;
  readonly depth: number;
  readonly buildingFootprint: number;
  readonly buildingScale: number;
  /**
   * Verified maximum half-extent across all 6 real building styles and all 8 discrete
   * orientations (0..315°), including `timber_house` rear roof eave overhang (-1.510 / -1.513).
   */
  readonly maxRotatedBuildingHalfExtent: number;
  /** Rotation-invariant lot pad half-extent strictly clearing all 8 building orientations. */
  readonly lotHalfExtent: number;
  /** World-aligned perimeter attachment offset snapped to the 0.50-unit routing lattice. */
  readonly attachmentOffset: number;
}

const MEASURED_TIMBER_45_HALF_EXTENT = 2.1326;
const B3_SCALE = 2.6 / 3.0;

export const BOARD_CONFIG_SPECS: Readonly<Record<BoardPreset, BoardConfigSpec>> = {
  B1: {
    id: 'B1',
    label: 'B1 (34×24 · 3.0u)',
    width: 34,
    depth: 24,
    buildingFootprint: 3.0,
    buildingScale: 1.0,
    maxRotatedBuildingHalfExtent: MEASURED_TIMBER_45_HALF_EXTENT,
    lotHalfExtent: 2.2,
    attachmentOffset: 2.5,
  },
  B2: {
    id: 'B2',
    label: 'B2 (40×28 · 3.0u)',
    width: 40,
    depth: 28,
    buildingFootprint: 3.0,
    buildingScale: 1.0,
    maxRotatedBuildingHalfExtent: MEASURED_TIMBER_45_HALF_EXTENT,
    lotHalfExtent: 2.2,
    attachmentOffset: 2.5,
  },
  B3: {
    id: 'B3',
    label: 'B3 (34×24 · 2.6u)',
    width: 34,
    depth: 24,
    buildingFootprint: 2.6,
    buildingScale: B3_SCALE,
    maxRotatedBuildingHalfExtent: Number((MEASURED_TIMBER_45_HALF_EXTENT * B3_SCALE).toFixed(4)),
    lotHalfExtent: 1.9,
    attachmentOffset: 2.0,
  },
};

export interface PerimeterAttachment {
  readonly vertexId: string;
  readonly bundleKey: string;
  readonly side: PerimeterSide;
  readonly slotIndex: number;
  readonly tangentOffset: number;
  /** Attachment point on the rotation-invariant perimeter boundary (on 0.50 lattice). */
  readonly point: Point2D;
  /** Inner connector point touching the rotation-invariant building lot edge. */
  readonly lotInnerPoint: Point2D;
  /** First routing lattice node outside the perimeter boundary. */
  readonly launchPoint: Point2D;
  readonly outwardNormal: Point2D;
  readonly trackWidth: number;
}

export interface VertexAccessPerimeter {
  readonly vertexId: string;
  readonly center: Point2D;
  readonly lotHalfExtent: number;
  readonly attachmentOffset: number;
  readonly activeSides: readonly PerimeterSide[];
  readonly expandedSides: readonly PerimeterSide[];
  /** Null for any unused side so no unnecessary ring road is ever emitted. */
  readonly sideSpans: Readonly<Record<PerimeterSide, { readonly min: number; readonly max: number } | null>>;
  readonly attachments: readonly PerimeterAttachment[];
  readonly congestionLevel: 0 | 1 | 2;
}

export interface OctilinearSegment {
  readonly p0: Point2D;
  readonly p1: Point2D;
  readonly axis: OctilinearAxis;
  readonly elevation: 'ground' | 'overpass';
  /** Overpass tier (1 = standard deck at 0.66u, 2 = upper deck at 1.44u); omitted for ground. */
  readonly elevationLevel?: number;
  readonly isRamp?: boolean;
  readonly rampFromY?: number;
  readonly rampToY?: number;
}

export interface OctilinearRoute {
  readonly edgeId: string;
  readonly bundleKey: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly weight: number;
  readonly directed: boolean;
  readonly isReciprocal: boolean;
  /** 0 for non-reciprocal; signed lateral offset in world units for reciprocal lanes. */
  readonly laneOffset: number;
  readonly envelopeWidth: number;
  readonly asphaltWidth: number;
  readonly curbWidth: number;
  readonly status: RouteStatus;
  readonly statusReason: string;
  readonly sourceAttachment: PerimeterAttachment;
  readonly targetAttachment: PerimeterAttachment;
  readonly waypoints: readonly Point2D[];
  readonly segments: readonly OctilinearSegment[];
  readonly crossingZoneIds: readonly string[];
}

export interface CrossingIntersectionPoint {
  readonly point: Point2D;
  readonly bundleKeys: readonly string[];
  readonly edgeIds: readonly string[];
  readonly axes: readonly OctilinearAxis[];
}

export interface CrossingZone {
  readonly id: string;
  readonly center: Point2D;
  readonly bounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  };
  readonly radius: number;
  readonly bundleKeys: readonly string[];
  readonly edgeIds: readonly string[];
  readonly axes: readonly OctilinearAxis[];
  readonly intersections: readonly CrossingIntersectionPoint[];
  readonly resolution: 'at_grade' | 'overpass_fallback';
  readonly resolutionReason: string;
  readonly elevatedEdgeIds: readonly string[];
  readonly groundEdgeIds: readonly string[];
  readonly elevatedBundleKeys: readonly string[];
  readonly groundBundleKeys: readonly string[];
}

export interface ClearanceReport {
  readonly latticeStep: number;
  readonly envelopeId: EnvelopePreset;
  readonly boardId: BoardPreset;
  readonly nominalTrackWidth: number;
  readonly nominalAsphaltWidth: number;
  readonly nominalCurbWidth: number;
  readonly reciprocalTotalWidth: number;
  readonly minOrthogonalPitch: number;
  readonly minDiagonalPitch: number;
  readonly effectiveOrthogonalGap: number;
  readonly effectiveDiagonalGap: number;
  readonly buildingClearanceMargin: number;
  readonly routeCount: number;
  readonly nominalRouteCount: number;
  readonly narrowedRouteCount: number;
  readonly gradeSeparatedRouteCount: number;
  readonly unresolvedRouteCount: number;
  readonly unresolvedEdgeIds: readonly string[];
  readonly crossingZoneCount: number;
  readonly atGradeZoneCount: number;
  readonly overpassFallbackZoneCount: number;
  readonly pairwiseIntersectionCount: number;
  readonly minNonCrossingSeparation: number | null;
}

export interface ExperimentalRoutingResult {
  readonly envelope: RoadEnvelopeSpec;
  readonly board: BoardConfigSpec;
  readonly perimeters: readonly VertexAccessPerimeter[];
  readonly perimetersByVertexId: ReadonlyMap<string, VertexAccessPerimeter>;
  readonly routes: readonly OctilinearRoute[];
  readonly routesByEdgeId: ReadonlyMap<string, OctilinearRoute>;
  readonly crossingZones: readonly CrossingZone[];
  readonly clearanceReport: ClearanceReport;
}

export type PrototypeFixtureId =
  | 'cross2'
  | 'cross3'
  | 'cross4'
  | 'cross5'
  | 'near_miss'
  | 'nearby_two'
  | 'congested_fallback'
  | 'planar_k4'
  | 'k4_square'
  | 'k33'
  | 'k5'
  | 'k6'
  | 'star_k1_9'
  | 'star_k1_12'
  | 'directed_reciprocal_crossing'
  | 'narrow_corridor_stress'
  | 'town12';

export interface PrototypeFixtureDefinition {
  readonly id: PrototypeFixtureId;
  readonly category: 'crossing_showcase' | 'representative_graph' | 'packing_capacity';
  readonly name: string;
  readonly description: string;
  readonly defaultZoom: number;
  readonly build: (options?: {
    readonly board?: BoardPreset;
    readonly buildingRotation?: BuildingOrientation;
  }) => GraphData;
}
