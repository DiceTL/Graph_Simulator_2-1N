import type { CSSProperties } from 'react';
import {
  useGraphStore,
  type EditorTool,
  type ToolboxSection,
} from '../../state/useGraphStore.ts';

const BUILD_TOOLS: readonly { id: EditorTool; label: string; key: string }[] = [
  { id: 'place', label: 'Place Building', key: 'N' },
  { id: 'road', label: 'Build Road', key: 'R' },
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'erase', label: 'Erase', key: 'X' },
  { id: 'edit', label: 'Edit', key: '' },
];

const pillStyle: CSSProperties = {
  position: 'fixed',
  left: 14,
  top: '50%',
  transform: 'translateY(-50%)',
  zIndex: 25,
  padding: '8px 12px',
  borderRadius: 10,
  background: 'var(--ui-surface)',
  border: '1px solid var(--ui-border)',
  boxShadow: '0 6px 20px rgba(0,0,0,0.1)',
  backdropFilter: 'blur(8px)',
  color: 'var(--ui-text-primary)',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 600,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
};

const dockStyle: CSSProperties = {
  position: 'fixed',
  left: 14,
  top: '50%',
  transform: 'translateY(-50%)',
  zIndex: 25,
  width: 210,
  borderRadius: 12,
  background: 'var(--ui-surface)',
  border: '1px solid var(--ui-border)',
  boxShadow: '0 10px 28px rgba(0,0,0,0.13)',
  backdropFilter: 'blur(10px)',
  padding: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
};

const tabRowStyle: CSSProperties = {
  display: 'flex',
  gap: 4,
  borderBottom: '1px solid var(--ui-border)',
  paddingBottom: 6,
};

export function Toolbox() {
  const toolboxOpen = useGraphStore((s) => s.toolboxOpen);
  const toolboxSection = useGraphStore((s) => s.toolboxSection);
  const activeTool = useGraphStore((s) => s.activeTool);
  const showGrid = useGraphStore((s) => s.showGrid);
  const toggleToolbox = useGraphStore((s) => s.toggleToolbox);
  const openToolboxSection = useGraphStore((s) => s.openToolboxSection);
  const setActiveTool = useGraphStore((s) => s.setActiveTool);
  const toggleGrid = useGraphStore((s) => s.toggleGrid);
  const requestCameraReset = useGraphStore((s) => s.requestCameraReset);
  const clearWorld = useGraphStore((s) => s.clearWorld);
  const resetStarterTown = useGraphStore((s) => s.resetStarterTown);

  if (!toolboxOpen) {
    return (
      <button
        type="button"
        onClick={toggleToolbox}
        style={pillStyle}
        title="Open Toolbox (B)"
        aria-label="Open Toolbox"
      >
        <span>🧰</span>
        <span>Toolbox</span>
      </button>
    );
  }

  const sections: readonly { id: ToolboxSection; label: string }[] = [
    { id: 'build', label: 'Build' },
    { id: 'algorithms', label: 'Algos' },
    { id: 'world', label: 'World' },
  ];

  return (
    <aside style={dockStyle} aria-label="Toolbox">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 700, fontSize: 12 }}>Toolbox</span>
        <button
          type="button"
          onClick={toggleToolbox}
          aria-label="Close Toolbox"
          title="Collapse Toolbox (B) — keeps active tool"
          style={{
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            color: 'var(--ui-text-muted)',
            fontSize: 14,
            padding: '0 4px',
          }}
        >
          ×
        </button>
      </div>

      <div style={tabRowStyle} role="tablist" aria-label="Toolbox Categories">
        {sections.map((sec) => {
          const active = toolboxSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => openToolboxSection(sec.id)}
              style={{
                flex: 1,
                padding: '4px 6px',
                borderRadius: 6,
                border: active ? '1px solid var(--ui-accent-stroke)' : '1px solid transparent',
                background: active ? 'var(--ui-accent-active)' : 'transparent',
                color: 'var(--ui-text-primary)',
                fontWeight: active ? 600 : 500,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {sec.label}
            </button>
          );
        })}
      </div>

      {toolboxSection === 'build' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {BUILD_TOOLS.map((tool) => {
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: active ? '1px solid var(--ui-accent-stroke)' : '1px solid var(--ui-border)',
                  background: active ? 'var(--ui-accent-active)' : '#fff',
                  color: 'var(--ui-text-primary)',
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                <span>{tool.label}</span>
                {tool.key && (
                  <kbd
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10,
                      color: 'var(--ui-text-muted)',
                    }}
                  >
                    {tool.key}
                  </kbd>
                )}
              </button>
            );
          })}
        </div>
      )}

      {toolboxSection === 'algorithms' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {['BFS', 'DFS (Iterative / Recursive)', 'Dijkstra', 'Prim', 'Kruskal'].map((alg) => (
            <button
              key={alg}
              type="button"
              disabled
              title="Available in Phase 2–3"
              style={{
                textAlign: 'left',
                padding: '6px 8px',
                borderRadius: 6,
                border: '1px solid var(--ui-border)',
                background: '#fff',
                color: 'var(--ui-text-muted)',
                opacity: 0.6,
                cursor: 'not-allowed',
                fontSize: 12,
              }}
            >
              {alg}
            </button>
          ))}
        </div>
      )}

      {toolboxSection === 'world' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button
            type="button"
            onClick={toggleGrid}
            style={{
              textAlign: 'left',
              padding: '6px 8px',
              borderRadius: 6,
              border: '1px solid var(--ui-border)',
              background: showGrid ? 'var(--ui-accent-active)' : '#fff',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {showGrid ? 'Hide Grid' : 'Show Grid'}
          </button>
          <button
            type="button"
            onClick={requestCameraReset}
            style={{
              textAlign: 'left',
              padding: '6px 8px',
              borderRadius: 6,
              border: '1px solid var(--ui-border)',
              background: '#fff',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Reset Camera
          </button>
          <button
            type="button"
            onClick={resetStarterTown}
            style={{
              textAlign: 'left',
              padding: '6px 8px',
              borderRadius: 6,
              border: '1px solid var(--ui-border)',
              background: '#fff',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Reset Starter Town
          </button>
          <button
            type="button"
            onClick={clearWorld}
            style={{
              textAlign: 'left',
              padding: '6px 8px',
              borderRadius: 6,
              border: '1px solid #e6b8b7',
              background: '#fff5f5',
              color: '#9b2c2c',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Clear World
          </button>
        </div>
      )}
    </aside>
  );
}
