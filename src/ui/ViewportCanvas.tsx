import { useEffect, useRef } from 'react';
import { WorldSceneManager } from '../renderer/WorldSceneManager.ts';
import { useGraphStore } from '../state/useGraphStore.ts';

export function ViewportCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<WorldSceneManager | null>(null);
  const graph = useGraphStore((s) => s.graph);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const manager = new WorldSceneManager(container);
    managerRef.current = manager;
    manager.syncGraph(useGraphStore.getState().graph);

    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, []);

  useEffect(() => {
    managerRef.current?.syncGraph(graph);
  }, [graph]);

  return (
    <div
      ref={containerRef}
      aria-label="Graph World 3D Diorama"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    />
  );
}
