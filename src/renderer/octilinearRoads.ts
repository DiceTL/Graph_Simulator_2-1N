import * as THREE from 'three';
import type { GraphData, Point2D } from '../core/graph/index.ts';
import {
  dist2D,
  getOverpassDeckCenterY,
  getOverpassSegmentYRangeAt,
  OVERPASS_CAP_HEIGHT,
  OVERPASS_DECK_BASE_Y,
  OVERPASS_DECK_THICK,
  OVERPASS_FASCIA_EXTRA_HALF_WIDTH,
  OVERPASS_HORIZONTAL_CLEARANCE,
  OVERPASS_PARAPET_HEIGHT,
  pointToSegmentDistance,
  zoneHasAtGradeGroundCrossing,
  type ClearanceReport,
  type CrossingZone,
  type OctilinearNetworkResult,
  type OctilinearRoute,
  type OctilinearSegment,
  type VertexAccessPerimeter,
} from '../core/routing/index.ts';
import { RENDERER_PALETTE } from './config.ts';
import {
  computeProductionLabelPlacements,
  type ProductionLabelPlan,
  type ProductionSignpostPlacement,
} from './octilinearLabels.ts';
import {
  disposeRoadGroup,
  formatEdgeLabel,
  type SelectableRoadUserData,
} from './roads.ts';

/**
 * Strict vertical Y-layer stack (ground = 0.020) preventing Z-fighting:
 * terrain (0.020) < lot pad (0.030) < crossing zone pad (0.048) < road asphalt (0.056)
 * < overpass ground shadow (0.0575) < ground highlight overlay (0.059) < lane/crossing markings (0.064)
 * < directional arrows (0.070) < raised stone curbs (0.086)
 * < overpass deck (0.660 / 1.440, thick 0.140) < overpass highlight (deckTop + 0.004).
 */
export const PROD_Y_LOT_PAD = 0.03;
export const PROD_Y_CROSSING_PAD = 0.048;
export const PROD_Y_ASPHALT = 0.056;
export const PROD_Y_OVERPASS_SHADOW = PROD_Y_ASPHALT + 0.0015;
export const PROD_Y_HIGHLIGHT_GROUND = 0.059;
export const PROD_Y_MARKING = 0.064;
export const PROD_Y_ARROW = 0.07;
export const PROD_Y_CURB = 0.086;
export const PROD_Y_OVERPASS_DECK = OVERPASS_DECK_BASE_Y;
export const PROD_OVERPASS_THICK = OVERPASS_DECK_THICK;

const HIGHLIGHT_SELECT_COLOR = 0x06b6d4;
const HIGHLIGHT_HOVER_COLOR = 0xf59e0b;

export interface OctilinearRoadNetworkIndex {
  readonly routesByEdgeId: ReadonlyMap<string, OctilinearRoute>;
  readonly crossingZones: readonly CrossingZone[];
  readonly perimetersByVertexId: ReadonlyMap<string, VertexAccessPerimeter>;
  readonly clearanceReport: ClearanceReport;
  readonly labelPlan: ProductionLabelPlan;
}

interface ProdRoadMaterials {
  readonly asphalt: THREE.MeshStandardMaterial;
  readonly crossingPad: THREE.MeshStandardMaterial;
  readonly crossingBorder: THREE.MeshStandardMaterial;
  readonly curb: THREE.MeshStandardMaterial;
  readonly lotPad: THREE.MeshStandardMaterial;
  readonly lotEdge: THREE.MeshStandardMaterial;
  readonly marking: THREE.MeshBasicMaterial;
  readonly crossingStripe: THREE.MeshBasicMaterial;
  readonly dividerYellow: THREE.MeshBasicMaterial;
  readonly overpassDeck: THREE.MeshStandardMaterial;
  readonly overpassFascia: THREE.MeshStandardMaterial;
  readonly overpassUnderside: THREE.MeshStandardMaterial;
  readonly overpassParapet: THREE.MeshStandardMaterial;
  readonly overpassCap: THREE.MeshStandardMaterial;
  readonly overpassShadow: THREE.MeshBasicMaterial;
  readonly overpassShadowUpper: THREE.MeshBasicMaterial;
  readonly pier: THREE.MeshStandardMaterial;
  readonly pierBase: THREE.MeshStandardMaterial;
  readonly arrowFill: THREE.MeshBasicMaterial;
  readonly arrowOutline: THREE.MeshBasicMaterial;
  readonly unresolved: THREE.MeshBasicMaterial;
  readonly pickStrip: THREE.MeshBasicMaterial;
}

