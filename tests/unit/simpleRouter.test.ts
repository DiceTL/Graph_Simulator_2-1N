import { describe, expect, it } from 'vitest';
import { addEdge, addVertex, createEmptyGraph, type GraphData, type GraphResult } from '../../src/core/graph/index.ts';
import {
  BUILDING_HALF_FOOTPRINT,
  getBuildingEntranceAnchor,
  routeAllRoads,
} from '../../src/core/routing/index.ts';

function unwrap<T>(res: GraphResult<T>): { graph: GraphData; value: T } {
  if (!res.ok) throw new Error(`${res.code}: ${res.message}`);
  return { graph: res.graph, value: res.value };
}

describe('simpleRouter', () => {
  it('places entrance anchors flush on the building footprint facing the target', () => {
    const anchorRight = getBuildingEntranceAnchor({ x: -5, y: 0 }, { x: 5, y: 2 });
    expect(anchorRight).toEqual({ x: -5 + BUILDING_HALF_FOOTPRINT, y: 0 });

    const anchorDown = getBuildingEntranceAnchor({ x: 0, y: -5 }, { x: 1, y: 5 });
    expect(anchorDown).toEqual({ x: 0, y: -5 + BUILDING_HALF_FOOTPRINT });
  });

  it('connects road endpoints flush to both building entrance anchors deterministically', () => {
    let g = createEmptyGraph();
    const a = unwrap(addVertex(g, { position: { x: -5, y: -2 } }));
    const b = unwrap(addVertex(a.graph, { position: { x: 5, y: 2 } }));
    g = unwrap(addEdge(b.graph, { sourceId: a.value.id, targetId: b.value.id })).graph;

    const routes1 = routeAllRoads(g);
    const routes2 = routeAllRoads(g);

    expect(routes1).toEqual(routes2);
    expect(routes1).toHaveLength(1);

    const route = routes1[0];
    expect(route?.points[0]).toEqual({ x: -5 + BUILDING_HALF_FOOTPRINT, y: -2 });
    expect(route?.points[route.points.length - 1]).toEqual({ x: 5 - BUILDING_HALF_FOOTPRINT, y: 2 });
  });
});
