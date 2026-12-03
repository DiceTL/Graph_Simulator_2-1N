import { useState, type CSSProperties } from 'react';
import { STARTER_BUILDING_STYLE_IDS } from '../../core/graph/index.ts';
import { formatEdgeLabel } from '../../renderer/roads.ts';
import { useGraphStore } from '../../state/useGraphStore.ts';

const STYLE_NAMES: Readonly<Record<string, string>> = {
  cottage_terracotta: 'Terracotta Cottage',
  timber_house: 'Timber House',
  stepped_townhouse: 'Stepped Townhouse',
  bakery_shop: 'Bakery Storefront',
  brick_apartment: 'Brick Apartment',
  clock_hall: 'Civic Clock Hall',
};

const cardStyle: CSSProperties = {
  position: 'fixed',
  right: 16,
  bottom: 16,
  zIndex: 25,
  width: 224,
  padding: 10,
  borderRadius: 12,
  background: 'var(--ui-surface)',
  border: '1px solid var(--ui-border)',
  boxShadow: '0 10px 28px rgba(0,0,0,0.13)',
  backdropFilter: 'blur(10px)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 12,
  color: 'var(--ui-text-primary)',
};

const actionBtnStyle: CSSProperties = {
  padding: '5px 8px',
  borderRadius: 6,
  border: '1px solid var(--ui-border)',
  background: '#fff',
  color: 'var(--ui-text-primary)',
  cursor: 'pointer',
  fontSize: 12,
  textAlign: 'left',
  fontWeight: 500,
};

