import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type * as THREE from 'three';
import { DISCRETE_ORIENTATIONS, type BuildingOrientation } from '../../core/graph/index.ts';
import {
  DEFAULT_CAMERA_BOUNDS,
  FIXED_CAMERA_RIG,
  type CameraBounds,
  type CameraProjectionMode,
} from '../../renderer/camera.ts';
import { DEFAULT_TERRAIN_DIMENSIONS, type TerrainDimensions } from '../../renderer/config.ts';
import { resolveRoadPickFromHits } from '../../renderer/roads.ts';
import { WorldSceneManager } from '../../renderer/WorldSceneManager.ts';
import {
  BOARD_CONFIG_SPECS,
  computeExperimentalOctilinearNetwork,
  getPrototypeFixture,
  PROTOTYPE_FIXTURES,
  ROAD_ENVELOPE_SPECS,
  type BoardPreset,
  type ClearanceReport,
  type EnvelopePreset,
  type LabelStrategy,
  type PrototypeFixtureId,
} from './core/index.ts';
import {
  createExperimentalHighlightGroup,
  createExperimentalOctilinearSceneGroup,
} from './renderer/prototypeScene.ts';

type CameraViewPreset = 'angled' | 'topdown';

interface InitialParams {
  readonly fixture: PrototypeFixtureId;
  readonly envelope: EnvelopePreset;
  readonly board: BoardPreset;
  readonly labels: LabelStrategy;
  readonly projection: CameraProjectionMode;
  readonly view: CameraViewPreset;
  readonly zoom: number | null;
  readonly rot: BuildingOrientation;
  readonly selectEdge: string | null;
  readonly showGrid: boolean;
  readonly uiHidden: boolean;
}

function parseInitialParams(): InitialParams {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const fixtureRaw = params.get('fixture') as PrototypeFixtureId | null;
  const fixture = PROTOTYPE_FIXTURES.some((f) => f.id === fixtureRaw) ? fixtureRaw! : 'cross4';

  const wRaw = params.get('w')?.toUpperCase();
  const envelope: EnvelopePreset = wRaw === 'W1' || wRaw === 'W2' || wRaw === 'W3' ? wRaw : 'W3';

  const bRaw = params.get('b')?.toUpperCase();
  const board: BoardPreset = bRaw === 'B1' || bRaw === 'B2' || bRaw === 'B3' ? bRaw : 'B3';

  const lRaw = params.get('l')?.toUpperCase();
  const labels: LabelStrategy = lRaw === 'L1' || lRaw === 'L2' || lRaw === 'L3' ? lRaw : 'L2';

  const projRaw = params.get('projection');
  const projection: CameraProjectionMode =
    projRaw === 'orthographic' ? 'orthographic' : 'perspective';

  const viewRaw = params.get('view');
  const view: CameraViewPreset = viewRaw === 'topdown' ? 'topdown' : 'angled';

  const zoomNum = Number(params.get('zoom'));
  const zoom = Number.isFinite(zoomNum) && zoomNum > 0 ? zoomNum : null;

  const rotNum = Number(params.get('rot'));
  const rot: BuildingOrientation = (DISCRETE_ORIENTATIONS as readonly number[]).includes(rotNum)
    ? (rotNum as BuildingOrientation)
    : 0;

  const selectEdge = params.get('selectEdge') || null;
  const showGrid = params.get('grid') !== 'off';
  const uiHidden = params.get('ui') === 'hidden';

  return { fixture, envelope, board, labels, projection, view, zoom, rot, selectEdge, showGrid, uiHidden };
}

declare global {
  interface Window {
    __OCTILINEAR_PROTOTYPE__?: {
      readonly ready: boolean;
      readonly fixture: PrototypeFixtureId;
      readonly envelope: EnvelopePreset;
      readonly board: BoardPreset;
      readonly labels: LabelStrategy;
      readonly projection: CameraProjectionMode;
      readonly view: CameraViewPreset;
      readonly rot: BuildingOrientation;
      readonly selectedEdgeId: string | null;
      readonly edgeIds: readonly string[];
      readonly clearanceReport: ClearanceReport;
    };
  }
}

