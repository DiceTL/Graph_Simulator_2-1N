import { useEffect, useRef } from 'react';
import { WorldSceneManager } from '../renderer/WorldSceneManager.ts';
import { useGraphStore } from '../state/useGraphStore.ts';

export function ViewportCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<WorldSceneManager | null>(null);
  const graph = useGraphStore((s) => s.graph);
  const showGrid = useGraphStore((s) => s.showGrid);
  const cameraProjection = useGraphStore((s) => s.cameraProjection);
  const cameraCommand = useGraphStore((s) => s.cameraCommand);
  const cameraCommandSeq = useGraphStore((s) => s.cameraCommandSeq);
  const setCameraZoomDisplay = useGraphStore((s) => s.setCameraZoomDisplay);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialState = useGraphStore.getState();
    const manager = new WorldSceneManager(container, {
      showGrid: initialState.showGrid,
      projectionMode: initialState.cameraProjection,
      onCameraChange: (camState) => setCameraZoomDisplay(camState.zoom),
    });
    managerRef.current = manager;
    manager.syncGraph(initialState.graph);

    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, [setCameraZoomDisplay]);

  useEffect(() => {
    managerRef.current?.syncGraph(graph);
  }, [graph]);

  useEffect(() => {
    managerRef.current?.setGridVisible(showGrid);
  }, [showGrid]);

  useEffect(() => {
    managerRef.current?.setProjectionMode(cameraProjection);
  }, [cameraProjection]);

  useEffect(() => {
    if (cameraCommandSeq === 0) return;
    const manager = managerRef.current;
    if (!manager) return;
    if (cameraCommand === 'zoomIn') manager.zoomIn();
    else if (cameraCommand === 'zoomOut') manager.zoomOut();
    else if (cameraCommand === 'reset') manager.resetCamera();
  }, [cameraCommand, cameraCommandSeq]);

  return (
    <div
      ref={containerRef}
      aria-label="Graph World 3D Diorama"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    />
  );
}
