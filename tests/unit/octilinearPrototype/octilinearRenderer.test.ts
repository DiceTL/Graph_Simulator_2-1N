import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultAssetRegistry } from '../../../src/renderer/assets/AssetRegistry.ts';
import { disposeRoadGroup, resolveRoadPickFromHits } from '../../../src/renderer/roads.ts';
import {
  addEdge,
  addVertex,
  createEmptyGraph,
} from '../../../src/core/graph/index.ts';
import {
  computeExperimentalOctilinearNetwork,
  getOverpassDeckCenterY,
  getPrototypeFixture,
  OVERPASS_DECK_THICK,
  PROTOTYPE_FIXTURES,
  type BoardPreset,
  type LabelStrategy,
} from '../../../src/prototypes/octilinear/core/index.ts';
import {
  boxIntersectsAABB,
  boxIntersectsCircle,
  computeExperimentalLabelPlacements,
  plaqueHalfExtents,
  plaquesOverlap,
} from '../../../src/prototypes/octilinear/renderer/labels.ts';
import {
  createExperimentalHighlightGroup,
  createExperimentalOctilinearSceneGroup,
  EXP_Y_ASPHALT,
  EXP_Y_CURB,
  EXP_Y_MARKING,
  EXP_Y_OVERPASS_DECK,
  EXP_Y_OVERPASS_SHADOW,
} from '../../../src/prototypes/octilinear/renderer/prototypeScene.ts';

