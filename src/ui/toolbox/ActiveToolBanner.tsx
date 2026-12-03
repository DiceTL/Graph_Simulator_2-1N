import type { CSSProperties } from 'react';
import { useGraphStore } from '../../state/useGraphStore.ts';

const bannerStyle: CSSProperties = {
  position: 'fixed',
  top: 50,
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 25,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 12px',
  borderRadius: 10,
  background: 'var(--ui-surface)',
  border: '1px solid var(--ui-border)',
  boxShadow: '0 6px 18px rgba(0,0,0,0.1)',
  backdropFilter: 'blur(8px)',
  fontSize: 12,
  color: 'var(--ui-text-primary)',
  whiteSpace: 'nowrap',
};

const smallBtnStyle: CSSProperties = {
  padding: '3px 7px',
  borderRadius: 6,
  border: '1px solid var(--ui-border)',
  background: '#fff',
  color: 'var(--ui-text-primary)',
  cursor: 'pointer',
  fontSize: 11,
  fontWeight: 600,
};

export function ActiveToolBanner() {
  const activeTool = useGraphStore((s) => s.activeTool);
  const placementPreview = useGraphStore((s) => s.placementPreview);
  const roadSourceVertexId = useGraphStore((s) => s.roadSourceVertexId);
  const vertices = useGraphStore((s) => s.graph.vertices);
  const rotateActivePreviewOrSelection = useGraphStore((s) => s.rotateActivePreviewOrSelection);
  const cancelActiveMode = useGraphStore((s) => s.cancelActiveMode);

  const isPreview = placementPreview !== null && placementPreview.mode !== 'none';
  if (!isPreview && activeTool === 'select') return null;

  let hintText = '';
  if (placementPreview?.mode === 'place') {
    hintText = `Place Building (${placementPreview.orientation}°) — Click a valid plot. Q / E to rotate.`;
  } else if (placementPreview?.mode === 'move') {
    const moving = vertices.find((v) => v.id === placementPreview.movingVertexId);
    hintText = `Move ${moving?.label ?? 'Building'} (${placementPreview.orientation}°) — Click valid plot. Q / E to rotate.`;
  } else if (activeTool === 'road') {
    const src = roadSourceVertexId
      ? vertices.find((v) => v.id === roadSourceVertexId)
      : null;
    hintText = src
      ? `Build Road — From ${src.label}, click a destination building.`
      : 'Build Road — Click a starting building, then a destination.';
  } else if (activeTool === 'erase') {
    hintText = 'Erase — Click a building or road to delete it.';
  } else if (activeTool === 'edit') {
    hintText = 'Edit — Click a building or road to edit its properties.';
  }

  return (
    <div style={bannerStyle} role="status" aria-live="polite">
      <span style={{ fontWeight: 500 }}>{hintText}</span>

      {isPreview && !placementPreview.validation.valid && (
        <span
          style={{
            color: 'var(--preview-invalid)',
            fontWeight: 600,
            fontSize: 11,
          }}
        >
          · {placementPreview.validation.message}
        </span>
      )}

      {isPreview && (
        <>
          <button
            type="button"
            style={smallBtnStyle}
            onClick={() => rotateActivePreviewOrSelection(-1)}
            title="Rotate 45° Counterclockwise (Q)"
            aria-label="Rotate Counterclockwise"
          >
            ↺ Q
          </button>
          <button
            type="button"
            style={smallBtnStyle}
            onClick={() => rotateActivePreviewOrSelection(1)}
            title="Rotate 45° Clockwise (E)"
            aria-label="Rotate Clockwise"
          >
            ↻ E
          </button>
        </>
      )}

      <button
        type="button"
        style={smallBtnStyle}
        onClick={cancelActiveMode}
        title="Cancel / Exit (Esc)"
        aria-label="Cancel Active Tool"
      >
        Esc
      </button>
    </div>
  );
}
