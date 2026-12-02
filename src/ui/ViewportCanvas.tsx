import { useEffect, useRef } from 'react';
import { WorldSceneManager } from '../renderer/WorldSceneManager.ts';
import { useGraphStore } from '../state/useGraphStore.ts';

export function ViewportCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<WorldSceneManager | null>(null);
  const graph = useGraphStore((s) => s.graph);
  const showGrid = useGraphStore((s) => s.showGrid);
  const cameraProjection = useGraphStore((s) => s.cameraProjection);
  const cameraFovDeg = useGraphStore((s) => s.cameraFovDeg);
  const cameraCommand = useGraphStore((s) => s.cameraCommand);
  const cameraCommandSeq = useGraphStore((s) => s.cameraCommandSeq);
  const cameraViewOverride = useGraphStore((s) => s.cameraViewOverride);
  const cameraViewOverrideSeq = useGraphStore((s) => s.cameraViewOverrideSeq);
  const prototypeActive = useGraphStore((s) => s.prototypeActive);
  const prototypeOverlays = useGraphStore((s) => s.prototypeOverlays);
  const selectedVertexId = useGraphStore((s) => s.selectedVertexId);
  const selectedEdgeId = useGraphStore((s) => s.selectedEdgeId);
  const hoveredEdgeId = useGraphStore((s) => s.hoveredEdgeId);
  const hoveredTileEdgeIds = useGraphStore((s) => s.hoveredTileEdgeIds);
  const setCameraSnapshot = useGraphStore((s) => s.setCameraSnapshot);
  const selectVertex = useGraphStore((s) => s.selectVertex);
  const selectEdge = useGraphStore((s) => s.selectEdge);
  const setHoveredEdge = useGraphStore((s) => s.setHoveredEdge);
  const clearSelection = useGraphStore((s) => s.clearSelection);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialState = useGraphStore.getState();
    const manager = new WorldSceneManager(container, {
      showGrid: initialState.showGrid,
      projectionMode: initialState.cameraProjection,
      onCameraChange: (snapshot) => setCameraSnapshot(snapshot),
      onSelectVertex: (vertexId) => selectVertex(vertexId),
      onSelectEdge: (edgeId, coLocated) => selectEdge(edgeId, coLocated),
      onHoverEdge: (edgeId, coLocated) => setHoveredEdge(edgeId, coLocated),
      onClearSelection: () => clearSelection(),
    });
    managerRef.current = manager;
    if (initialState.cameraViewOverride) {
      manager.setCalibrationView(initialState.cameraViewOverride);
    }
    if (initialState.prototypeActive) {
      manager.setOrientationPrototype({ overlays: initialState.prototypeOverlays });
    } else {
      manager.syncGraph(initialState.graph);
    }

    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, [setCameraSnapshot, selectVertex, selectEdge, setHoveredEdge, clearSelection]);

  useEffect(() => {
    managerRef.current?.syncGraph(graph);
  }, [graph]);

  useEffect(() => {
    managerRef.current?.setSelectionState({
      selectedVertexId,
      selectedEdgeId,
      hoveredEdgeId,
      hoveredTileEdgeIds,
    });
  }, [selectedVertexId, selectedEdgeId, hoveredEdgeId, hoveredTileEdgeIds]);

  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;
    if (prototypeActive) {
      manager.setOrientationPrototype({ overlays: prototypeOverlays });
    } else {
      manager.setOrientationPrototype(null);
    }
  }, [prototypeActive, prototypeOverlays]);

  useEffect(() => {
    managerRef.current?.setGridVisible(showGrid);
  }, [showGrid]);

  useEffect(() => {
    managerRef.current?.setProjectionMode(cameraProjection);
  }, [cameraProjection]);

  useEffect(() => {
    managerRef.current?.setFovDeg(cameraFovDeg);
  }, [cameraFovDeg]);

  useEffect(() => {
    if (cameraCommandSeq === 0) return;
    const manager = managerRef.current;
    if (!manager) return;
    if (cameraCommand === 'zoomIn') manager.zoomIn();
    else if (cameraCommand === 'zoomOut') manager.zoomOut();
    else if (cameraCommand === 'reset') manager.resetCamera();
  }, [cameraCommand, cameraCommandSeq]);

  useEffect(() => {
    if (cameraViewOverrideSeq === 0 || !cameraViewOverride) return;
    managerRef.current?.setCalibrationView(cameraViewOverride);
  }, [cameraViewOverride, cameraViewOverrideSeq]);

  return (
    <div
      ref={containerRef}
      aria-label="Graph World 3D Diorama"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    />
  );
}