describe('T1.3c Experimental Renderer, Canonical Labels & Disposal', () => {
  it('enforces exact ADR-012 canonical label notation across L1, L2, L3 (never A ↔ B)', () => {
    const undirectedGraph = getPrototypeFixture('cross4').build({ board: 'B1' });
    const undirectedRes = computeExperimentalOctilinearNetwork(undirectedGraph, {
      envelope: 'W2',
      board: 'B1',
    });

    const directedGraph = getPrototypeFixture('directed_reciprocal_crossing').build({ board: 'B1' });
    const directedRes = computeExperimentalOctilinearNetwork(directedGraph, {
      envelope: 'W2',
      board: 'B1',
    });

    for (const strategy of ['L1', 'L2', 'L3'] as const satisfies readonly LabelStrategy[]) {
      const uPlan = computeExperimentalLabelPlacements(undirectedGraph, undirectedRes, strategy);
      expect(uPlan.signposts.length).toBeGreaterThanOrEqual(undirectedGraph.edges.length);
      for (const s of uPlan.signposts) {
        expect(s.label).toMatch(/^[A-Z]+ \u2013 [A-Z]+ \| \d+$/);
        expect(s.label).not.toContain('\u2194');
      }
      if (strategy === 'L2') {
        expect(uPlan.signposts).toHaveLength(undirectedGraph.edges.length);
        expect(uPlan.continuationMarkings).toHaveLength(0);
      }
      if (strategy === 'L3') {
        expect(uPlan.signposts).toHaveLength(undirectedGraph.edges.length);
        expect(uPlan.continuationMarkings.length).toBeGreaterThan(0);
        for (const m of uPlan.continuationMarkings) {
          expect(m.label).toMatch(/^[A-Z]+ \u2013 [A-Z]+$/);
          expect(m.label).not.toContain('\u2194');
        }
      }
      if (strategy === 'L1') {
        // Opposite approaches on both sides of the 4-route crossing -> 8 plaques
        expect(uPlan.signposts.length).toBeGreaterThan(undirectedGraph.edges.length);
      }

      const dPlan = computeExperimentalLabelPlacements(directedGraph, directedRes, strategy);
      for (const s of dPlan.signposts) {
        expect(s.label).toMatch(/^[A-Z]+ \u2192 [A-Z]+ \| \d+$/);
        expect(s.label).not.toContain('\u2194');
      }
    }
  });

  it('builds selectable per-edge picking strips distinguishing reciprocal directed lanes independently', () => {
    const graph = getPrototypeFixture('directed_reciprocal_crossing').build({ board: 'B1' });
    const res = computeExperimentalOctilinearNetwork(graph, { envelope: 'W2', board: 'B1' });
    const built = createExperimentalOctilinearSceneGroup(graph, res, 'L2');

    const pickStrips: THREE.Mesh[] = [];
    built.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData?.selectableKind === 'edge_strip') {
        pickStrips.push(obj);
      }
    });

    const pickedEdgeIds = new Set(pickStrips.map((m) => String(m.userData.edgeId)));
    expect(pickedEdgeIds.size).toBe(graph.edges.length);

    // Reciprocal pair strips sit at distinct Z coordinates along the horizontal E-W route
    const recIds = res.routes.filter((r) => r.isReciprocal).map((r) => r.edgeId);
    const stripA = pickStrips.find((m) => m.userData.edgeId === recIds[0])!;
    const stripB = pickStrips.find((m) => m.userData.edgeId === recIds[1])!;
    expect(Math.abs(stripA.position.z - stripB.position.z)).toBeGreaterThan(0.25);

    const pickA = resolveRoadPickFromHits([{ userData: stripA.userData, distance: 10 }], null, true);
    const pickB = resolveRoadPickFromHits([{ userData: stripB.userData, distance: 10 }], null, true);
    expect(pickA?.edgeId).toBe(recIds[0]);
    expect(pickB?.edgeId).toBe(recIds[1]);

    disposeRoadGroup(built.group);
  });

  it('applies B3 building scaling only inside the experimental wrapper without mutating AssetRegistry', () => {
    const registry = createDefaultAssetRegistry();
    const graph = getPrototypeFixture('cross2').build({ board: 'B3' });
    const res = computeExperimentalOctilinearNetwork(graph, { envelope: 'W2', board: 'B3' });
    const built = createExperimentalOctilinearSceneGroup(graph, res, 'L2', registry);

    // Production AssetRegistry still builds unscaled 3.0x3.0 plinths
    const freshProd = registry.buildBuilding('timber_house');
    expect(freshProd.footprint.width).toBe(3.0);
    expect(freshProd.group.scale.x).toBe(1);

    // Experimental building heights are scaled by 2.6/3.0
    const v0Height = built.buildingHeightsByVertexId.get(graph.vertices[0]!.id)!;
    const prodCottage = registry.buildBuilding('cottage_terracotta');
    expect(v0Height).toBeCloseTo(prodCottage.roofTopY * (2.6 / 3.0), 4);

    disposeRoadGroup(built.group);
    disposeRoadGroup(freshProd.group);
    disposeRoadGroup(prodCottage.group);
  });

  it('builds experimental highlight overlays and disposes all geometries, non-shared materials, and textures cleanly', () => {
    const graph = getPrototypeFixture('cross5').build({ board: 'B1' });
    const res = computeExperimentalOctilinearNetwork(graph, { envelope: 'W2', board: 'B1' });
    const built = createExperimentalOctilinearSceneGroup(graph, res, 'L3');
    const overlay = createExperimentalHighlightGroup(
      graph,
      res,
      built.buildingHeightsByVertexId,
      {
        selectedEdgeId: graph.edges[0]!.id,
        hoveredEdgeId: graph.edges[4]!.id,
        selectedVertexId: null,
      },
    );
    expect(overlay).not.toBeNull();

    const seenGeos = new Set<THREE.BufferGeometry>();
    const seenMats = new Set<THREE.Material>();
    const geoSpies: Array<ReturnType<typeof vi.spyOn>> = [];
    const matSpies: Array<ReturnType<typeof vi.spyOn>> = [];

    const spyOnTree = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          if (!seenGeos.has(obj.geometry)) {
            seenGeos.add(obj.geometry);
            geoSpies.push(vi.spyOn(obj.geometry, 'dispose'));
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m.userData?.shared && !seenMats.has(m)) {
              seenMats.add(m);
              matSpies.push(vi.spyOn(m, 'dispose'));
            }
          }
        } else if (obj instanceof THREE.Sprite) {
          if (!seenGeos.has(obj.geometry)) {
            seenGeos.add(obj.geometry);
            geoSpies.push(vi.spyOn(obj.geometry, 'dispose'));
          }
          if (!seenMats.has(obj.material)) {
            seenMats.add(obj.material);
            matSpies.push(vi.spyOn(obj.material, 'dispose'));
          }
        }
      });
    };

    spyOnTree(built.group);
    spyOnTree(overlay!);

    disposeRoadGroup(built.group);
    disposeRoadGroup(overlay!);

    expect(geoSpies.length).toBeGreaterThan(20);
    expect(matSpies.length).toBeGreaterThan(20);
    for (const s of geoSpies) expect(s).toHaveBeenCalled();
    for (const s of matSpies) expect(s).toHaveBeenCalled();
  });

  it('places L2 plaques with zero plaque overlap, zero Crossing Zone intrusion, zero building-lot intrusion, and deterministic order across all 17 fixtures', () => {
    for (const fixture of PROTOTYPE_FIXTURES) {
      const boards: readonly BoardPreset[] =
        fixture.id === 'k33' || fixture.id === 'town12' ? ['B1', 'B2'] : ['B1'];
      for (const board of boards) {
        const graph = fixture.build({
          board,
          buildingRotation: fixture.id === 'star_k1_9' ? 45 : 0,
        });
        const res = computeExperimentalOctilinearNetwork(graph, { envelope: 'W2', board });
        const plan = computeExperimentalLabelPlacements(graph, res, 'L2');

        expect(plan.unplacedEdgeIds, `${fixture.id}/${board} unplaced`).toHaveLength(0);
        expect(plan.signposts, `${fixture.id}/${board} count`).toHaveLength(graph.edges.length);

        const boxes = plan.signposts.map((s) => ({
          edgeId: s.edgeId,
          label: s.label,
          x: s.x,
          z: s.z,
          ...plaqueHalfExtents(s.plaqueWidth),
        }));

        for (let i = 0; i < boxes.length; i++) {
          const a = boxes[i]!;
          expect(a.label).not.toContain('\u2194');
          for (let j = i + 1; j < boxes.length; j++) {
            const b = boxes[j]!;
            expect(
              plaquesOverlap(a, b),
              `${fixture.id}/${board} plaques overlap: ${a.label} & ${b.label}`,
            ).toBe(false);
          }
          for (const cz of res.crossingZones) {
            expect(
              boxIntersectsCircle(a.x, a.z, a.hx, a.hz, cz.center.x, cz.center.y, cz.radius + 0.2),
              `${fixture.id}/${board} plaque ${a.label} intrudes CrossingZone ${cz.id}`,
            ).toBe(false);
          }
          for (const v of graph.vertices) {
            const lot = res.board.lotHalfExtent - 0.16;
            expect(
              boxIntersectsAABB(
                a.x,
                a.z,
                a.hx,
                a.hz,
                v.position.x - lot,
                v.position.x + lot,
                v.position.y - lot,
                v.position.y + lot,
              ),
              `${fixture.id}/${board} plaque ${a.label} overlaps building lot ${v.label}`,
            ).toBe(false);
          }
        }
      }
    }

    // Determinism check under reversed vertex & edge insertion order for star_k1_9
    const base = getPrototypeFixture('star_k1_9').build({ board: 'B1', buildingRotation: 45 });
    const basePlan = computeExperimentalLabelPlacements(
      base,
      computeExperimentalOctilinearNetwork(base, { envelope: 'W2', board: 'B1' }),
      'L2',
    );
    let rev = createEmptyGraph(base.settings);
    const idMap = new Map<string, string>();
    for (const v of [...base.vertices].reverse()) {
      const r = addVertex(rev, {
        position: v.position,
        label: v.label,
        buildingStyleId: v.buildingStyleId,
        orientation: v.orientation,
      });
      if (!r.ok) throw new Error(r.message);
      rev = r.graph;
      idMap.set(v.id, r.value.id);
    }
    for (const e of [...base.edges].reverse()) {
      const r = addEdge(rev, {
        sourceId: idMap.get(e.sourceId)!,
        targetId: idMap.get(e.targetId)!,
        weight: e.weight,
      });
      if (!r.ok) throw new Error(r.message);
      rev = r.graph;
    }
    const revPlan = computeExperimentalLabelPlacements(
      rev,
      computeExperimentalOctilinearNetwork(rev, { envelope: 'W2', board: 'B1' }),
      'L2',
    );
    const norm = (p: typeof basePlan) =>
      p.signposts
        .map((s) => `${s.label}@${s.x.toFixed(2)},${s.z.toFixed(2)}`)
        .sort();
    expect(norm(revPlan)).toEqual(norm(basePlan));
  });

  it('renders chunky elevated overpass decks, ramps, and clean disposal on cross4 and cross5', () => {
    for (const fid of ['cross4', 'cross5'] as const) {
      const graph = getPrototypeFixture(fid).build({ board: 'B1' });
      const res = computeExperimentalOctilinearNetwork(graph, { envelope: 'W2', board: 'B1' });
      const built = createExperimentalOctilinearSceneGroup(graph, res, 'L2');

      let elevatedDeckMeshes = 0;
      let rampMeshes = 0;
      built.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.userData?.selectableKind === 'overpass_deck' && obj.position.y >= EXP_Y_OVERPASS_DECK) {
            elevatedDeckMeshes += 1;
          }
          if (obj.name.startsWith('exp_ramp_')) {
            rampMeshes += 1;
          }
        }
      });

      expect(elevatedDeckMeshes, `${fid} elevated deck meshes`).toBeGreaterThan(0);
      expect(rampMeshes, `${fid} ramp meshes`).toBeGreaterThanOrEqual(2);
      disposeRoadGroup(built.group);
    }
  });

  it('renders non-colliding Level-1 and Level-2 overpass decks and parapets in 3D with clean disposal', () => {
    let g = createEmptyGraph({ directed: false, weighted: true, neighborOrder: 'creation' });
    const coords = [
      { x: -6, y: 0 },
      { x: 6, y: 0 },
      { x: -11, y: -5 },
      { x: 11, y: 5 },
      { x: 0, y: -6 },
      { x: 0, y: 6 },
      { x: 6, y: -6 },
      { x: -6, y: 6 },
      { x: -6, y: -6 },
      { x: 6, y: 6 },
      { x: -11, y: 5 },
      { x: 11, y: -5 },
    ];
    const ids: string[] = [];
    for (const pos of coords) {
      const res = addVertex(g, { position: pos, buildingStyleId: 'cottage_terracotta', orientation: 0 });
      if (!res.ok) throw new Error(res.message);
      g = res.graph;
      ids.push(res.value.id);
    }
    for (const [u, v] of [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [8, 9],
      [10, 11],
    ] as const) {
      const res = addEdge(g, { sourceId: ids[u]!, targetId: ids[v]!, weight: 3 });
      if (!res.ok) throw new Error(res.message);
      g = res.graph;
    }

    const res = computeExperimentalOctilinearNetwork(g, { envelope: 'W3', board: 'B3' });
    const built = createExperimentalOctilinearSceneGroup(g, res, 'L2');
    built.group.updateMatrixWorld(true);

    const level1Decks: THREE.Box3[] = [];
    const level2Decks: THREE.Box3[] = [];
    built.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData?.selectableKind === 'overpass_deck') {
        const box = new THREE.Box3().setFromObject(obj);
        if (obj.userData?.elevationLevel === 2) {
          expect(obj.position.y).toBeGreaterThanOrEqual(getOverpassDeckCenterY(2) - OVERPASS_DECK_THICK);
          level2Decks.push(box);
        } else {
          level1Decks.push(box);
        }
      }
    });

    expect(level1Decks.length).toBeGreaterThan(0);
    expect(level2Decks.length).toBeGreaterThan(0);
    for (const b1 of level1Decks) {
      for (const b2 of level2Decks) {
        expect(b1.intersectsBox(b2)).toBe(false);
      }
    }
    disposeRoadGroup(built.group);
  });

  it('keeps under-bridge shadows soft, below ground markings, and non-overlapping across single and multi-overpass scenes', () => {
    // 1. Single overpass (cross4): shadow present, soft, and strictly below EXP_Y_MARKING
    const g4 = getPrototypeFixture('cross4').build({ board: 'B3' });
    const res4 = computeExperimentalOctilinearNetwork(g4, { envelope: 'W3', board: 'B3' });
    const built4 = createExperimentalOctilinearSceneGroup(g4, res4, 'L2');

    const shadows4: THREE.Mesh[] = [];
    built4.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name.startsWith('exp_overpass_shadow_')) {
        shadows4.push(obj);
      }
    });
    expect(shadows4.length).toBeGreaterThan(0);
    expect(EXP_Y_ASPHALT).toBeLessThan(EXP_Y_OVERPASS_SHADOW);
    expect(EXP_Y_OVERPASS_SHADOW).toBeLessThan(EXP_Y_MARKING);
    expect(EXP_Y_MARKING).toBeLessThan(EXP_Y_CURB);
    for (const s of shadows4) {
      expect(s.position.y).toBeCloseTo(EXP_Y_OVERPASS_SHADOW, 5);
      const mat = s.material as THREE.MeshBasicMaterial;
      expect(mat.opacity).toBeGreaterThan(0.05);
      expect(mat.opacity).toBeLessThanOrEqual(0.16);
    }
    disposeRoadGroup(built4.group);

    // 2. Multi-overpass: verify shadow bands never stack overlapping footprints
    const gcf = getPrototypeFixture('congested_fallback').build({ board: 'B3' });
    const resCf = computeExperimentalOctilinearNetwork(gcf, { envelope: 'W3', board: 'B3' });
    const builtCf = createExperimentalOctilinearSceneGroup(gcf, resCf, 'L2');
    builtCf.group.updateMatrixWorld(true);
    const shadowsCf: THREE.Mesh[] = [];
    builtCf.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name.startsWith('exp_overpass_shadow_')) {
        shadowsCf.push(obj);
      }
    });
    expect(shadowsCf.length).toBeGreaterThan(0);
    for (let i = 0; i < shadowsCf.length; i++) {
      const bi = new THREE.Box3().setFromObject(shadowsCf[i]!);
      for (let j = i + 1; j < shadowsCf.length; j++) {
        const bj = new THREE.Box3().setFromObject(shadowsCf[j]!);
        // Shrink slightly to allow exact boundary touching after clipping
        bi.expandByScalar(-0.04);
        bj.expandByScalar(-0.04);
        if (!bi.isEmpty() && !bj.isEmpty()) {
          expect(bi.intersectsBox(bj)).toBe(false);
        }
      }
    }
    disposeRoadGroup(builtCf.group);
  });

  it('places L2 plaques with zero overlaps and zero unplaced edges across W3/B3 and W2/B3 key fixtures', () => {
    for (const env of ['W3', 'W2'] as const) {
      for (const id of [
        'narrow_corridor_stress',
        'town12',
        'k6',
        'star_k1_12',
        'congested_fallback',
        'k33',
        'k5',
        'star_k1_9',
      ] as const) {
        const graph = getPrototypeFixture(id).build({ board: 'B3' });
        const res = computeExperimentalOctilinearNetwork(graph, { envelope: env, board: 'B3' });
        const plan = computeExperimentalLabelPlacements(graph, res, 'L2');
        expect(plan.unplacedEdgeIds, `${env}/B3 ${id} unplaced`).toEqual([]);
        expect(plan.signposts.length, `${env}/B3 ${id} count`).toBe(graph.edges.length);

        const boxes = plan.signposts.map((s) => {
          const ext = plaqueHalfExtents(s.plaqueWidth);
          return { x: s.x, z: s.z, hx: ext.hx, hz: ext.hz };
        });
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            expect(plaquesOverlap(boxes[i]!, boxes[j]!), `${env}/B3 ${id} plaque overlap`).toBe(false);
          }
        }
      }
    }
  });
});