function makeProdRoadMaterials(): ProdRoadMaterials {
  return {
    asphalt: new THREE.MeshStandardMaterial({
      color: RENDERER_PALETTE.roadAsphalt,
      roughness: 0.9,
      metalness: 0.02,
    }),
    crossingPad: new THREE.MeshStandardMaterial({
      color: 0x67635d,
      roughness: 0.92,
      metalness: 0.02,
    }),
    crossingBorder: new THREE.MeshStandardMaterial({
      color: 0xc9c1b0,
      roughness: 0.86,
      metalness: 0.02,
    }),
    curb: new THREE.MeshStandardMaterial({
      color: RENDERER_PALETTE.roadCurb,
      roughness: 0.84,
      metalness: 0.02,
    }),
    lotPad: new THREE.MeshStandardMaterial({
      color: 0xd9d2c0,
      roughness: 0.93,
      metalness: 0.01,
    }),
    lotEdge: new THREE.MeshStandardMaterial({
      color: 0xc2b9a5,
      roughness: 0.88,
      metalness: 0.02,
    }),
    marking: new THREE.MeshBasicMaterial({ color: RENDERER_PALETTE.roadMarking }),
    crossingStripe: new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
    dividerYellow: new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
    overpassDeck: new THREE.MeshStandardMaterial({
      color: 0x6b6761,
      roughness: 0.88,
      metalness: 0.04,
    }),
    overpassFascia: new THREE.MeshStandardMaterial({
      color: 0x9e9585,
      roughness: 0.85,
      metalness: 0.03,
    }),
    overpassUnderside: new THREE.MeshStandardMaterial({
      color: 0x3a3733,
      roughness: 0.95,
      metalness: 0.02,
    }),
    overpassParapet: new THREE.MeshStandardMaterial({
      color: 0xdad1c0,
      roughness: 0.82,
      metalness: 0.02,
    }),
    overpassCap: new THREE.MeshStandardMaterial({
      color: 0x877e6f,
      roughness: 0.85,
      metalness: 0.03,
    }),
    overpassShadow: new THREE.MeshBasicMaterial({
      color: 0x263142,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    overpassShadowUpper: new THREE.MeshBasicMaterial({
      color: 0x263142,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    pier: new THREE.MeshStandardMaterial({
      color: 0x9a9181,
      roughness: 0.88,
      metalness: 0.02,
    }),
    pierBase: new THREE.MeshStandardMaterial({
      color: 0x6e675b,
      roughness: 0.9,
      metalness: 0.02,
    }),
    arrowFill: new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide }),
    arrowOutline: new THREE.MeshBasicMaterial({ color: 0x451a03, side: THREE.DoubleSide }),
    unresolved: new THREE.MeshBasicMaterial({
      color: 0xd9534f,
      transparent: true,
      opacity: 0.72,
    }),
    pickStrip: new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  };
}

function addOrientedBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY: number,
  mat: THREE.Material,
  name?: string,
  userData?: Record<string, unknown>,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  mesh.receiveShadow = true;
  if (name) mesh.name = name;
  if (userData) mesh.userData = userData;
  parent.add(mesh);
  return mesh;
}

function createExtrudedRamp(
  width: number,
  length: number,
  yStartBot: number,
  yStartTop: number,
  yEndBot: number,
  yEndTop: number,
): THREE.ExtrudeGeometry {
  const halfLen = length / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfLen, yStartBot);
  shape.lineTo(halfLen, yEndBot);
  shape.lineTo(halfLen, yEndTop);
  shape.lineTo(-halfLen, yStartTop);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geom.translate(0, 0, -width / 2);
  geom.rotateY(-Math.PI / 2);
  return geom;
}

function createChevronGeometry(scale = 1): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.2 * scale);
  shape.lineTo(0.18 * scale, -0.11 * scale);
  shape.lineTo(0.08 * scale, -0.11 * scale);
  shape.lineTo(0, 0.04 * scale);
  shape.lineTo(-0.08 * scale, -0.11 * scale);
  shape.lineTo(-0.18 * scale, -0.11 * scale);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape);
  geom.rotateX(Math.PI / 2);
  return geom;
}

function addDirectionChevron(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  angleY: number,
  edgeId: string,
  mats: ProdRoadMaterials,
  scale = 0.88,
): void {
  const g = new THREE.Group();
  g.name = `road_arrow_${edgeId}`;
  g.position.set(x, 0, z);
  g.rotation.y = angleY;
  const ud: SelectableRoadUserData = { selectableKind: 'arrow', edgeId };
  g.userData = ud;

  const outline = new THREE.Mesh(createChevronGeometry(scale * 1.18), mats.arrowOutline);
  outline.position.y = y - 0.001;
  outline.userData = ud;
  g.add(outline);

  const fill = new THREE.Mesh(createChevronGeometry(scale), mats.arrowFill);
  fill.position.y = y;
  fill.userData = ud;
  g.add(fill);
  parent.add(g);
}

function renderBuildingLotAndConnectors(
  parent: THREE.Group,
  perim: VertexAccessPerimeter,
  mats: ProdRoadMaterials,
): void {
  const size = perim.lotHalfExtent * 2;
  const padGroup = new THREE.Group();
  padGroup.name = `building_lot_${perim.vertexId}`;

  const pad = addOrientedBox(
    padGroup,
    size,
    PROD_Y_LOT_PAD,
    size,
    perim.center.x,
    PROD_Y_LOT_PAD / 2,
    perim.center.y,
    0,
    mats.lotPad,
    `lot_pad_${perim.vertexId}`,
  );
  pad.castShadow = false;

  const trimT = 0.08;
  const trimH = PROD_Y_LOT_PAD + 0.006;
  const half = perim.lotHalfExtent - trimT / 2;
  addOrientedBox(padGroup, size, trimH, trimT, perim.center.x, trimH / 2, perim.center.y - half, 0, mats.lotEdge);
  addOrientedBox(padGroup, size, trimH, trimT, perim.center.x, trimH / 2, perim.center.y + half, 0, mats.lotEdge);
  addOrientedBox(padGroup, trimT, trimH, size - trimT * 2, perim.center.x - half, trimH / 2, perim.center.y, 0, mats.lotEdge);
  addOrientedBox(padGroup, trimT, trimH, size - trimT * 2, perim.center.x + half, trimH / 2, perim.center.y, 0, mats.lotEdge);

  for (const att of perim.attachments) {
    const dx = att.point.x - att.lotInnerPoint.x;
    const dz = att.point.y - att.lotInnerPoint.y;
    const len = Math.hypot(dx, dz);
    if (len < 0.04) continue;
    const angle = Math.atan2(dx, dz);
    const mx = (att.lotInnerPoint.x + att.point.x) / 2;
    const mz = (att.lotInnerPoint.y + att.point.y) / 2;
    const curbW = 0.06;
    const asphaltW = Math.max(0.24, att.trackWidth - curbW * 2);
    const nx = -dz / len;
    const nz = dx / len;
    const curbOff = asphaltW / 2 + curbW / 2;

    addOrientedBox(
      padGroup,
      asphaltW,
      PROD_Y_ASPHALT,
      len + 0.06,
      mx,
      PROD_Y_ASPHALT / 2,
      mz,
      angle,
      mats.asphalt,
      `lot_connector_${att.vertexId}_${att.slotIndex}`,
    );
    addOrientedBox(
      padGroup,
      curbW,
      PROD_Y_CURB,
      len,
      mx - nx * curbOff,
      PROD_Y_CURB / 2,
      mz - nz * curbOff,
      angle,
      mats.curb,
    );
    addOrientedBox(
      padGroup,
      curbW,
      PROD_Y_CURB,
      len,
      mx + nx * curbOff,
      PROD_Y_CURB / 2,
      mz + nz * curbOff,
      angle,
      mats.curb,
    );
  }

  parent.add(padGroup);
}

