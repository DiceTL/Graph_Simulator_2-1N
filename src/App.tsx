import { useGraphStore } from './state/useGraphStore.ts';
import { useEditorShortcuts } from './ui/hooks/useEditorShortcuts.ts';
import { ContextualMenus } from './ui/menus/ContextualMenus.tsx';
import { ActiveToolBanner } from './ui/toolbox/ActiveToolBanner.tsx';
import { Toolbox } from './ui/toolbox/Toolbox.tsx';
import { TopBar } from './ui/top-bar/TopBar.tsx';
import { ViewportCanvas } from './ui/ViewportCanvas.tsx';

export function App() {
  const prototypeUiHidden = useGraphStore((s) => s.prototypeUiHidden);
  const lastError = useGraphStore((s) => s.lastError);
  const clearError = useGraphStore((s) => s.clearError);

  useEditorShortcuts();

  return (
    <main style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <ViewportCanvas />
      {!prototypeUiHidden && (
        <>
          <TopBar />
          <Toolbox />
          <ActiveToolBanner />
          <ContextualMenus />
          {lastError && (
            <div
              role="alert"
              style={{
                position: 'fixed',
                bottom: 18,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 35,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 12px',
                borderRadius: 8,
                background: '#fff5f5',
                border: '1px solid #e6b8b7',
                color: '#9b2c2c',
                fontSize: 12,
                fontWeight: 500,
                boxShadow: '0 6px 18px rgba(0,0,0,0.12)',
              }}
            >
              <span>{lastError}</span>
              <button
                type="button"
                onClick={clearError}
                aria-label="Dismiss message"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#9b2c2c',
                  cursor: 'pointer',
                  fontSize: 14,
                  padding: 0,
                }}
              >
                ×
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
