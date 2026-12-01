import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA_BOUNDS,
  DEFAULT_CAMERA_STATE,
  FIXED_CAMERA_RIG,
  FixedDioramaCameraController,
} from '../../src/renderer/camera.ts';

describe('T1.2 FixedDioramaCameraController (ADR-002)', () => {
  it('switches cleanly between narrow-FOV Perspective and Orthographic projections while preserving state', () => {
    const controller = new FixedDioramaCameraController(16 / 9, 'perspective');
    expect(controller.activeCamera).toBeInstanceOf(THREE.PerspectiveCamera);
    expect((controller.activeCamera as THREE.PerspectiveCamera).fov).toBe(
      FIXED_CAMERA_RIG.perspectiveFovDeg,
    );

    const expectedZoom = DEFAULT_CAMERA_STATE.zoom * 1.4;
    controller.setPan(3.5, -2.2, true);
    controller.zoomByFactor(1.4, true);

    controller.setProjectionMode('orthographic');
    expect(controller.activeCamera).toBeInstanceOf(THREE.OrthographicCamera);
    expect(controller.getCurrentState().panX).toBe(3.5);
    expect(controller.getCurrentState().panY).toBe(-2.2);
    expect(controller.getCurrentState().zoom).toBeCloseTo(expectedZoom, 5);
    expect(controller.activeCamera.zoom).toBeCloseTo(expectedZoom, 5);

    controller.setProjectionMode('perspective');
    expect(controller.activeCamera).toBeInstanceOf(THREE.PerspectiveCamera);
    expect(controller.getCurrentState().zoom).toBeCloseTo(expectedZoom, 5);
  });

  it('clamps pan and zoom strictly within configured diorama bounds', () => {
    const controller = new FixedDioramaCameraController(16 / 9, 'perspective');

    controller.setPan(999, -999, true);
    expect(controller.getCurrentState().panX).toBe(DEFAULT_CAMERA_BOUNDS.maxPanX);
    expect(controller.getCurrentState().panY).toBe(DEFAULT_CAMERA_BOUNDS.minPanY);

    controller.setPan(-999, 999, true);
    expect(controller.getCurrentState().panX).toBe(DEFAULT_CAMERA_BOUNDS.minPanX);
    expect(controller.getCurrentState().panY).toBe(DEFAULT_CAMERA_BOUNDS.maxPanY);

    controller.zoomByFactor(100, true);
    expect(controller.getCurrentState().zoom).toBe(DEFAULT_CAMERA_BOUNDS.maxZoom);

    controller.zoomByFactor(0.001, true);
    expect(controller.getCurrentState().zoom).toBe(DEFAULT_CAMERA_BOUNDS.minZoom);
  });

  it('smoothly damps pan, zoom, and reset until settled (demand-driven)', () => {
    const controller = new FixedDioramaCameraController(16 / 9, 'perspective');
    expect(controller.isAnimating()).toBe(false);

    controller.panByPixels(-120, 80, 720, false);
    controller.zoomByFactor(1.5, false);
    expect(controller.isAnimating()).toBe(true);

    let steps = 0;
    while (controller.isAnimating() && steps < 120) {
      controller.step(0.25);
      steps += 1;
    }
    expect(controller.isAnimating()).toBe(false);
    expect(controller.getCurrentState()).toEqual(controller.getTargetState());

    controller.reset(false);
    expect(controller.isAnimating()).toBe(true);
    while (controller.isAnimating() && steps < 240) {
      controller.step(0.25);
      steps += 1;
    }
    expect(controller.getCurrentState()).toEqual(DEFAULT_CAMERA_STATE);
  });

  it('keeps camera viewing angle (quaternion) permanently locked with zero free rotation', () => {
    const controller = new FixedDioramaCameraController(16 / 9, 'perspective');
    const initialQuat = controller.activeCamera.quaternion.clone();

    controller.panByPixels(240, -180, 800, true);
    controller.zoomByFactor(1.8, true);
    expect(controller.activeCamera.quaternion.angleTo(initialQuat)).toBeCloseTo(0, 6);

    controller.setProjectionMode('orthographic');
    expect(controller.activeCamera.quaternion.angleTo(initialQuat)).toBeCloseTo(0, 6);

    controller.panByPixels(-400, 300, 800, true);
    controller.zoomByFactor(0.5, true);
    expect(controller.activeCamera.quaternion.angleTo(initialQuat)).toBeCloseTo(0, 6);

    controller.reset(true);
    expect(controller.activeCamera.quaternion.angleTo(initialQuat)).toBeCloseTo(0, 6);
  });
});