function renderCrossingZonePad(
  parent: THREE.Group,
  zone: CrossingZone,
  mats: ProdRoadMaterials,
): void {
  if (!zoneHasAtGradeGroundCrossing(zone)) return;

  const g = new THREE.Group();
  g.name = `crossing_zone_${zone.id}`;

  const r = zone.radius;
  const borderGeom = new THREE.CylinderGeometry(r + 0.08, r + 0.08, PROD_Y_CROSSING_PAD - 0.004, 8);
  borderGeom.rotateY(Math.PI / 8);
  const borderMesh = new THREE.Mesh(borderGeom, mats.crossingBorder);
  borderMesh.position.set(zone.center.x, (PROD_Y_CROSSING_PAD - 0.004) / 2, zone.center.y);
  borderMesh.receiveShadow = true;
  g.add(borderMesh);

  const padGeom = new THREE.CylinderGeometry(r, r, PROD_Y_CROSSING_PAD, 8);
  padGeom.rotateY(Math.PI / 8);
  const padMesh = new THREE.Mesh(padGeom, mats.crossingPad);
  padMesh.position.set(zone.center.x, PROD_Y_CROSSING_PAD / 2, zone.center.y);
  padMesh.receiveShadow = true;
  padMesh.name = `crossing_pad_${zone.id}`;
  padMesh.userData = {
    selectableKind: 'tile',
    cellKey: zone.id,
    edgeIds: zone.edgeIds,
    elevationLayer: 'ground',
  } satisfies SelectableRoadUserData;
  g.add(padMesh);

  parent.add(g);
}

function computeCurbIntervalsOutsideZones(
  p0: Point2D,
  p1: Point2D,
  zones: readonly CrossingZone[],
): Array<[number, number]> {
  const len = dist2D(p0, p1);
  if (len <= 1e-4) return [];
  const ux = (p1.x - p0.x) / len;
  const uy = (p1.y - p0.y) / len;

  const blocked: Array<[number, number]> = [];
  for (const cz of zones) {
    if (!zoneHasAtGradeGroundCrossing(cz)) continue;
    const d = pointToSegmentDistance(cz.center, p0, p1);
    const cutR = cz.radius + 0.04;
    if (d >= cutR) continue;
    const proj = (cz.center.x - p0.x) * ux + (cz.center.y - p0.y) * uy;
    const halfChord = Math.sqrt(Math.max(0, cutR * cutR - d * d));
    const lo = Math.max(0, proj - halfChord);
    const hi = Math.min(len, proj + halfChord);
    if (hi > lo + 1e-4) {
      blocked.push([lo, hi]);
    }
  }

  if (blocked.length === 0) return [[0, len]];
  blocked.sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let cursor = 0;
  for (const [lo, hi] of blocked) {
    if (lo > cursor + 0.05) {
      out.push([cursor, lo]);
    }
    cursor = Math.max(cursor, hi);
  }
  if (len > cursor + 0.05) {
    out.push([cursor, len]);
  }
  return out;
}

interface ShadowRect {
  readonly cx: number;
  readonly cz: number;
  readonly ux: number;
  readonly uz: number;
  readonly halfW: number;
  readonly halfLen: number;
}

function computeNonOverlappingShadowIntervals(
  p0: Point2D,
  p1: Point2D,
  existingRects: readonly ShadowRect[],
): Array<[number, number]> {
  const dx = p1.x - p0.x;
  const dz = p1.y - p0.y;
  const len = Math.hypot(dx, dz);
  if (len <= 0.05) return [];
  if (existingRects.length === 0) return [[0, len]];

  const ux = dx / len;
  const uz = dz / len;
  const steps = Math.max(8, Math.ceil(len / 0.05));
  const stepLen = len / steps;

  const isCovered = (x: number, z: number): boolean => {
    for (const r of existingRects) {
      const rx = x - r.cx;
      const rz = z - r.cz;
      const along = rx * r.ux + rz * r.uz;
      const across = -rx * r.uz + rz * r.ux;
      if (Math.abs(along) <= r.halfLen + 0.02 && Math.abs(across) <= r.halfW + 0.02) {
        return true;
      }
    }
    return false;
  };

  const out: Array<[number, number]> = [];
  let start: number | null = null;
  for (let i = 0; i < steps; i++) {
    const dMid = (i + 0.5) * stepLen;
    const x = p0.x + ux * dMid;
    const z = p0.y + uz * dMid;
    const covered = isCovered(x, z);
    if (!covered && start === null) {
      start = i * stepLen;
    } else if (covered && start !== null) {
      const end = i * stepLen;
      if (end - start > 0.05) out.push([start, end]);
      start = null;
    }
  }
  if (start !== null && len - start > 0.05) {
    out.push([start, len]);
  }
  return out;
}

function isPierClearOfRoadsAndStructures(
  px: number,
  pz: number,
  pierDeckBotY: number,
  pierFootingHalfW: number,
  ownBundleKey: string,
  groundSegments: readonly OctilinearSegment[],
  allOverpassSegments: ReadonlyArray<{
    readonly bundleKey: string;
    readonly seg: OctilinearSegment;
    readonly width: number;
  }>,
  placedPiers: readonly Point2D[],
): boolean {
  const pt = { x: px, y: pz };
  for (const seg of groundSegments) {
    if (pointToSegmentDistance(pt, seg.p0, seg.p1) < 0.55) {
      return false;
    }
  }
  for (const prev of placedPiers) {
    if (dist2D(pt, prev) < 0.55) {
      return false;
    }
  }
  for (const ov of allOverpassSegments) {
    if (ov.bundleKey === ownBundleKey) continue;
    const reqDist =
      ov.width / 2 + OVERPASS_FASCIA_EXTRA_HALF_WIDTH + pierFootingHalfW + OVERPASS_HORIZONTAL_CLEARANCE;
    if (pointToSegmentDistance(pt, ov.seg.p0, ov.seg.p1) < reqDist) {
      const yRange = getOverpassSegmentYRangeAt(ov.seg, 0.5);
      if (yRange.yBot <= pierDeckBotY + 0.1 && yRange.yTop >= 0) {
        return false;
      }
    }
  }
  return true;
}

