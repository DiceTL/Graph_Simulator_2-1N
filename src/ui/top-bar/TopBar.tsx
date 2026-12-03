import { useState, type CSSProperties } from 'react';
import { useGraphStore } from '../../state/useGraphStore.ts';

const barStyle: CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  height: 40,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0 12px',
  background: 'var(--ui-surface)',
  borderBottom: '1px solid var(--ui-border)',
  backdropFilter: 'blur(8px)',
  zIndex: 30,
  fontSize: 13,
  color: 'var(--ui-text-primary)',
};

const btnStyle: CSSProperties = {
  height: 28,
  padding: '0 8px',
  borderRadius: 6,
  border: '1px solid var(--ui-border)',
  background: '#fff',
  color: 'var(--ui-text-primary)',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 500,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
};

const disabledBtnStyle: CSSProperties = {
  ...btnStyle,
  opacity: 0.45,
  cursor: 'not-allowed',
};

const SHORTCUTS: readonly [string, string][] = [
  ['B', 'Toggle Toolbox'],
  ['N', 'Place Building'],
  ['R', 'Build Road'],
  ['V', 'Select / Move'],
  ['X', 'Erase'],
  ['Q / E', 'Rotate 45° CCW / CW'],
  ['Esc', 'Cancel / Exit tool'],
  ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
  ['Delete', 'Delete selected'],
];

export function TopBar() {
  const projectName = useGraphStore((s) => s.projectName);
  const setProjectName = useGraphStore((s) => s.setProjectName);
  const vertexCount = useGraphStore((s) => s.graph.vertices.length);
  const edgeCount = useGraphStore((s) => s.graph.edges.length);
  const canUndo = useGraphStore((s) => s.undoStack.length > 0);
  const canRedo = useGraphStore((s) => s.redoStack.length > 0);
  const showGrid = useGraphStore((s) => s.showGrid);
  const cameraProjection = useGraphStore((s) => s.cameraProjection);
  const undo = useGraphStore((s) => s.undo);
  const redo = useGraphStore((s) => s.redo);
  const toggleGrid = useGraphStore((s) => s.toggleGrid);
  const setCameraProjection = useGraphStore((s) => s.setCameraProjection);
  const requestCameraReset = useGraphStore((s) => s.requestCameraReset);

  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <header style={barStyle} aria-label="Top Bar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontWeight: 700, letterSpacing: '-0.01em' }}>Graph World</span>
        <span style={{ color: 'var(--ui-border)' }}>|</span>
        <input
          type="text"
          aria-label="Project Name"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          style={{
            border: '1px solid transparent',
            background: 'transparent',
            color: 'var(--ui-text-primary)',
            fontSize: 13,
            fontWeight: 500,
            padding: '2px 6px',
            borderRadius: 4,
            width: 150,
          }}
        />
        <span
          style={{
            fontSize: 11,
            color: 'var(--ui-text-muted)',
            fontFamily: 'var(--font-mono)',
          }}
          title="Vertices and Edges"
        >
          {vertexCount}V · {edgeCount}E
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative' }}>
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          style={canUndo ? btnStyle : disabledBtnStyle}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          ↶ Undo
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          style={canRedo ? btnStyle : disabledBtnStyle}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
        >
          ↷ Redo
        </button>
        <button
          type="button"
          onClick={toggleGrid}
          style={{
            ...btnStyle,
            background: showGrid ? 'var(--ui-accent-active)' : '#fff',
            borderColor: showGrid ? 'var(--ui-accent-stroke)' : 'var(--ui-border)',
          }}
          title="Toggle Placement Grid"
          aria-label="Toggle Grid"
        >
          Grid
        </button>
        <button
          type="button"
          onClick={() =>
            setCameraProjection(cameraProjection === 'perspective' ? 'orthographic' : 'perspective')
          }
          aria-pressed={cameraProjection === 'orthographic'}
          style={{
            ...btnStyle,
            background: cameraProjection === 'orthographic' ? 'var(--ui-accent-active)' : '#fff',
            borderColor:
              cameraProjection === 'orthographic' ? 'var(--ui-accent-stroke)' : 'var(--ui-border)',
          }}
          title="Switch between Perspective and Orthographic projection (ADR-002)"
          aria-label="Toggle Perspective or Orthographic Camera"
        >
          {cameraProjection === 'orthographic' ? 'Ortho' : 'Persp'}
        </button>
        <button
          type="button"
          onClick={requestCameraReset}
          style={btnStyle}
          title="Reset Camera Position"
          aria-label="Reset Camera Position"
        >
          Reset View
        </button>
        <button
          type="button"
          onClick={() => setHelpOpen((v) => !v)}
          style={{
            ...btnStyle,
            background: helpOpen ? 'var(--ui-accent-active)' : '#fff',
          }}
          title="Keyboard Shortcuts"
          aria-label="Help and Keyboard Shortcuts"
        >
          ?
        </button>

        {helpOpen && (
          <div
            role="dialog"
            aria-label="Keyboard Shortcuts"
            style={{
              position: 'absolute',
              top: 36,
              right: 0,
              width: 240,
              padding: 12,
              borderRadius: 10,
              background: 'var(--ui-surface)',
              border: '1px solid var(--ui-border)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
              zIndex: 40,
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 12 }}>
              Keyboard Shortcuts
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11 }}>
              {SHORTCUTS.map(([k, desc]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <kbd
                    style={{
                      fontFamily: 'var(--font-mono)',
                      background: '#fff',
                      border: '1px solid var(--ui-border)',
                      borderRadius: 4,
                      padding: '1px 5px',
                      fontSize: 10,
                    }}
                  >
                    {k}
                  </kbd>
                  <span style={{ color: 'var(--ui-text-muted)' }}>{desc}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
