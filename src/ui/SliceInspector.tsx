import { useMemo, useState } from 'react';
import { deriveAdjacencyList, deriveAdjacencyMatrix } from '../core/graph/index.ts';
import { findNextAvailablePlacementSlot } from '../core/routing/index.ts';
import { FIXED_CAMERA_RIG, DEFAULT_CAMERA_STATE } from '../renderer/camera.ts';
import { useGraphStore } from '../state/useGraphStore.ts';

export function SliceInspector() {
  const graph = useGraphStore((s) => s.graph);
  const showGrid = useGraphStore((s) => s.showGrid);
  const cameraProjection = useGraphStore((s) => s.cameraProjection);
  const cameraFovDeg = useGraphStore((s) => s.cameraFovDeg);
  const cameraSnapshot = useGraphStore((s) => s.cameraSnapshot);
  const lastError = useGraphStore((s) => s.lastError);
  const addBuilding = useGraphStore((s) => s.addBuilding);
  const connectBuildings = useGraphStore((s) => s.connectBuildings);
  const toggleGrid = useGraphStore((s) => s.toggleGrid);
  const toggleDirected = useGraphStore((s) => s.toggleDirected);
  const setCameraProjection = useGraphStore((s) => s.setCameraProjection);
  const setCameraFovDeg = useGraphStore((s) => s.setCameraFovDeg);
  const requestCameraZoomIn = useGraphStore((s) => s.requestCameraZoomIn);
  const requestCameraZoomOut = useGraphStore((s) => s.requestCameraZoomOut);
  const requestCameraReset = useGraphStore((s) => s.requestCameraReset);
  const requestCameraViewOverride = useGraphStore((s) => s.requestCameraViewOverride);
  const prototypeActive = useGraphStore((s) => s.prototypeActive);
  const prototypeOverlays = useGraphStore((s) => s.prototypeOverlays);
  const setPrototypeActive = useGraphStore((s) => s.setPrototypeActive);
  const setPrototypeOverlay = useGraphStore((s) => s.setPrototypeOverlay);
  const resetStarterTown = useGraphStore((s) => s.resetStarterTown);
  const [copiedSpecs, setCopiedSpecs] = useState(false);

  const handleCopyCameraSpecs = () => {
    const s = cameraSnapshot;
    const summary = `projection=${s.projection}, azimuth=${s.azimuthDeg.toFixed(1)}°, elevation=${s.elevationDeg.toFixed(1)}°, fov=${s.fovDeg.toFixed(0)}°, zoom=${s.zoom.toFixed(2)}, offset=(${s.offsetX.toFixed(2)}, ${s.offsetY.toFixed(2)}, ${s.offsetZ.toFixed(2)}), target=(${s.panX.toFixed(2)}, ${s.panY.toFixed(2)})`;
    void navigator.clipboard?.writeText(summary);
    setCopiedSpecs(true);
    window.setTimeout(() => setCopiedSpecs(false), 1400);
  };

  const { vertices, matrix } = useMemo(() => deriveAdjacencyMatrix(graph), [graph]);
  const adjacencyList = useMemo(() => deriveAdjacencyList(graph), [graph]);

  const handleAddBuilding = () => {
    const slot = findNextAvailablePlacementSlot(graph.vertices);
    if (slot) {
      addBuilding(slot);
    }
  };

  const handleConnectLastTwo = () => {
    if (vertices.length < 2) return;
    const prev = vertices[vertices.length - 2];
    const last = vertices[vertices.length - 1];
    if (prev && last) {
      connectBuildings(prev.id, last.id, 1);
    }
  };

  return (
    <aside
      aria-label="Graph Representations"
      style={{
        position: 'absolute',
        top: 16,
        right: 16,
        width: 300,
        maxHeight: 'calc(100vh - 32px)',
        overflowY: 'auto',
        background: 'var(--ui-surface)',
        border: '1px solid var(--ui-border)',
        borderRadius: 10,
        padding: 14,
        boxShadow: '0 8px 24px rgba(45, 43, 40, 0.12)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        fontSize: 13,
      }}
    >
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 14 }}>Graph World — Slice 0</strong>
        <span style={{ color: 'var(--ui-text-muted)', fontSize: 12 }}>
          {graph.vertices.length}V · {graph.edges.length}E
        </span>
      </header>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" onClick={handleAddBuilding} style={btnStyle}>
          + Building
        </button>
        <button
          type="button"
          onClick={handleConnectLastTwo}
          disabled={vertices.length < 2}
          style={btnStyle}
        >
          Connect Last 2
        </button>
        <button type="button" onClick={toggleGrid} style={btnStyle} aria-pressed={showGrid}>
          Grid: {showGrid ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={toggleDirected}
          style={{
            ...btnStyle,
            background: graph.settings.directed ? 'var(--ui-accent-active)' : '#ffffff',
          }}
          aria-pressed={graph.settings.directed}
        >
          Directed: {graph.settings.directed ? 'On' : 'Off'}
        </button>
        <button type="button" onClick={resetStarterTown} style={btnStyle}>
          Reset Town
        </button>
      </div>

      <section aria-label="T1.3a Orientation Prototype">
        <h2 style={headingStyle}>T1.3a Orientation Prototype (ADR-011)</h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setPrototypeActive(!prototypeActive)}
            aria-pressed={prototypeActive}
            style={{
              ...btnStyle,
              background: prototypeActive ? 'var(--ui-accent-active)' : '#ffffff',
              width: '100%',
            }}
          >
            {prototypeActive ? 'Exit T1.3a Prototype' : 'Open T1.3a Prototype (8-Orientation)'}
          </button>
        </div>

        {prototypeActive && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11 }}>
              {(
                [
                  ['showFootprint', 'Footprint'],
                  ['showCells', 'Cells (13 vs 21)'],
                  ['showClearance', 'Clearance'],
                  ['showAabb', 'AABB'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={prototypeOverlays[key]}
                    onChange={(e) => setPrototypeOverlay(key, e.target.checked)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() =>
                  requestCameraViewOverride({
                    azimuthDeg: FIXED_CAMERA_RIG.azimuthDeg,
                    elevationDeg: FIXED_CAMERA_RIG.elevationDeg,
                    panX: DEFAULT_CAMERA_STATE.panX,
                    panY: DEFAULT_CAMERA_STATE.panY,
                  })
                }
                style={btnStyle}
              >
                Angled (T1.2)
              </button>
              <button
                type="button"
                onClick={() =>
                  requestCameraViewOverride({
                    azimuthDeg: 0,
                    elevationDeg: 85,
                    panX: 0,
                    panY: 0,
                  })
                }
                style={btnStyle}
              >
                Top-Down (85°)
              </button>
              {[0.5, 1.0, 1.8].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => requestCameraViewOverride({ zoom: z })}
                  style={btnStyle}
                >
                  {z}×
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(
                [
                  ['All', 0, 0, 0.55],
                  ['Timber 45°', -4, -5, 1.6],
                  ['Bakery 45°', -4, 5, 1.6],
                  ['Bakery 135°', 4, 5, 1.6],
                  ['Timber 315°', 12, -5, 1.6],
                ] as const
              ).map(([label, px, py, z]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => requestCameraViewOverride({ panX: px, panY: py, zoom: z })}
                  style={{ ...btnStyle, fontSize: 11, padding: '3px 7px' }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 10, color: 'var(--ui-text-muted)', lineHeight: 1.4 }}>
              Key: Teal outline = 3×3 footprint · Teal cells = center-inside (13) · Amber cells =
              area-only (8) · Indigo = clearance · Slate box = AABB (4.24×4.24)
            </div>
          </div>
        )}
      </section>

      <section aria-label="Camera Controls">
        <h2 style={headingStyle}>Temp Camera Calibration (ADR-002)</h2>
        <div style={{ fontSize: 11, color: 'var(--ui-text-muted)', marginBottom: 6 }}>
          Right-drag or Shift+drag: rotate · Left-drag: pan · Wheel: zoom
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setCameraProjection('perspective')}
            aria-pressed={cameraProjection === 'perspective'}
            title="High-angle narrow-FOV perspective projection"
            style={{
              ...btnStyle,
              background:
                cameraProjection === 'perspective' ? 'var(--ui-accent-active)' : '#ffffff',
            }}
          >
            Perspective
          </button>
          <button
            type="button"
            onClick={() => setCameraProjection('orthographic')}
            aria-pressed={cameraProjection === 'orthographic'}
            title="Orthographic dimetric projection"
            style={{
              ...btnStyle,
              background:
                cameraProjection === 'orthographic' ? 'var(--ui-accent-active)' : '#ffffff',
            }}
          >
            Orthographic
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
          <button
            type="button"
            onClick={requestCameraZoomOut}
            aria-label="Zoom out"
            title="Zoom out"
            style={btnStyle}
          >
            −
          </button>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              minWidth: 44,
              textAlign: 'center',
              color: 'var(--ui-text-muted)',
            }}
          >
            {Math.round(cameraSnapshot.zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={requestCameraZoomIn}
            aria-label="Zoom in"
            title="Zoom in"
            style={btnStyle}
          >
            +
          </button>
          <button
            type="button"
            onClick={requestCameraReset}
            aria-label="Reset Camera Position"
            title="Reset Camera Position"
            style={{ ...btnStyle, marginLeft: 'auto' }}
          >
            Reset Camera
          </button>
        </div>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginTop: 8,
            fontSize: 11,
            color: 'var(--ui-text-muted)',
          }}
        >
          <span>FOV: {Math.round(cameraFovDeg)}°</span>
          <input
            type="range"
            min={15}
            max={60}
            step={1}
            value={Math.round(cameraFovDeg)}
            onChange={(e) => setCameraFovDeg(Number(e.target.value))}
            style={{ flex: 1 }}
          />
        </label>
        <div
          style={{
            marginTop: 6,
            padding: '6px 8px',
            borderRadius: 6,
            border: '1px solid var(--ui-border)',
            background: 'rgba(255, 255, 255, 0.65)',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            lineHeight: 1.5,
          }}
        >
          <div>
            Azimuth: <strong>{cameraSnapshot.azimuthDeg.toFixed(1)}°</strong> · Elev:{' '}
            <strong>{cameraSnapshot.elevationDeg.toFixed(1)}°</strong>
          </div>
          <div>
            Offset: ({cameraSnapshot.offsetX.toFixed(1)}, {cameraSnapshot.offsetY.toFixed(1)},{' '}
            {cameraSnapshot.offsetZ.toFixed(1)})
          </div>
          <div>
            Target: ({cameraSnapshot.panX.toFixed(1)}, {cameraSnapshot.panY.toFixed(1)}) · Zoom:{' '}
            {cameraSnapshot.zoom.toFixed(2)}×
          </div>
          <button
            type="button"
            onClick={handleCopyCameraSpecs}
            style={{ ...btnStyle, marginTop: 6, width: '100%', fontSize: 11 }}
          >
            {copiedSpecs ? 'Copied Camera Specs!' : 'Copy Camera Specs'}
          </button>
        </div>
      </section>

      {lastError && (
        <div
          role="status"
          style={{
            fontSize: 12,
            color: '#9b3a3a',
            background: '#fdf2f2',
            border: '1px solid #eccbcb',
            borderRadius: 6,
            padding: '6px 8px',
          }}
        >
          {lastError}
        </div>
      )}

      <section>
        <h2 style={headingStyle}>Adjacency Matrix</h2>
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{
              borderCollapse: 'collapse',
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              width: '100%',
            }}
          >
            <thead>
              <tr>
                <th style={cellStyle} />
                {vertices.map((v) => (
                  <th key={v.id} style={{ ...cellStyle, fontWeight: 700 }}>
                    {v.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {vertices.map((rowVertex, i) => (
                <tr key={rowVertex.id}>
                  <th style={{ ...cellStyle, fontWeight: 700 }}>{rowVertex.label}</th>
                  {vertices.map((colVertex, j) => {
                    const val = matrix[i]?.[j] ?? 0;
                    return (
                      <td
                        key={colVertex.id}
                        style={{
                          ...cellStyle,
                          background: val > 0 ? 'var(--ui-accent-active)' : 'transparent',
                          color: val > 0 ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                        }}
                      >
                        {val}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 style={headingStyle}>Adjacency List</h2>
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontFamily: 'var(--font-mono)',
            fontSize: 12,
          }}
        >
          {adjacencyList.map(({ vertex, neighbors }) => (
            <li
              key={vertex.id}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                border: '1px solid var(--ui-border)',
                background: 'rgba(255, 255, 255, 0.55)',
              }}
            >
              <strong>{vertex.label}</strong>
              {' → '}
              {neighbors.length === 0
                ? '∅'
                : neighbors.map((n) => n.vertex.label).join(', ')}
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

const headingStyle: React.CSSProperties = {
  margin: '0 0 6px 0',
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: 'var(--ui-text-muted)',
};

const cellStyle: React.CSSProperties = {
  border: '1px solid var(--ui-border)',
  padding: '4px 6px',
  textAlign: 'center',
};

const btnStyle: React.CSSProperties = {
  fontFamily: 'var(--font-sans)',
  fontSize: 12,
  padding: '5px 9px',
  borderRadius: 6,
  border: '1px solid var(--ui-border)',
  background: '#ffffff',
  color: 'var(--ui-text-primary)',
  cursor: 'pointer',
};