function renderOctilinearSegmentGeometry(
  pavementGroup: THREE.Group,
  route: OctilinearRoute,
  seg: OctilinearSegment,
  zones: readonly CrossingZone[],
  groundSegments: readonly OctilinearSegment[],
  allOverpassSegments: ReadonlyArray<{
    readonly bundleKey: string;
    readonly seg: OctilinearSegment;
    readonly width: number;
  }>,
  overpassDeckSegments: ReadonlyArray<{ readonly p0: Point2D; readonly p1: Point2D; readonly width: number }>,
  placedPiers: Point2D[],
  mats: ProdRoadMaterials,
  isPrimaryBundleRenderer: boolean,
): void {
  const dx = seg.p1.x - seg.p0.x;
  const dz = seg.p1.y - seg.p0.y;
  const len = Math.hypot(dx, dz);
  if (len <= 1e-4) return;
  const angle = Math.atan2(dx, dz);
  const mx = (seg.p0.x + seg.p1.x) / 2;
  const mz = (seg.p0.y + seg.p1.y) / 2;
  const ux = dx / len;
  const uz = dz / len;
  const nx = -uz;
  const nz = ux;

  if (route.status === 'unresolved_capacity') {
    if (!isPrimaryBundleRenderer) return;
    const mesh = addOrientedBox(
      pavementGroup,
      route.asphaltWidth,
      0.03,
      len,
      mx,
      PROD_Y_OVERPASS_DECK + 0.14,
      mz,
      angle,
      mats.unresolved,
      `unresolved_route_${route.edgeId}`,
    );
    mesh.castShadow = false;
    return;
  }

  if (!isPrimaryBundleRenderer) return;

  const asphaltW = route.asphaltWidth;
  const curbW = route.curbWidth;
  const curbOff = asphaltW / 2 + curbW / 2;

  if (seg.elevation === 'overpass') {
    const level = seg.elevationLevel ?? 1;
    const deckCenterY = getOverpassDeckCenterY(level);
    const deckBotY = deckCenterY - OVERPASS_DECK_THICK / 2;
    const deckTopY = deckCenterY + OVERPASS_DECK_THICK / 2;
    const overpassMarkingY = deckTopY + 0.008;
    const parapetH = OVERPASS_PARAPET_HEIGHT;
    const capH = OVERPASS_CAP_HEIGHT;
    const parapetW = curbW + 0.022;
    const capW = curbW + 0.03;
    const railTopY = deckTopY + parapetH;

    if (seg.isRamp) {
      const climbing = (seg.rampToY ?? 1) > (seg.rampFromY ?? 0);
      const y0Top = climbing ? PROD_Y_ASPHALT : deckTopY;
      const y1Top = climbing ? deckTopY : PROD_Y_ASPHALT;
      const c0Top = climbing ? PROD_Y_CURB : railTopY;
      const c1Top = climbing ? railTopY : PROD_Y_CURB;

      const embMesh = new THREE.Mesh(
        createExtrudedRamp(route.envelopeWidth + 0.04, len, 0, Math.max(0.01, y0Top - 0.04), 0, Math.max(0.01, y1Top - 0.04)),
        mats.overpassFascia,
      );
      embMesh.position.set(mx, 0, mz);
      embMesh.rotation.y = angle;
      embMesh.receiveShadow = true;
      embMesh.castShadow = true;
      pavementGroup.add(embMesh);

      const rampMesh = new THREE.Mesh(
        createExtrudedRamp(asphaltW, len, Math.max(0, y0Top - 0.04), y0Top, Math.max(0, y1Top - 0.04), y1Top),
        mats.overpassDeck,
      );
      rampMesh.position.set(mx, 0, mz);
      rampMesh.rotation.y = angle;
      rampMesh.receiveShadow = true;
      rampMesh.castShadow = true;
      rampMesh.name = `overpass_ramp_${route.edgeId}`;
      pavementGroup.add(rampMesh);

      for (const side of [-1, 1] as const) {
        const rx = mx + nx * side * curbOff;
        const rz = mz + nz * side * curbOff;
        const rail = new THREE.Mesh(
          createExtrudedRamp(parapetW, len, Math.max(0, y0Top - 0.04), c0Top, Math.max(0, y1Top - 0.04), c1Top),
          mats.overpassParapet,
        );
        rail.position.set(rx, 0, rz);
        rail.rotation.y = angle;
        rail.receiveShadow = true;
        rail.castShadow = true;
        pavementGroup.add(rail);

        const cap = new THREE.Mesh(
          createExtrudedRamp(capW, len, c0Top, c0Top + capH, c1Top, c1Top + capH),
          mats.overpassCap,
        );
        cap.position.set(rx, 0, rz);
        cap.rotation.y = angle;
        cap.castShadow = true;
        pavementGroup.add(cap);
      }
    } else {
      const soffit = addOrientedBox(
        pavementGroup,
        route.envelopeWidth + 0.02,
        0.028,
        len,
        mx,
        deckBotY + 0.014,
        mz,
        angle,
        mats.overpassUnderside,
      );
      soffit.castShadow = true;

      const fascia = addOrientedBox(
        pavementGroup,
        route.envelopeWidth + 0.05,
        OVERPASS_DECK_THICK - 0.03,
        len,
        mx,
        deckCenterY - 0.01,
        mz,
        angle,
        mats.overpassFascia,
      );
      fascia.castShadow = true;

      const deck = addOrientedBox(
        pavementGroup,
        asphaltW,
        0.05,
        len,
        mx,
        deckTopY - 0.025,
        mz,
        angle,
        mats.overpassDeck,
        `overpass_deck_${route.edgeId}`,
        {
          selectableKind: 'overpass_deck',
          edgeIds: [route.edgeId],
          elevationLayer: 'overpass',
          elevationLevel: level,
        } as SelectableRoadUserData & Record<string, unknown>,
      );
      deck.castShadow = true;

      for (const side of [-1, 1] as const) {
        const px = mx + nx * side * curbOff;
        const pz = mz + nz * side * curbOff;
        const rail = addOrientedBox(
          pavementGroup,
          parapetW,
          parapetH,
          len,
          px,
          deckTopY + parapetH / 2,
          pz,
          angle,
          mats.overpassParapet,
        );
        rail.castShadow = true;

        const cap = addOrientedBox(
          pavementGroup,
          capW,
          capH,
          len,
          px,
          deckTopY + parapetH + capH / 2,
          pz,
          angle,
          mats.overpassCap,
        );
        cap.castShadow = true;
      }

      const dashW = Math.min(0.055, asphaltW * 0.16);
      const markMat = route.isReciprocal ? mats.dividerYellow : mats.marking;
      addOrientedBox(
        pavementGroup,
        dashW,
        0.005,
        Math.max(0.2, len - 0.08),
        mx,
        overpassMarkingY,
        mz,
        angle,
        markMat,
      );

      if (len > 0.55) {
        const tCandidates = len > 2.4 ? [0.08, 0.5, 0.92] : [0.08, 0.92];
        const footingHalfW = Math.max(asphaltW * 0.45, 0.12);
        for (const tPier of tCandidates) {
          const px = seg.p0.x + dx * tPier;
          const pz = seg.p0.y + dz * tPier;
          if (
            !isPierClearOfRoadsAndStructures(
              px,
              pz,
              deckBotY,
              footingHalfW,
              route.bundleKey,
              groundSegments,
              allOverpassSegments,
              placedPiers,
            )
          ) {
            continue;
          }
          placedPiers.push({ x: px, y: pz });

          const pier = addOrientedBox(
            pavementGroup,
            asphaltW * 0.72,
            deckBotY,
            0.18,
            px,
            deckBotY / 2,
            pz,
            angle,
            mats.pier,
          );
          pier.castShadow = true;

          const footing = addOrientedBox(
            pavementGroup,
            asphaltW * 0.9,
            0.1,
            0.24,
            px,
            0.05,
            pz,
            angle,
            mats.pierBase,
          );
          footing.castShadow = true;

          const pierCap = addOrientedBox(
            pavementGroup,
            route.envelopeWidth * 0.9,
            0.06,
            0.22,
            px,
            deckBotY - 0.03,
            pz,
            angle,
            mats.pierBase,
          );
          pierCap.castShadow = true;
        }
      }
    }
    return;
  }

  addOrientedBox(
    pavementGroup,
    asphaltW,
    PROD_Y_ASPHALT,
    len,
    mx,
    PROD_Y_ASPHALT / 2,
    mz,
    angle,
    mats.asphalt,
    `road_asphalt_${route.edgeId}`,
  );

  const curbSpans = computeCurbIntervalsOutsideZones(seg.p0, seg.p1, zones);
  for (const [c0, c1] of curbSpans) {
    const cLen = c1 - c0;
    const cMid = (c0 + c1) / 2;
    const cx = seg.p0.x + ux * cMid;
    const cz = seg.p0.y + uz * cMid;
    for (const side of [-1, 1] as const) {
      addOrientedBox(
        pavementGroup,
        curbW,
        PROD_Y_CURB,
        cLen,
        cx + nx * side * curbOff,
        PROD_Y_CURB / 2,
        cz + nz * side * curbOff,
        angle,
        mats.curb,
      );
    }
  }

  const dashW = Math.min(0.055, asphaltW * 0.16);
  if (route.isReciprocal) {
    addOrientedBox(
      pavementGroup,
      0.04,
      0.005,
      len,
      mx,
      PROD_Y_MARKING,
      mz,
      angle,
      mats.dividerYellow,
    );
  } else {
    const dashPeriod = 0.72;
    const dashLen = 0.34;
    const count = Math.max(1, Math.floor(len / dashPeriod));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const sx = seg.p0.x + dx * t;
      const sz = seg.p0.y + dz * t;
      const inZone = zones.some(
        (z) => zoneHasAtGradeGroundCrossing(z) && dist2D({ x: sx, y: sz }, z.center) <= z.radius + 0.15,
      );
      const underOverpass = overpassDeckSegments.some(
        (ov) => pointToSegmentDistance({ x: sx, y: sz }, ov.p0, ov.p1) <= ov.width / 2 + 0.35,
      );
      const highlightDash = inZone || underOverpass;
      addOrientedBox(
        pavementGroup,
        dashW,
        0.005,
        highlightDash ? Math.min(len, dashPeriod * 0.85) : dashLen,
        sx,
        PROD_Y_MARKING,
        sz,
        angle,
        highlightDash ? mats.crossingStripe : mats.marking,
      );
    }
  }
}