export function ContextualMenus() {
  const graph = useGraphStore((s) => s.graph);
  const selectedVertexId = useGraphStore((s) => s.selectedVertexId);
  const selectedEdgeId = useGraphStore((s) => s.selectedEdgeId);
  const coLocatedEdgeIds = useGraphStore((s) => s.coLocatedEdgeIds);
  const placementPreview = useGraphStore((s) => s.placementPreview);

  const renameBuilding = useGraphStore((s) => s.renameBuilding);
  const startConnectFromVertex = useGraphStore((s) => s.startConnectFromVertex);
  const rotateBuilding = useGraphStore((s) => s.rotateBuilding);
  const startMovePreview = useGraphStore((s) => s.startMovePreview);
  const changeBuildingStyle = useGraphStore((s) => s.changeBuildingStyle);
  const removeBuilding = useGraphStore((s) => s.removeBuilding);
  const selectEdge = useGraphStore((s) => s.selectEdge);
  const editEdgeWeight = useGraphStore((s) => s.editEdgeWeight);
  const reverseSelectedEdge = useGraphStore((s) => s.reverseSelectedEdge);
  const addReciprocalEdge = useGraphStore((s) => s.addReciprocalEdge);
  const removeRoad = useGraphStore((s) => s.removeRoad);
  const clearSelection = useGraphStore((s) => s.clearSelection);

  const [subPanel, setSubPanel] = useState<'none' | 'rename' | 'props' | 'style' | 'weight'>('none');
  const [renameDraft, setRenameDraft] = useState('');
  const [weightDraft, setWeightDraft] = useState('');

  if (placementPreview && placementPreview.mode !== 'none') return null;

  // Building Selected Menu
  if (selectedVertexId) {
    const vertex = graph.vertices.find((v) => v.id === selectedVertexId);
    if (!vertex) return null;
    const degree = graph.edges.filter(
      (e) => e.sourceId === vertex.id || e.targetId === vertex.id,
    ).length;

    return (
      <section style={cardStyle} aria-label="Building Selected Menu">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>Building {vertex.label}</strong>
          <button
            type="button"
            onClick={() => {
              setSubPanel('none');
              clearSelection();
            }}
            aria-label="Close Menu"
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14 }}
          >
            ×
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            style={{ ...actionBtnStyle, flex: 1, textAlign: 'center' }}
            onClick={() => rotateBuilding(vertex.id, -1)}
            title="Rotate 45° CCW (Q)"
          >
            ↺ CCW
          </button>
          <button
            type="button"
            style={{ ...actionBtnStyle, flex: 1, textAlign: 'center' }}
            onClick={() => rotateBuilding(vertex.id, 1)}
            title="Rotate 45° CW (E)"
          >
            ↻ CW
          </button>
        </div>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => {
            setRenameDraft(vertex.label);
            setSubPanel((p) => (p === 'rename' ? 'none' : 'rename'));
          }}
        >
          Rename
        </button>

        {subPanel === 'rename' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (renameBuilding(vertex.id, renameDraft)) {
                setSubPanel('none');
              }
            }}
            style={{ display: 'flex', gap: 4 }}
          >
            <input
              type="text"
              aria-label="New Building Label"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={16}
              autoFocus
              style={{
                flex: 1,
                minWidth: 0,
                padding: '4px 6px',
                borderRadius: 6,
                border: '1px solid var(--ui-border)',
                fontSize: 12,
              }}
            />
            <button type="submit" style={actionBtnStyle}>
              Save
            </button>
          </form>
        )}

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => startConnectFromVertex(vertex.id)}
        >
          Connect / Build Road
        </button>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => startMovePreview(vertex.id)}
        >
          Move
        </button>

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => setSubPanel((p) => (p === 'style' ? 'none' : 'style'))}
        >
          Change Appearance
        </button>

        {subPanel === 'style' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {STARTER_BUILDING_STYLE_IDS.map((styleId) => (
              <button
                key={styleId}
                type="button"
                onClick={() => changeBuildingStyle(vertex.id, styleId)}
                style={{
                  ...actionBtnStyle,
                  fontSize: 11,
                  background:
                    vertex.buildingStyleId === styleId ? 'var(--ui-accent-active)' : '#fff',
                  borderColor:
                    vertex.buildingStyleId === styleId
                      ? 'var(--ui-accent-stroke)'
                      : 'var(--ui-border)',
                }}
              >
                {STYLE_NAMES[styleId] ?? styleId}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          style={actionBtnStyle}
          onClick={() => setSubPanel((p) => (p === 'props' ? 'none' : 'props'))}
        >
          Properties
        </button>

        {subPanel === 'props' && (
          <div
            style={{
              padding: 6,
              borderRadius: 6,
              background: '#fff',
              border: '1px solid var(--ui-border)',
              fontSize: 11,
              fontFamily: 'var(--font-mono)',
              color: 'var(--ui-text-muted)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <div>ID: {vertex.id}</div>
            <div>
              Pos: ({vertex.position.x}, {vertex.position.y})
            </div>
            <div>Angle: {vertex.orientation}°</div>
            <div>Degree: {degree}</div>
          </div>
        )}

        <button
          type="button"
          onClick={() => removeBuilding(vertex.id)}
          style={{
            ...actionBtnStyle,
            borderColor: '#e6b8b7',
            background: '#fff5f5',
            color: '#9b2c2c',
          }}
        >
          Delete Building
        </button>
      </section>
    );
  }

  // Road Selected Menu
  if (selectedEdgeId) {
    const edge = graph.edges.find((e) => e.id === selectedEdgeId);
    if (!edge) return null;
    const labelById = new Map(graph.vertices.map((v) => [v.id, v.label]));
    const srcLabel = labelById.get(edge.sourceId) ?? edge.sourceId;
    const tgtLabel = labelById.get(edge.targetId) ?? edge.targetId;
    const fullLabel = formatEdgeLabel(srcLabel, tgtLabel, edge.weight, {
      directed: graph.settings.directed,
      weighted: graph.settings.weighted,
    });
    const hasReciprocal =
      graph.settings.directed &&
      graph.edges.some(
        (e) => e.sourceId === edge.targetId && e.targetId === edge.sourceId,
      );

    return (
      <section style={cardStyle} aria-label="Road Selected Menu">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>{fullLabel}</strong>
          <button
            type="button"
            onClick={() => {
              setSubPanel('none');
              clearSelection();
            }}
            aria-label="Close Menu"
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14 }}
          >
            ×
          </button>
        </div>

        {coLocatedEdgeIds.length > 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 10, color: 'var(--ui-text-muted)' }}>
              Shared tile ({coLocatedEdgeIds.length} edges)
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {coLocatedEdgeIds.map((id) => {
                const candidate = graph.edges.find((e) => e.id === id);
                if (!candidate) return null;
                const s = labelById.get(candidate.sourceId) ?? candidate.sourceId;
                const t = labelById.get(candidate.targetId) ?? candidate.targetId;
                const active = id === selectedEdgeId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectEdge(id, coLocatedEdgeIds)}
                    style={{
                      padding: '2px 6px',
                      borderRadius: 6,
                      border: active
                        ? '1px solid var(--ui-accent-stroke)'
                        : '1px solid var(--ui-border)',
                      background: active ? 'var(--ui-accent-active)' : '#fff',
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    {formatEdgeLabel(s, t, candidate.weight, {
                      directed: graph.settings.directed,
                      weighted: false,
                    })}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {graph.settings.weighted && (
          <>
            <button
              type="button"
              style={actionBtnStyle}
              onClick={() => {
                setWeightDraft(String(edge.weight));
                setSubPanel((p) => (p === 'weight' ? 'none' : 'weight'));
              }}
            >
              Edit Weight ({edge.weight})
            </button>
            {subPanel === 'weight' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(weightDraft);
                  if (editEdgeWeight(edge.id, parsed)) {
                    setSubPanel('none');
                  }
                }}
                style={{ display: 'flex', gap: 4 }}
              >
                <input
                  type="number"
                  aria-label="Edge Weight"
                  min={1}
                  max={99}
                  step={1}
                  value={weightDraft}
                  onChange={(e) => setWeightDraft(e.target.value)}
                  autoFocus
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '4px 6px',
                    borderRadius: 6,
                    border: '1px solid var(--ui-border)',
                    fontSize: 12,
                  }}
                />
                <button type="submit" style={actionBtnStyle}>
                  Save
                </button>
              </form>
            )}
          </>
        )}

        {graph.settings.directed && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <button
              type="button"
              style={actionBtnStyle}
              onClick={() => reverseSelectedEdge(edge.id)}
            >
              Reverse Direction
            </button>
            {!hasReciprocal && (
              <button
                type="button"
                style={actionBtnStyle}
                onClick={() => addReciprocalEdge(edge.id)}
              >
                Add Reciprocal ({tgtLabel} → {srcLabel})
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => removeRoad(edge.id)}
          style={{
            ...actionBtnStyle,
            borderColor: '#e6b8b7',
            background: '#fff5f5',
            color: '#9b2c2c',
          }}
        >
          Delete Connection
        </button>
      </section>
    );
  }

  return null;
}
