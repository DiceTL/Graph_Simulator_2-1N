import { beforeEach, describe, expect, it } from 'vitest';
import { useGraphStore } from '../../src/state/useGraphStore.ts';
import { shouldSuppressShortcut } from '../../src/ui/hooks/useEditorShortcuts.ts';

describe('T1.4b editor store, holographic preview, Undo/Redo & shortcut suppression', () => {
  beforeEach(() => {
    useGraphStore.getState().resetStarterTown();
    useGraphStore.getState().setActiveTool('select');
  });

  it('suppresses keyboard shortcuts inside text inputs, textareas, selects, and contentEditable', () => {
    expect(shouldSuppressShortcut({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(shouldSuppressShortcut({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(shouldSuppressShortcut({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(
      shouldSuppressShortcut({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget),
    ).toBe(true);
    expect(shouldSuppressShortcut({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget)).toBe(
      false,
    );
    expect(shouldSuppressShortcut(null)).toBe(false);
  });

  it('supports Place preview with live Q/E rotation without exiting Place mode, rejects invalid drops, and roundtrips Undo/Redo', () => {
    const store = useGraphStore.getState();
    const initialCount = store.graph.vertices.length;

    store.setActiveTool('place');
    expect(useGraphStore.getState().placementPreview?.mode).toBe('place');

    // Rotate CW (+45°) without exiting Place mode
    useGraphStore.getState().rotateActivePreviewOrSelection(1);
    expect(useGraphStore.getState().activeTool).toBe('place');
    expect(useGraphStore.getState().placementPreview?.orientation).toBe(45);

    // Move preview to an invalid out-of-bounds spot -> confirm must NOT mutate graph, Undo, or exit Place mode
    useGraphStore.getState().updatePlacementPreviewPosition({ x: 30, y: 0 });
    expect(useGraphStore.getState().placementPreview?.validation.valid).toBe(false);
    expect(useGraphStore.getState().confirmPlacementPreview()).toBe(false);
    expect(useGraphStore.getState().graph.vertices.length).toBe(initialCount);
    expect(useGraphStore.getState().undoStack.length).toBe(0);
    expect(useGraphStore.getState().activeTool).toBe('place');
    expect(useGraphStore.getState().placementPreview?.mode).toBe('place');

    // Move preview to a valid open spot -> confirm adds vertex with orientation 45°, pushes Undo, and exits Place mode (one-shot)
    useGraphStore.getState().updatePlacementPreviewPosition({ x: -5, y: 0 });
    expect(useGraphStore.getState().placementPreview?.validation.valid).toBe(true);
    expect(useGraphStore.getState().confirmPlacementPreview()).toBe(true);
    const afterPlace = useGraphStore.getState();
    expect(afterPlace.graph.vertices.length).toBe(initialCount + 1);
    expect(afterPlace.graph.vertices[afterPlace.graph.vertices.length - 1]?.orientation).toBe(45);
    expect(afterPlace.undoStack.length).toBe(1);
    expect(afterPlace.activeTool).toBe('select');
    expect(afterPlace.placementPreview).toBeNull();

    // Re-entering Place Building mode after a successful placement works cleanly
    useGraphStore.getState().setActiveTool('place');
    expect(useGraphStore.getState().activeTool).toBe('place');
    expect(useGraphStore.getState().placementPreview?.mode).toBe('place');
    useGraphStore.getState().cancelActiveMode();

    // Undo / Redo roundtrip
    afterPlace.undo();
    expect(useGraphStore.getState().graph.vertices.length).toBe(initialCount);
    expect(useGraphStore.getState().redoStack.length).toBe(1);

    useGraphStore.getState().redo();
    expect(useGraphStore.getState().graph.vertices.length).toBe(initialCount + 1);
  });

  it('keeps Build Road mode persistent after connecting two buildings', () => {
    const store = useGraphStore.getState();
    const [a, b] = store.graph.vertices;
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    // Ensure a pair without an existing edge (starter town has 6 vertices)
    const unconnectedTarget = store.graph.vertices.find(
      (v) =>
        v.id !== a!.id &&
        !store.graph.edges.some(
          (e) =>
            (e.sourceId === a!.id && e.targetId === v.id) ||
            (e.sourceId === v.id && e.targetId === a!.id),
        ),
    );
    expect(unconnectedTarget).toBeDefined();

    useGraphStore.getState().setActiveTool('road');
    useGraphStore.getState().handleRoadToolVertexClick(a!.id);
    useGraphStore.getState().handleRoadToolVertexClick(unconnectedTarget!.id);

    expect(useGraphStore.getState().activeTool).toBe('road');
    expect(useGraphStore.getState().roadSourceVertexId).toBeNull();
  });

  it('throttles Move preview route recomputation to snapped cell / orientation changes and cancels cleanly', () => {
    const firstVertex = useGraphStore.getState().graph.vertices[0]!;
    useGraphStore.getState().startMovePreview(firstVertex.id);

    const preview1 = useGraphStore.getState().placementPreview;
    expect(preview1?.mode).toBe('move');
    expect(preview1?.previewRoutes.length).toBeGreaterThan(0);

    // Sub-pixel move within the same snapped cell must return identical state reference
    useGraphStore.getState().updatePlacementPreviewPosition({
      x: firstVertex.position.x + 0.12,
      y: firstVertex.position.y - 0.18,
    });
    expect(useGraphStore.getState().placementPreview).toBe(preview1);

    // Rotating in Move mode updates orientation and stays in Move mode
    useGraphStore.getState().rotateActivePreviewOrSelection(-1);
    expect(useGraphStore.getState().placementPreview?.mode).toBe('move');
    expect(useGraphStore.getState().placementPreview?.orientation).toBe(315);

    // Cancelling restores committed state with zero Undo pollution
    useGraphStore.getState().cancelActiveMode();
    expect(useGraphStore.getState().placementPreview).toBeNull();
    expect(useGraphStore.getState().undoStack.length).toBe(0);
    expect(useGraphStore.getState().graph.vertices[0]?.orientation).toBe(firstVertex.orientation);
  });

  it('roundtrips rename, rotate, style change, weight edit, and delete through Undo/Redo', () => {
    const v = useGraphStore.getState().graph.vertices[0]!;
    const e = useGraphStore.getState().graph.edges[0]!;

    expect(useGraphStore.getState().renameBuilding(v.id, 'Hub')).toBe(true);
    expect(useGraphStore.getState().rotateBuilding(v.id, 1)).toBe(true);
    expect(useGraphStore.getState().changeBuildingStyle(v.id, 'clock_hall')).toBe(true);
    expect(useGraphStore.getState().editEdgeWeight(e.id, 42)).toBe(true);
    useGraphStore.getState().removeRoad(e.id);

    expect(useGraphStore.getState().undoStack.length).toBe(5);
    expect(useGraphStore.getState().graph.edges.some((x) => x.id === e.id)).toBe(false);

    // Undo all 5 edits
    for (let i = 0; i < 5; i++) {
      useGraphStore.getState().undo();
    }
    const restored = useGraphStore.getState().graph;
    expect(restored.vertices.find((x) => x.id === v.id)?.label).toBe(v.label);
    expect(restored.vertices.find((x) => x.id === v.id)?.orientation).toBe(v.orientation);
    expect(restored.vertices.find((x) => x.id === v.id)?.buildingStyleId).toBe(v.buildingStyleId);
    expect(restored.edges.find((x) => x.id === e.id)?.weight).toBe(e.weight);
  });
});