function renderBendJoints(
  pavementGroup: THREE.Group,
  route: OctilinearRoute,
  mats: ProdRoadMaterials,
): void {
  if (route.status === 'unresolved_capacity' || route.waypoints.length <= 2) return;
  const rAsphalt = route.asphaltWidth / 2;
  const rOuter = route.envelopeWidth / 2;

  for (let i = 1; i < route.waypoints.length - 1; i++) {
    const pt = route.waypoints[i]!;
    const segBefore = route.segments.find((s) => dist2D(s.p1, pt) < 0.05);
    if (segBefore?.elevation === 'overpass') {
      const deckCenterY = getOverpassDeckCenterY(segBefore.elevationLevel ?? 1);
      const deckBotY = deckCenterY - OVERPASS_DECK_THICK / 2;
      const deckTopY = deckCenterY + OVERPASS_DECK_THICK / 2;

      const soffitCap = new THREE.Mesh(
        new THREE.CylinderGeometry(rOuter + 0.01, rOuter + 0.01, 0.028, 8),
        mats.overpassUnderside,
      );
      soffitCap.position.set(pt.x, deckBotY + 0.014, pt.y);
      soffitCap.castShadow = true;
      pavementGroup.add(soffitCap);

      const fasciaCap = new THREE.Mesh(
        new THREE.CylinderGeometry(rOuter + 0.025, rOuter + 0.025, OVERPASS_DECK_THICK - 0.03, 8),
        mats.overpassFascia,
      );
      fasciaCap.position.set(pt.x, deckCenterY - 0.01, pt.y);
      fasciaCap.castShadow = true;
      pavementGroup.add(fasciaCap);

      const parapetCap = new THREE.Mesh(
        new THREE.CylinderGeometry(rOuter + 0.022, rOuter + 0.022, OVERPASS_PARAPET_HEIGHT, 8),
        mats.overpassParapet,
      );
      parapetCap.position.set(pt.x, deckTopY + OVERPASS_PARAPET_HEIGHT / 2, pt.y);
      parapetCap.castShadow = true;
      pavementGroup.add(parapetCap);

      const deckCap = new THREE.Mesh(
        new THREE.CylinderGeometry(rAsphalt + 0.01, rAsphalt + 0.01, 0.052, 8),
        mats.overpassDeck,
      );
      deckCap.position.set(pt.x, deckTopY - 0.025, pt.y);
      deckCap.castShadow = true;
      pavementGroup.add(deckCap);
      continue;
    }

    const curbCapH = PROD_Y_ASPHALT - 0.003;
    const curbCap = new THREE.Mesh(
      new THREE.CylinderGeometry(rOuter, rOuter, curbCapH, 8),
      mats.curb,
    );
    curbCap.position.set(pt.x, curbCapH / 2, pt.y);
    curbCap.receiveShadow = true;
    pavementGroup.add(curbCap);

    const asphaltCap = new THREE.Mesh(
      new THREE.CylinderGeometry(rAsphalt + 0.004, rAsphalt + 0.004, PROD_Y_ASPHALT + 0.001, 8),
      mats.asphalt,
    );
    asphaltCap.position.set(pt.x, (PROD_Y_ASPHALT + 0.001) / 2, pt.y);
    asphaltCap.receiveShadow = true;
    pavementGroup.add(asphaltCap);
  }
}

