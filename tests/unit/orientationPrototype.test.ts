import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Vertex } from '../../src/core/graph/index.ts';
import { createBuildingGroup, createDefaultAssetRegistry } from '../../src/renderer/buildings.ts';
import {
  DEFAULT_CAMERA_STATE,
  FIXED_CAMERA_RIG,
  FixedDioramaCameraController,
} from '../../src/renderer/camera.ts';
import {
  buildPrototypeRoadLayout,
  createOrientationPrototypeGroup,
  PROTOTYPE_SPECIMENS,
} from '../../src/renderer/orientationPrototype.ts';
import {
  CURB_CENTER_OFFSET,
  disposeRoadGroup,
  Y_ASPHALT_HEIGHT,
  Y_CURB_HEIGHT,
  Y_MARKING,
} from '../../src/renderer/roads.ts';

describe('T1.3a Orientation Prototype Renderer & Geometry Integration', () => {
  it('rotates building architecture by discrete orientation while keeping floating vertex label upright', () => {
    const registry = createDefaultAssetRegistry();
    const vertex: Vertex = {
      id: 'v_test',
      label: 'T45',
      createdAtSeq: 1,
      position: { x: 2, y: -3 },
      buildingStyleId: 'timber_house',
      orientation: 0,
    };

    for (const deg of [0, 45, 135, 315] as const) {
      const root = createBuildingGroup(vertex, registry, deg);
      const model = root.getObjectByName('model_timber_house');
      const label = root.getObjectByName('vertex_label_badge');
      expect(model).toBeDefined();
      expect(label).toBeDefined();
      expect(model!.rotation.y).toBeCloseTo(THREE.MathUtils.degToRad(deg), 6);
      expect(label!.rotation.y).toBe(0);
      disposeRoadGroup(root);
    }
  });

  it('keeps all prototype orthogonal street cells strictly outside every specimen area-intersecting footprint', () => {
    const layout = buildPrototypeRoadLayout();
    const occupiedKeys = new Set<string>();
    for (const analysis of layout.analyses) {
      for (const cell of analysis.areaIntersectingCells) {
        occupiedKeys.add(`${cell.gx},${cell.gz}`);
      }
    }

    for (const poly of layout.orthogonalPolylines) {
      for (const cell of poly) {
        expect(occupiedKeys.has(`${cell.gx},${cell.gz}`)).toBe(false);
      }
    }
  });

  it('mounts timber_house and bakery_shop at 0°, 45°, 135°, 315° with anti-Z-fighting layers and clean GPU disposal', () => {
    const registry = createDefaultAssetRegistry();
    const group = createOrientationPrototypeGroup(registry);

    expect(PROTOTYPE_SPECIMENS).toHaveLength(8);
    for (const spec of PROTOTYPE_SPECIMENS) {
      const building = group.getObjectByName(`vertex_${spec.id}`);
      expect(building).toBeDefined();
    }

    expect(Y_ASPHALT_HEIGHT).toBeLessThan(Y_MARKING);
    expect(Y_MARKING).toBeLessThan(Y_CURB_HEIGHT);

    const uniqueGeoms = new Set<THREE.BufferGeometry>();
    const uniqueMats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        uniqueGeoms.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m.userData?.shared) uniqueMats.add(m);
        }
      } else if (obj instanceof THREE.Sprite) {
        uniqueGeoms.add(obj.geometry);
        uniqueMats.add(obj.material);
      }
    });

    const geomSpies = [...uniqueGeoms].map((g) => vi.spyOn(g, 'dispose'));
    const matSpies = [...uniqueMats].map((m) => vi.spyOn(m, 'dispose'));
    expect(geomSpies.length).toBeGreaterThan(20);

    disposeRoadGroup(group);
    for (const spy of geomSpies) expect(spy).toHaveBeenCalled();
    for (const spy of matSpies) expect(spy).toHaveBeenCalled();
  });

  it('builds finite, upright diagonal driveway & mitered curb geometry and omits entering corner curb posts', () => {
    const registry = createDefaultAssetRegistry();
    const layout = buildPrototypeRoadLayout();
    const group = createOrientationPrototypeGroup(registry);
    group.updateMatrixWorld(true);

    let asphaltCount = 0;
    let curbCount = 0;
    let thresholdCount = 0;

    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const pos = obj.geometry.getAttribute('position');
      expect(pos.count).toBeGreaterThan(0);
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i))).toBe(true);
        expect(Number.isFinite(pos.getY(i))).toBe(true);
        expect(Number.isFinite(pos.getZ(i))).toBe(true);
      }

      if (obj.name === 'diagonal_driveway_asphalt') {
        asphaltCount++;
        const box = new THREE.Box3().setFromObject(obj);
        expect(box.min.y).toBeCloseTo(0, 4);
        expect(box.max.y).toBeCloseTo(Y_ASPHALT_HEIGHT, 4);
      } else if (obj.name === 'diagonal_driveway_curb') {
        curbCount++;
        const box = new THREE.Box3().setFromObject(obj);
        expect(box.min.y).toBeCloseTo(0, 4);
        expect(box.max.y).toBeCloseTo(Y_CURB_HEIGHT, 4);
      } else if (obj.name === 'diagonal_threshold_apron') {
        thresholdCount++;
        const box = new THREE.Box3().setFromObject(obj);
        expect(box.min.y).toBeCloseTo(0, 4);
        expect(box.max.y).toBeCloseTo(Y_CURB_HEIGHT, 4);
      }
    });

    expect(asphaltCount).toBe(layout.diagonalDriveways.length);
    expect(curbCount).toBe(layout.diagonalDriveways.length * 2);
    expect(thresholdCount).toBe(layout.diagonalDriveways.length);

    // Every diagonal receiving tile must omit the entering corner curb post
    for (const diag of layout.diagonalDriveways) {
      const tile = group.getObjectByName(`proto_tile_${diag.receivingCell.gx},${diag.receivingCell.gz}`);
      expect(tile).toBeDefined();
      const forbiddenX = diag.receivingCell.gx + diag.receivingCorner.sx * CURB_CENTER_OFFSET;
      const forbiddenZ = diag.receivingCell.gz + diag.receivingCorner.sz * CURB_CENTER_OFFSET;

      let hasForbiddenPost = false;
      tile!.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BoxGeometry) {
          if (
            Math.abs(child.position.x - forbiddenX) < 0.02 &&
            Math.abs(child.position.z - forbiddenZ) < 0.02 &&
            Math.abs(child.position.y - Y_CURB_HEIGHT / 2) < 0.02
          ) {
            hasForbiddenPost = true;
          }
        }
      });
      expect(hasForbiddenPost).toBe(false);
    }

    disposeRoadGroup(group);
  });

  it('supports temporary T1.3a top-down/zoom evaluation views without mutating ADR-002 defaults', () => {
    const controller = new FixedDioramaCameraController(16 / 9, 'perspective');
    controller.setCalibrationView({ azimuthDeg: 0, elevationDeg: 85, zoom: 1.8 });
    const topDown = controller.getCalibrationSnapshot();
    expect(topDown.azimuthDeg).toBeCloseTo(0, 4);
    expect(topDown.elevationDeg).toBeCloseTo(85, 4);
    expect(topDown.zoom).toBeCloseTo(1.8, 4);

    controller.setCalibrationView({ zoom: 0.5 });
    expect(controller.getCalibrationSnapshot().zoom).toBeCloseTo(0.5, 4);

    controller.reset(true);
    const resetSnap = controller.getCalibrationSnapshot();
    expect(resetSnap.azimuthDeg).toBeCloseTo(FIXED_CAMERA_RIG.azimuthDeg, 4);
    expect(resetSnap.elevationDeg).toBeCloseTo(FIXED_CAMERA_RIG.elevationDeg, 4);
    expect(resetSnap.panX).toBeCloseTo(DEFAULT_CAMERA_STATE.panX, 4);
    expect(resetSnap.panY).toBeCloseTo(DEFAULT_CAMERA_STATE.panY, 4);
    expect(resetSnap.zoom).toBeCloseTo(DEFAULT_CAMERA_STATE.zoom, 4);
  });
});
