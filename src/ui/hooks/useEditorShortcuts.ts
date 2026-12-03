import { useEffect } from 'react';
import { useGraphStore } from '../../state/useGraphStore.ts';

/**
 * Returns true when keyboard shortcuts must be suppressed (focus is inside a text input,
 * textarea, select, or contentEditable element).
 */
export function shouldSuppressShortcut(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function useEditorShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldSuppressShortcut(event.target)) return;

      const store = useGraphStore.getState();
      const key = event.key.toLowerCase();
      const hasMod = event.ctrlKey || event.metaKey;

      if (hasMod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          store.redo();
        } else {
          store.undo();
        }
        return;
      }
      if (hasMod && key === 'y') {
        event.preventDefault();
        store.redo();
        return;
      }

      if (hasMod || event.altKey) return;

      switch (key) {
        case 'b':
          event.preventDefault();
          store.toggleToolbox();
          break;
        case 'n':
          event.preventDefault();
          store.setActiveTool('place');
          break;
        case 'r':
          event.preventDefault();
          store.setActiveTool('road');
          break;
        case 'v':
          event.preventDefault();
          store.setActiveTool('select');
          break;
        case 'x':
          event.preventDefault();
          store.setActiveTool('erase');
          break;
        case 'a':
          event.preventDefault();
          store.openToolboxSection('algorithms');
          break;
        case 'q':
          event.preventDefault();
          store.rotateActivePreviewOrSelection(-1);
          break;
        case 'e':
          event.preventDefault();
          store.rotateActivePreviewOrSelection(1);
          break;
        case 'escape':
          event.preventDefault();
          store.cancelActiveMode();
          break;
        case 'delete':
        case 'backspace':
          if (store.selectedVertexId) {
            event.preventDefault();
            store.removeBuilding(store.selectedVertexId);
          } else if (store.selectedEdgeId) {
            event.preventDefault();
            store.removeRoad(store.selectedEdgeId);
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
