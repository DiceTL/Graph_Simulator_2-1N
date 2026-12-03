import { describe, expect, it } from 'vitest';
import { addEdge, addVertex, createEmptyGraph } from '../../src/core/graph/index.ts';
import {
  snapPointToGrid,
  stepDiscreteOrientation,
  validateBuildingPlacement,
} from '../../src/core/routing/index.ts';

describe('T1.4b validateBuildingPlacement & orientation stepping', () => {
  it('snaps coordinates to integer grid and steps discrete orientations cleanly by 45°', () => {
    expect(snapPointToGrid({ x: 2.4, y: -3.6 })).toEqual({ x: 2, y: -4 });
    expect(stepDiscreteOrientation(0, 1)).toBe(45);
    expect(stepDiscreteOrientation(0, -1)).toBe(315);
    expect(stepDiscreteOrientation(315, 1)).toBe(0);
    expect(stepDiscreteOrientation(90, -1)).toBe(45);
  });

  it('accepts unobstructed placement inside buildable bounds and rejects out-of-bounds', () => {
    const empty = createEmptyGraph();
    const ok = validateBuildingPlacement(empty, { x: 0, y: 0 }, 0);
    expect(ok.valid).toBe(true);
    expect(ok.reasonCode).toBe('OK');
    expect(ok.intersectingCells.length).toBe(9);

    const oob = validateBuildingPlacement(empty, { x: 17, y: 0 }, 0);
    expect(oob.valid).toBe(false);
    expect(oob.reasonCode).toBe('OUT_OF_BOUNDS');
  });

  it('rejects building overlap and insufficient clearance while allowing ignoreVertexId in Move mode', () => {
    let g = createEmptyGraph();
    const v1 = addVertex(g, { position: { x: 0, y: 0 }, orientation: 0 });
    if (!v1.ok) throw new Error('setup failed');
    g = v1.graph;

    const overlap = validateBuildingPlacement(g, { x: 1, y: 0 }, 0);
    expect(overlap.valid).toBe(false);
    expect(overlap.reasonCode).toBe('BUILDING_OVERLAP');

    const tooClose = validateBuildingPlacement(g, { x: 3, y: 0 }, 0);
    expect(tooClose.valid).toBe(false);
    expect(tooClose.reasonCode).toBe('INSUFFICIENT_CLEARANCE');

    // Moving v1 itself ignores v1's old footprint
    const selfMove = validateBuildingPlacement(g, { x: 1, y: 0 }, 45, {
      ignoreVertexId: v1.value.id,
    });
    expect(selfMove.valid).toBe(true);
    expect(selfMove.centerInsideCells.length).toBe(13);
    expect(selfMove.intersectingCells.length).toBe(21);
  });

  it('rejects placement overlapping an existing non-incident road or forecourt', () => {
    let g = createEmptyGraph();
    const v1 = addVertex(g, { position: { x: -8, y: 0 }, orientation: 0 });
    if (!v1.ok) throw new Error('setup failed');
    g = v1.graph;
    const v2 = addVertex(g, { position: { x: 8, y: 0 }, orientation: 0 });
    if (!v2.ok) throw new Error('setup failed');
    g = v2.graph;
    const e1 = addEdge(g, { sourceId: v1.value.id, targetId: v2.value.id, weight: 5 });
    if (!e1.ok) throw new Error('setup failed');
    g = e1.graph;

    // Directly on the road corridor between (-8,0) and (8,0)
    const onRoad = validateBuildingPlacement(g, { x: 0, y: 0 }, 0);
    expect(onRoad.valid).toBe(false);
    expect(['ROAD_OVERLAP', 'FORECOURT_CONFLICT']).toContain(onRoad.reasonCode);
  });
});