function renderRouteDirectionalArrows(
  markersGroup: THREE.Group,
  route: OctilinearRoute,
  zones: readonly CrossingZone[],
  mats: ProdRoadMaterials,
): void {
  if (!route.directed) return;
  let placed = 0;

  for (const seg of route.segments) {
    if (seg.isRamp) continue;
    const len = dist2D(seg.p0, seg.p1);
    if (len < 0.9) continue;
    const ux = (seg.p1.x - seg.p0.x) / len;
    const uz = (seg.p1.y - seg.p0.y) / len;
    const rx = -uz * route.laneOffset;
    const rz = ux * route.laneOffset;
    const angle = Math.atan2(ux, uz);
    const y =
      seg.elevation === 'overpass'
        ? getOverpassDeckCenterY(seg.elevationLevel ?? 1) + OVERPASS_DECK_THICK / 2 + 0.012
        : PROD_Y_ARROW;
    const count = Math.max(1, Math.floor(len / 3.4));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const ax = seg.p0.x + ux * len * t + rx;
      const az = seg.p0.y + uz * len * t + rz;
      if (zones.some((z) => dist2D({ x: ax, y: az }, z.center) <= z.radius + 0.35)) continue;
      addDirectionChevron(
        markersGroup,
        ax,
        y,
        az,
        angle,
        route.edgeId,
        mats,
        route.isReciprocal ? 0.72 : 0.85,
      );
      placed += 1;
    }
  }

  if (placed === 0 && route.segments.length > 0) {
    const seg = route.segments[Math.floor(route.segments.length / 2)]!;
    const len = dist2D(seg.p0, seg.p1) || 1;
    const ux = (seg.p1.x - seg.p0.x) / len;
    const uz = (seg.p1.y - seg.p0.y) / len;
    addDirectionChevron(
      markersGroup,
      (seg.p0.x + seg.p1.x) / 2 - uz * route.laneOffset,
      seg.elevation === 'overpass'
        ? getOverpassDeckCenterY(seg.elevationLevel ?? 1) + OVERPASS_DECK_THICK / 2 + 0.012
        : PROD_Y_ARROW,
      (seg.p0.y + seg.p1.y) / 2 + ux * route.laneOffset,
      Math.atan2(ux, uz),
      route.edgeId,
      mats,
      route.isReciprocal ? 0.72 : 0.85,
    );
  }
}

function renderRoutePickingStrips(
  markersGroup: THREE.Group,
  route: OctilinearRoute,
  mats: ProdRoadMaterials,
): void {
  const stripWidth = route.isReciprocal
    ? Math.max(0.2, route.asphaltWidth * 0.46)
    : Math.max(0.28, route.asphaltWidth);

  for (const seg of route.segments) {
    const len = dist2D(seg.p0, seg.p1);
    if (len < 0.05) continue;
    const ux = (seg.p1.x - seg.p0.x) / len;
    const uz = (seg.p1.y - seg.p0.y) / len;
    const rx = -uz * route.laneOffset;
    const rz = ux * route.laneOffset;
    const mx = (seg.p0.x + seg.p1.x) / 2 + rx;
    const mz = (seg.p0.y + seg.p1.y) / 2 + rz;
    const y =
      seg.elevation === 'overpass'
        ? getOverpassDeckCenterY(seg.elevationLevel ?? 1) + OVERPASS_DECK_THICK / 2 + 0.028
        : PROD_Y_ARROW + 0.02;

    const mesh = addOrientedBox(
      markersGroup,
      stripWidth,
      0.04,
      len,
      mx,
      y,
      mz,
      Math.atan2(ux, uz),
      mats.pickStrip,
      `pick_strip_${route.edgeId}`,
      {
        selectableKind: 'edge_strip',
        edgeId: route.edgeId,
        elevationLayer: seg.elevation,
      } satisfies SelectableRoadUserData,
    );
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  }
}