const barStyle: CSSProperties = {
  position: 'fixed',
  top: 10,
  left: 10,
  right: 10,
  zIndex: 30,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  padding: '8px 12px',
  borderRadius: 10,
  background: 'var(--ui-surface)',
  border: '1px solid var(--ui-border)',
  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
  backdropFilter: 'blur(8px)',
  fontSize: 12,
  color: 'var(--ui-text-primary)',
};

const btnStyle: CSSProperties = {
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid var(--ui-border)',
  background: '#fff',
  color: 'var(--ui-text-primary)',
  cursor: 'pointer',
  fontSize: 11,
  fontWeight: 600,
};

const activeBtnStyle: CSSProperties = {
  ...btnStyle,
  background: 'var(--ui-accent-active)',
  borderColor: 'var(--ui-accent-stroke)',
};

export function OctilinearPrototypeApp() {
  const initial = useMemo(() => parseInitialParams(), []);
  const [fixtureId, setFixtureId] = useState<PrototypeFixtureId>(initial.fixture);
  const [envelope, setEnvelope] = useState<EnvelopePreset>(initial.envelope);
  const [board, setBoard] = useState<BoardPreset>(initial.board);
  const [labels, setLabels] = useState<LabelStrategy>(initial.labels);
  const [projection, setProjection] = useState<CameraProjectionMode>(initial.projection);
  const [view, setView] = useState<CameraViewPreset>(initial.view);
  const [buildingRot, setBuildingRot] = useState<BuildingOrientation>(initial.rot);
  const [showGrid, setShowGrid] = useState<boolean>(initial.showGrid);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(initial.selectEdge);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [selectedVertexId, setSelectedVertexId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<WorldSceneManager | null>(null);
  const heightsRef = useRef<ReadonlyMap<string, number>>(new Map());
  const selectedEdgeRef = useRef<string | null>(selectedEdgeId);
  selectedEdgeRef.current = selectedEdgeId;

  const fixtureDef = useMemo(() => getPrototypeFixture(fixtureId), [fixtureId]);

  const graph = useMemo(
    () => fixtureDef.build({ board, buildingRotation: buildingRot }),
    [fixtureDef, board, buildingRot],
  );

  const routingResult = useMemo(
    () => computeExperimentalOctilinearNetwork(graph, { envelope, board }),
    [graph, envelope, board],
  );

  // Remount WorldSceneManager cleanly when construction-time board dimensions change (B1/B3 vs B2)
  const boardSpec = BOARD_CONFIG_SPECS[board];
  const terrainKey = `${boardSpec.width}x${boardSpec.depth}`;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const terrainDimensions: TerrainDimensions = {
      ...DEFAULT_TERRAIN_DIMENSIONS,
      buildableWidth: boardSpec.width,
      buildableDepth: boardSpec.depth,
    };
    const cameraBounds: CameraBounds = {
      ...DEFAULT_CAMERA_BOUNDS,
      minPanX: -Math.ceil(boardSpec.width / 2),
      maxPanX: Math.ceil(boardSpec.width / 2),
      minPanY: -Math.ceil(boardSpec.depth / 2),
      maxPanY: Math.ceil(boardSpec.depth / 2),
      minZoom: 0.35,
      maxZoom: 2.6,
    };

    const manager = new WorldSceneManager(container, {
      terrainDimensions,
      cameraBounds,
      showGrid,
      projectionMode: projection,
    });
    managerRef.current = manager;

    return () => {
      manager.dispose();
      managerRef.current = null;
    };
    // Intentionally remount ONLY when terrain dimensions change
  }, [terrainKey]);

  // Sync camera projection, view angle (85° top-down vs provisional 14.4°/48.8° angled), and framing zoom
  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;
    const baseZoom =
      initial.zoom ?? (board === 'B2' ? fixtureDef.defaultZoom * 0.86 : fixtureDef.defaultZoom);
    if (view === 'topdown') {
      manager.setCalibrationView({
        projection,
        azimuthDeg: 0,
        elevationDeg: 85,
        panX: 0,
        panY: 0,
        zoom: baseZoom,
      });
    } else {
      manager.setCalibrationView({
        projection,
        azimuthDeg: FIXED_CAMERA_RIG.azimuthDeg,
        elevationDeg: FIXED_CAMERA_RIG.elevationDeg,
        panX: 0,
        panY: 0,
        zoom: baseZoom,
      });
    }
  }, [terrainKey, projection, view, fixtureDef, board, initial.zoom]);

  useEffect(() => {
    managerRef.current?.setGridVisible(showGrid);
  }, [showGrid, terrainKey]);

  // Mount experimental Three.js scene group & wire interactive picking
  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;

    const built = createExperimentalOctilinearSceneGroup(graph, routingResult, labels);
    heightsRef.current = built.buildingHeightsByVertexId;

    const mapHits = (hits: readonly THREE.Intersection[]) =>
      hits.map((h) => ({ userData: h.object.userData, distance: h.distance }));

    manager.setExperimentalScene(built.group, {
      onHoverHits: (hits) => {
        const pick = resolveRoadPickFromHits(mapHits(hits), selectedEdgeRef.current, false);
        if (pick) {
          manager.setCursor('pointer');
          setHoveredEdgeId((prev) => (prev === pick.edgeId ? prev : pick.edgeId));
          return;
        }
        const hitBuilding = hits.some((h) => h.object.userData?.selectableKind === 'building');
        manager.setCursor(hitBuilding ? 'pointer' : 'grab');
        setHoveredEdgeId((prev) => (prev === null ? prev : null));
      },
      onClickHits: (hits) => {
        const pick = resolveRoadPickFromHits(mapHits(hits), selectedEdgeRef.current, true);
        const buildingHit = hits.find(
          (h) => h.object.userData?.selectableKind === 'building' && h.object.userData?.vertexId,
        );
        if (
          pick &&
          (pick.source === 'signpost' || pick.source === 'arrow' || pick.source === 'edge_strip')
        ) {
          setSelectedVertexId(null);
          setSelectedEdgeId(pick.edgeId);
          return;
        }
        if (buildingHit) {
          setSelectedEdgeId(null);
          setSelectedVertexId(String(buildingHit.object.userData.vertexId));
          return;
        }
        if (pick) {
          setSelectedVertexId(null);
          setSelectedEdgeId(pick.edgeId);
          return;
        }
        setSelectedEdgeId(null);
        setSelectedVertexId(null);
      },
    });

    // Clear stale selection if current fixture doesn't contain it
    if (selectedEdgeRef.current && !routingResult.routesByEdgeId.has(selectedEdgeRef.current)) {
      setSelectedEdgeId(null);
    }

    window.__OCTILINEAR_PROTOTYPE__ = {
      ready: true,
      fixture: fixtureId,
      envelope,
      board,
      labels,
      projection,
      view,
      rot: buildingRot,
      selectedEdgeId: selectedEdgeRef.current,
      edgeIds: routingResult.routes.map((r) => r.edgeId),
      clearanceReport: routingResult.clearanceReport,
    };
  }, [graph, routingResult, labels, terrainKey, fixtureId, envelope, board, projection, view, buildingRot]);

  // Rebuild lightweight highlight overlay on hover/selection without touching roads or buildings
  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;
    const overlay = createExperimentalHighlightGroup(graph, routingResult, heightsRef.current, {
      selectedEdgeId,
      hoveredEdgeId,
      selectedVertexId,
    });
    manager.setExperimentalOverlay(overlay);
    if (window.__OCTILINEAR_PROTOTYPE__) {
      window.__OCTILINEAR_PROTOTYPE__ = {
        ...window.__OCTILINEAR_PROTOTYPE__,
        selectedEdgeId,
      };
    }
  }, [graph, routingResult, selectedEdgeId, hoveredEdgeId, selectedVertexId, terrainKey]);

  const rep = routingResult.clearanceReport;

  return (
    <main style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <div
        ref={containerRef}
        aria-label="Octilinear Routing Prototype 3D Canvas"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />

      {!initial.uiHidden && (
        <>
          <header style={barStyle} aria-label="Prototype Controls">
            <strong>T1.3c Experimental Prototype</strong>

            <select
              aria-label="Fixture"
              value={fixtureId}
              onChange={(e) => {
                setSelectedEdgeId(null);
                setSelectedVertexId(null);
                setFixtureId(e.target.value as PrototypeFixtureId);
              }}
              style={{ ...btnStyle, fontWeight: 500 }}
            >
              {PROTOTYPE_FIXTURES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>

            <div style={{ display: 'inline-flex', gap: 3 }}>
              {(['W1', 'W2', 'W3'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  style={envelope === w ? activeBtnStyle : btnStyle}
                  onClick={() => setEnvelope(w)}
                >
                  {ROAD_ENVELOPE_SPECS[w].label}
                </button>
              ))}
            </div>

            <div style={{ display: 'inline-flex', gap: 3 }}>
              {(['B1', 'B2', 'B3'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  style={board === b ? activeBtnStyle : btnStyle}
                  onClick={() => setBoard(b)}
                >
                  {b}
                </button>
              ))}
            </div>

            <div style={{ display: 'inline-flex', gap: 3 }}>
              {(['L1', 'L2', 'L3'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  style={labels === l ? activeBtnStyle : btnStyle}
                  onClick={() => setLabels(l)}
                >
                  {l}
                </button>
              ))}
            </div>

            <div style={{ display: 'inline-flex', gap: 3 }}>
              <button
                type="button"
                style={projection === 'orthographic' ? activeBtnStyle : btnStyle}
                onClick={() =>
                  setProjection((p) => (p === 'perspective' ? 'orthographic' : 'perspective'))
                }
              >
                {projection === 'orthographic' ? 'Ortho' : 'Persp'}
              </button>
              <button
                type="button"
                style={view === 'topdown' ? activeBtnStyle : btnStyle}
                onClick={() => setView((v) => (v === 'topdown' ? 'angled' : 'topdown'))}
              >
                {view === 'topdown' ? 'Top-Down 85°' : 'Angled 48.8°'}
              </button>
              <button
                type="button"
                style={buildingRot === 45 ? activeBtnStyle : btnStyle}
                onClick={() => setBuildingRot((r) => (r === 0 ? 45 : 0))}
              >
                Rot: {buildingRot}°
              </button>
              <button
                type="button"
                style={showGrid ? activeBtnStyle : btnStyle}
                onClick={() => setShowGrid((g) => !g)}
              >
                Grid
              </button>
            </div>
          </header>

          <aside
            aria-label="Clearance Diagnostics"
            style={{
              position: 'fixed',
              left: 12,
              bottom: 12,
              zIndex: 25,
              padding: '8px 10px',
              borderRadius: 8,
              background: 'var(--ui-surface)',
              border: '1px solid var(--ui-border)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              lineHeight: 1.5,
              color: 'var(--ui-text-primary)',
            }}
          >
            <div>
              <strong>{fixtureDef.id}</strong> · {envelope}/{board}/{labels} · {projection}/{view}
            </div>
            <div>
              Routes: {rep.routeCount} (nom {rep.nominalRouteCount} · nar {rep.narrowedRouteCount} ·
              ovp {rep.gradeSeparatedRouteCount} · unr {rep.unresolvedRouteCount})
            </div>
            <div>
              Crossings: {rep.crossingZoneCount} zones (at-grade {rep.atGradeZoneCount}, fallback{' '}
              {rep.overpassFallbackZoneCount}) · {rep.pairwiseIntersectionCount} intersections
            </div>
            <div>
              Pitch: ortho {rep.minOrthogonalPitch}u (gap +{rep.effectiveOrthogonalGap}u) · diag{' '}
              {rep.minDiagonalPitch}u (gap +{rep.effectiveDiagonalGap}u)
            </div>
          </aside>
        </>
      )}
    </main>
  );
}
