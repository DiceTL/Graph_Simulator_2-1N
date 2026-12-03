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

  it('keeps orthographic frustum synchronized with active FOV across setAspect() resizes', () => {
    const controller = new FixedDioramaCameraController(16 / 9, 'orthographic');
    const baseDist = Math.hypot(
      FIXED_CAMERA_RIG.offsetX,
      FIXED_CAMERA_RIG.offsetY,
      FIXED_CAMERA_RIG.offsetZ,
    );

    const fovs = [18, 30, 45, 60];
    const aspects = [4 / 3, 1440 / 900, 16 / 9, 21 / 9];

    for (const fov of fovs) {
      controller.setFovDeg(fov);
      const expectedHalfH = baseDist * Math.tan(THREE.MathUtils.degToRad(fov / 2));
      for (const aspect of aspects) {
        controller.setAspect(aspect);
        const ortho = controller.activeCamera as THREE.OrthographicCamera;
        expect(ortho.top).toBeCloseTo(expectedHalfH, 5);
        expect(ortho.bottom).toBeCloseTo(-expectedHalfH, 5);
        expect(ortho.right).toBeCloseTo(expectedHalfH * aspect, 5);
        expect(ortho.left).toBeCloseTo(-expectedHalfH * aspect, 5);
      }
    }

    controller.reset(true);
    const defaultHalfH =
      baseDist * Math.tan(THREE.MathUtils.degToRad(FIXED_CAMERA_RIG.perspectiveFovDeg / 2));
    const orthoAfterReset = controller.activeCamera as THREE.OrthographicCamera;
    expect(orthoAfterReset.top).toBeCloseTo(defaultHalfH, 5);
  });

  it('scales panByPixels() ground-plane speed with active FOV rather than static 30-degree default', () => {
    const narrow = new FixedDioramaCameraController(16 / 9, 'orthographic');
    const wide = new FixedDioramaCameraController(16 / 9, 'orthographic');
    narrow.setPan(0, 0, true);
    wide.setPan(0, 0, true);
    narrow.setFovDeg(20);
    wide.setFovDeg(50);

    narrow.panByPixels(-100, 0, 900, true);
    wide.panByPixels(-100, 0, 900, true);

    const expectedRatio =
      Math.tan(THREE.MathUtils.degToRad(50 / 2)) / Math.tan(THREE.MathUtils.degToRad(20 / 2));
    const narrowDist = Math.hypot(narrow.getCurrentState().panX, narrow.getCurrentState().panY);
    const wideDist = Math.hypot(wide.getCurrentState().panX, wide.getCurrentState().panY);
    expect(wideDist / narrowDist).toBeCloseTo(expectedRatio, 4);
  });
});