function createSignpostTexture(label: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const isLong = label.length > 3;
  const charW = isLong ? 22 : 34;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(104, label.length * charW + 44);
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const w = canvas.width;
  const h = canvas.height;
  const pad = 5;
  const grad = ctx.createLinearGradient(0, pad, 0, h - pad);
  grad.addColorStop(0, '#FDE68A');
  grad.addColorStop(1, '#F59E0B');
  ctx.fillStyle = grad;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 14);
  } else {
    ctx.rect(pad, pad, w - pad * 2, h - pad * 2);
  }
  ctx.fill();
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#451A03';
  ctx.font = `bold ${isLong ? 34 : 44}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function renderProductionSignpost(
  markersGroup: THREE.Group,
  p: ProductionSignpostPlacement,
): void {
  const ud: SelectableRoadUserData & { label: string } = {
    selectableKind: 'signpost',
    edgeId: p.edgeId,
    label: p.label,
  };
  const group = new THREE.Group();
  group.name = `road_signpost_${p.edgeId}`;
  group.userData = ud;

  const postMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.78, metalness: 0.14 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.68, 8), postMat);
  post.position.set(p.x, 0.34, p.z);
  post.castShadow = true;
  post.userData = ud;
  group.add(post);

  const tex = createSignpostTexture(p.label);
  const spriteMat = new THREE.SpriteMaterial({
    map: tex,
    color: tex ? 0xffffff : 0xf59e0b,
    transparent: true,
    depthTest: true,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.name = `road_signpost_sprite_${p.edgeId}`;
  sprite.position.set(p.x, 0.9, p.z);
  sprite.scale.set(p.plaqueWidth * 0.88, 0.54, 1);
  sprite.userData = ud;
  group.add(sprite);

  markersGroup.add(group);
}

function createElevatedBadgeTexture(label: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(140, label.length * 22 + 52);
  canvas.height = 76;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(5, 5, canvas.width - 10, canvas.height - 10, 16);
  } else {
    ctx.rect(5, 5, canvas.width - 10, canvas.height - 10);
  }
  ctx.fill();
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create the production 3-layer octilinear road network group:
 * - `road_pavement`: B3 lot pads, active-only connectors, Crossing Zone pads, ground & 2-tier overpass roads
 * - `road_edge_markers`: per-edge directional arrows, per-edge picking strips, and L2 canonical signposts
 * - `road_highlights`: empty layer populated cheaply on hover/selection without rebuilding pavement/signposts
 */
export function createOctilinearRoadNetworkGroup(
  graph: GraphData,
  result: OctilinearNetworkResult,
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'road_network';

  const mats = makeProdRoadMaterials();
  const pavementGroup = new THREE.Group();
  pavementGroup.name = 'road_pavement';
  const markersGroup = new THREE.Group();
  markersGroup.name = 'road_edge_markers';
  const highlightsGroup = new THREE.Group();
  highlightsGroup.name = 'road_highlights';

  root.add(pavementGroup, markersGroup, highlightsGroup);

  for (const perim of result.perimeters) {
    renderBuildingLotAndConnectors(pavementGroup, perim, mats);
  }

  for (const cz of result.crossingZones) {
    renderCrossingZonePad(pavementGroup, cz, mats);
  }

  const groundSegments: OctilinearSegment[] = [];
  const allOverpassSegments: Array<{
    readonly bundleKey: string;
    readonly seg: OctilinearSegment;
    readonly width: number;
  }> = [];
  const overpassDeckSegments: Array<{ readonly p0: Point2D; readonly p1: Point2D; readonly width: number }> = [];
  const shadowSources: Array<{
    readonly edgeId: string;
    readonly seg: OctilinearSegment;
    readonly width: number;
    readonly level: number;
  }> = [];
  const collectedBundles = new Set<string>();

  for (const route of result.routes) {
    if (route.status === 'unresolved_capacity') continue;
    const isPrim = !collectedBundles.has(route.bundleKey);
    collectedBundles.add(route.bundleKey);
    for (const seg of route.segments) {
      if (seg.elevation === 'ground') {
        groundSegments.push(seg);
      } else {
        allOverpassSegments.push({ bundleKey: route.bundleKey, seg, width: route.envelopeWidth });
        if (!seg.isRamp) {
          overpassDeckSegments.push({ p0: seg.p0, p1: seg.p1, width: route.envelopeWidth });
          if (isPrim) {
            shadowSources.push({
              edgeId: route.edgeId,
              seg,
              width: route.envelopeWidth,
              level: seg.elevationLevel ?? 1,
            });
          }
        }
      }
    }
  }

  shadowSources.sort((a, b) => a.level - b.level || a.edgeId.localeCompare(b.edgeId));
  const emittedShadowRects: ShadowRect[] = [];
  for (const src of shadowSources) {
    const dx = src.seg.p1.x - src.seg.p0.x;
    const dz = src.seg.p1.y - src.seg.p0.y;
    const len = Math.hypot(dx, dz);
    if (len <= 0.05) continue;
    const ux = dx / len;
    const uz = dz / len;
    const angle = Math.atan2(dx, dz);
    const bandWidth = src.width + 0.06;
    const intervals = computeNonOverlappingShadowIntervals(src.seg.p0, src.seg.p1, emittedShadowRects);
    const mat = src.level >= 2 ? mats.overpassShadowUpper : mats.overpassShadow;
    for (const [d0, d1] of intervals) {
      const subLen = d1 - d0;
      const dMid = (d0 + d1) / 2;
      const cx = src.seg.p0.x + ux * dMid;
      const cz = src.seg.p0.y + uz * dMid;
      const shadowBand = addOrientedBox(
        pavementGroup,
        bandWidth,
        0.004,
        subLen,
        cx,
        PROD_Y_OVERPASS_SHADOW,
        cz,
        angle,
        mat,
        `overpass_shadow_${src.edgeId}_L${src.level}`,
        { elevationLevel: src.level },
      );
      shadowBand.castShadow = false;
      shadowBand.receiveShadow = false;
      shadowBand.raycast = () => {};
      emittedShadowRects.push({
        cx,
        cz,
        ux,
        uz,
        halfW: bandWidth / 2,
        halfLen: subLen / 2,
      });
    }
  }

  const placedPiers: Point2D[] = [];
  const renderedBundles = new Set<string>();
  for (const route of result.routes) {
    const isPrimary = !renderedBundles.has(route.bundleKey);
    renderedBundles.add(route.bundleKey);

    for (const seg of route.segments) {
      renderOctilinearSegmentGeometry(
        pavementGroup,
        route,
        seg,
        result.crossingZones,
        groundSegments,
        allOverpassSegments,
        overpassDeckSegments,
        placedPiers,
        mats,
        isPrimary,
      );
    }
    if (isPrimary) {
      renderBendJoints(pavementGroup, route, mats);
    }
    renderRouteDirectionalArrows(markersGroup, route, result.crossingZones, mats);
    renderRoutePickingStrips(markersGroup, route, mats);
  }

  const labelPlan = computeProductionLabelPlacements(graph, result);
  for (const sign of labelPlan.signposts) {
    renderProductionSignpost(markersGroup, sign);
  }

  const index: OctilinearRoadNetworkIndex = {
    routesByEdgeId: result.routesByEdgeId,
    crossingZones: result.crossingZones,
    perimetersByVertexId: result.perimetersByVertexId,
    clearanceReport: result.clearanceReport,
    labelPlan,
  };
  root.userData.octilinearIndex = index;

  return root;
}

export interface OctilinearHighlightOptions {
  readonly selectedEdgeId: string | null;
  readonly hoveredEdgeId: string | null;
  readonly graph: GraphData;
}

/**
 * Rebuild only `road_highlights` for active selection/hover without touching `road_pavement` or `road_edge_markers`.
 */
export function updateOctilinearRoadHighlights(
  highlightsGroup: THREE.Group,
  index: OctilinearRoadNetworkIndex,
  options: OctilinearHighlightOptions,
): void {
  while (highlightsGroup.children.length > 0) {
    const child = highlightsGroup.children[0];
    if (!child) break;
    highlightsGroup.remove(child);
    disposeRoadGroup(child);
  }

  const { selectedEdgeId, hoveredEdgeId, graph } = options;
  if (!selectedEdgeId && !hoveredEdgeId) return;

  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  const targets: Array<{ readonly edgeId: string; readonly isSelected: boolean }> = [];
  if (selectedEdgeId && index.routesByEdgeId.has(selectedEdgeId)) {
    targets.push({ edgeId: selectedEdgeId, isSelected: true });
  }
  if (hoveredEdgeId && hoveredEdgeId !== selectedEdgeId && index.routesByEdgeId.has(hoveredEdgeId)) {
    targets.push({ edgeId: hoveredEdgeId, isSelected: false });
  }

  for (const target of targets) {
    const route = index.routesByEdgeId.get(target.edgeId)!;
    const color = target.isSelected ? HIGHLIGHT_SELECT_COLOR : HIGHLIGHT_HOVER_COLOR;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: target.isSelected ? 0.56 : 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const laneW = route.isReciprocal
      ? Math.max(0.22, route.asphaltWidth * 0.46)
      : route.asphaltWidth;
    const yBias = target.isSelected ? 0.001 : 0.002;

    let midPt: { x: number; y: number; z: number } = {
      x: route.waypoints[0]?.x ?? 0,
      y: PROD_Y_HIGHLIGHT_GROUND,
      z: route.waypoints[0]?.y ?? 0,
    };

    for (let si = 0; si < route.segments.length; si++) {
      const seg = route.segments[si]!;
      const dx = seg.p1.x - seg.p0.x;
      const dz = seg.p1.y - seg.p0.y;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const ux = dx / len;
      const uz = dz / len;
      const rx = -uz * route.laneOffset;
      const rz = ux * route.laneOffset;
      const mx = (seg.p0.x + seg.p1.x) / 2 + rx;
      const mz = (seg.p0.y + seg.p1.y) / 2 + rz;
      const angle = Math.atan2(ux, uz);

      const segDeckTopY =
        getOverpassDeckCenterY(seg.elevationLevel ?? 1) + OVERPASS_DECK_THICK / 2;
      const segHighlightOverpassY = segDeckTopY + 0.004;

      if (seg.elevation === 'overpass' && seg.isRamp) {
        const climbing = (seg.rampToY ?? 1) > (seg.rampFromY ?? 0);
        const y0 = climbing ? PROD_Y_HIGHLIGHT_GROUND + yBias : segHighlightOverpassY + yBias;
        const y1 = climbing ? segHighlightOverpassY + yBias : PROD_Y_HIGHLIGHT_GROUND + yBias;
        const rampMesh = new THREE.Mesh(
          createExtrudedRamp(laneW, len, y0 - 0.002, y0 + 0.002, y1 - 0.002, y1 + 0.002),
          mat,
        );
        rampMesh.position.set(mx, 0, mz);
        rampMesh.rotation.y = angle;
        rampMesh.name = `highlight_seg_${route.edgeId}`;
        highlightsGroup.add(rampMesh);
      } else {
        const y =
          seg.elevation === 'overpass'
            ? segHighlightOverpassY + yBias
            : PROD_Y_HIGHLIGHT_GROUND + yBias;
        const segMesh = addOrientedBox(
          highlightsGroup,
          laneW,
          0.004,
          len + 0.04,
          mx,
          y,
          mz,
          angle,
          mat,
          `highlight_seg_${route.edgeId}`,
        );
        segMesh.castShadow = false;
        segMesh.receiveShadow = false;
        if (si === Math.floor(route.segments.length / 2)) {
          midPt = { x: mx, y, z: mz };
        }
      }
    }

    const srcLabel = vertexById.get(route.sourceId)?.label ?? route.sourceId;
    const tgtLabel = vertexById.get(route.targetId)?.label ?? route.targetId;
    const fullLabel = formatEdgeLabel(srcLabel, tgtLabel, route.weight, {
      directed: graph.settings.directed,
      weighted: graph.settings.weighted,
      compact: false,
    });
    const badgeTex = createElevatedBadgeTexture(fullLabel);
    const badgeMat = new THREE.SpriteMaterial({
      map: badgeTex,
      color: badgeTex ? 0xffffff : 0x38bdf8,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const badge = new THREE.Sprite(badgeMat);
    badge.name = `highlight_badge_${route.edgeId}`;
    badge.renderOrder = 25;
    badge.position.set(midPt.x, midPt.y + 1.45, midPt.z);
    const scaleY = 0.66;
    const aspect = Math.max(140, fullLabel.length * 22 + 52) / 76;
    badge.scale.set(scaleY * aspect, scaleY, 1);
    highlightsGroup.add(badge);
  }
}
