import * as THREE from 'three';

export type CameraProjectionMode = 'perspective' | 'orthographic';

/**
 * Serializable fixed-angle camera state (matches `schemas/project.schema.json`).
 * Intentionally excludes pitch/yaw overrides because free rotation is permanently disabled.
 */
export interface CameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export interface CameraBounds {
  readonly minPanX: number;
  readonly maxPanX: number;
  readonly minPanY: number;
  readonly maxPanY: number;
  readonly minZoom: number;
  readonly maxZoom: number;
}

export const DEFAULT_CAMERA_STATE: CameraState = {
  panX: 0,
  panY: 0,
  zoom: 1,
} as const;

export const DEFAULT_CAMERA_BOUNDS: CameraBounds = {
  minPanX: -12,
  maxPanX: 12,
  minPanY: -9,
  maxPanY: 9,
  minZoom: 0.65,
  maxZoom: 2.4,
} as const;

/**
 * Fixed elevated three-quarter camera rig parameters (ADR-002).
 * Elevation: atan2(21, 23) ≈ 42.4° | Azimuth: 0° (straight-on facades + clear rooftops).
 */
export const FIXED_CAMERA_RIG = {
  offsetY: 21,
  offsetZ: 23,
  perspectiveFovDeg: 30,
  near: 0.5,
  far: 200,
  dampingFactor: 0.18,
  settleEpsilon: 0.001,
} as const;

const BASE_DISTANCE = Math.hypot(FIXED_CAMERA_RIG.offsetY, FIXED_CAMERA_RIG.offsetZ);
const BASE_ORTHO_HALF_HEIGHT =
  BASE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(FIXED_CAMERA_RIG.perspectiveFovDeg / 2));

export function clampCameraState(
  state: CameraState,
  bounds: CameraBounds = DEFAULT_CAMERA_BOUNDS,
): CameraState {
  return {
    panX: THREE.MathUtils.clamp(state.panX, bounds.minPanX, bounds.maxPanX),
    panY: THREE.MathUtils.clamp(state.panY, bounds.minPanY, bounds.maxPanY),
    zoom: THREE.MathUtils.clamp(state.zoom, bounds.minZoom, bounds.maxZoom),
  };
}

/**
 * Fixed-angle diorama camera controller supporting:
 * - Swappable Perspective (narrow-FOV high-angle) vs. Orthographic (dimetric) projection
 * - Clamped 2D ground-plane panning
 * - Smooth damped zooming within readability limits
 * - Reset to default framing
 * - Strictly locked pitch & yaw (zero free rotation)
 */
export class FixedDioramaCameraController {
  private readonly perspectiveCamera: THREE.PerspectiveCamera;
  private readonly orthographicCamera: THREE.OrthographicCamera;
  private readonly bounds: CameraBounds;

  private projectionMode: CameraProjectionMode;
  private aspect: number;
  private currentState: CameraState;
  private targetState: CameraState;

  constructor(
    aspect: number,
    initialMode: CameraProjectionMode = 'perspective',
    bounds: CameraBounds = DEFAULT_CAMERA_BOUNDS,
  ) {
    this.aspect = Math.max(aspect, 0.1);
    this.projectionMode = initialMode;
    this.bounds = bounds;
    this.currentState = { ...DEFAULT_CAMERA_STATE };
    this.targetState = { ...DEFAULT_CAMERA_STATE };

    this.perspectiveCamera = new THREE.PerspectiveCamera(
      FIXED_CAMERA_RIG.perspectiveFovDeg,
      this.aspect,
      FIXED_CAMERA_RIG.near,
      FIXED_CAMERA_RIG.far,
    );

    const halfH = BASE_ORTHO_HALF_HEIGHT;
    const halfW = halfH * this.aspect;
    this.orthographicCamera = new THREE.OrthographicCamera(
      -halfW,
      halfW,
      halfH,
      -halfH,
      FIXED_CAMERA_RIG.near,
      FIXED_CAMERA_RIG.far,
    );

    this.applyStateToCameras(this.currentState);
  }

  public get activeCamera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.projectionMode === 'orthographic'
      ? this.orthographicCamera
      : this.perspectiveCamera;
  }

  public getProjectionMode(): CameraProjectionMode {
    return this.projectionMode;
  }

  public setProjectionMode(mode: CameraProjectionMode): void {
    this.projectionMode = mode;
    this.applyStateToCameras(this.currentState);
  }

  public getCurrentState(): CameraState {
    return { ...this.currentState };
  }

  public getTargetState(): CameraState {
    return { ...this.targetState };
  }

  public setAspect(aspect: number): void {
    this.aspect = Math.max(aspect, 0.1);
    this.perspectiveCamera.aspect = this.aspect;
    const halfH = BASE_ORTHO_HALF_HEIGHT;
    const halfW = halfH * this.aspect;
    this.orthographicCamera.left = -halfW;
    this.orthographicCamera.right = halfW;
    this.orthographicCamera.top = halfH;
    this.orthographicCamera.bottom = -halfH;
    this.perspectiveCamera.updateProjectionMatrix();
    this.orthographicCamera.updateProjectionMatrix();
  }

  /**
   * Pan by screen-space pixel deltas (`dx`, `dy`), scaled to ground-plane world units
   * so pointer dragging tracks the diorama 1:1 regardless of zoom level.
   */
  public panByPixels(dx: number, dy: number, viewportHeight: number, immediate = false): void {
    const safeHeight = Math.max(viewportHeight, 1);
    const visibleWorldHeight = (BASE_ORTHO_HALF_HEIGHT * 2) / this.targetState.zoom;
    const worldPerPixel = visibleWorldHeight / safeHeight;
    // Compensate vertical ground drag for camera elevation sine so cursor stays locked to ground
    const elevationSin = FIXED_CAMERA_RIG.offsetY / BASE_DISTANCE;

    const next = clampCameraState(
      {
        panX: this.targetState.panX - dx * worldPerPixel,
        panY: this.targetState.panY - (dy * worldPerPixel) / elevationSin,
        zoom: this.targetState.zoom,
      },
      this.bounds,
    );
    this.targetState = next;
    if (immediate) {
      this.currentState = next;
      this.applyStateToCameras(this.currentState);
    }
  }

  /** Pan directly in world ground units (clamped to bounds). */
  public setPan(panX: number, panY: number, immediate = false): void {
    const next = clampCameraState(
      { panX, panY, zoom: this.targetState.zoom },
      this.bounds,
    );
    this.targetState = next;
    if (immediate) {
      this.currentState = next;
      this.applyStateToCameras(this.currentState);
    }
  }

  /** Multiply target zoom by `factor` (e.g. `1.12` zoom in, `0.89` zoom out), clamped to bounds. */
  public zoomByFactor(factor: number, immediate = false): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const next = clampCameraState(
      {
        panX: this.targetState.panX,
        panY: this.targetState.panY,
        zoom: this.targetState.zoom * factor,
      },
      this.bounds,
    );
    this.targetState = next;
    if (immediate) {
      this.currentState = next;
      this.applyStateToCameras(this.currentState);
    }
  }

  /** Reset pan and zoom to default diorama framing while keeping the active projection mode. */
  public reset(immediate = false): void {
    this.targetState = { ...DEFAULT_CAMERA_STATE };
    if (immediate) {
      this.currentState = { ...DEFAULT_CAMERA_STATE };
      this.applyStateToCameras(this.currentState);
    }
  }

  /** True while damped pan/zoom interpolation still needs animation frames. */
  public isAnimating(): boolean {
    const eps = FIXED_CAMERA_RIG.settleEpsilon;
    return (
      Math.abs(this.targetState.panX - this.currentState.panX) > eps ||
      Math.abs(this.targetState.panY - this.currentState.panY) > eps ||
      Math.abs(this.targetState.zoom - this.currentState.zoom) > eps
    );
  }

  /**
   * Advance smooth damped interpolation by one step.
   * Returns `true` if the camera moved and a render is needed.
   */
  public step(alpha: number = FIXED_CAMERA_RIG.dampingFactor): boolean {
    if (!this.isAnimating()) {
      return false;
    }

    const t = THREE.MathUtils.clamp(alpha, 0.01, 1);
    const next: CameraState = {
      panX: THREE.MathUtils.lerp(this.currentState.panX, this.targetState.panX, t),
      panY: THREE.MathUtils.lerp(this.currentState.panY, this.targetState.panY, t),
      zoom: THREE.MathUtils.lerp(this.currentState.zoom, this.targetState.zoom, t),
    };

    const eps = FIXED_CAMERA_RIG.settleEpsilon;
    const settled =
      Math.abs(this.targetState.panX - next.panX) <= eps &&
      Math.abs(this.targetState.panY - next.panY) <= eps &&
      Math.abs(this.targetState.zoom - next.zoom) <= eps;

    this.currentState = settled ? { ...this.targetState } : next;
    this.applyStateToCameras(this.currentState);
    return true;
  }

  private applyStateToCameras(state: CameraState): void {
    const posX = state.panX;
    const posY = FIXED_CAMERA_RIG.offsetY;
    const posZ = state.panY + FIXED_CAMERA_RIG.offsetZ;

    for (const cam of [this.perspectiveCamera, this.orthographicCamera]) {
      cam.position.set(posX, posY, posZ);
      cam.lookAt(state.panX, 0, state.panY);
      cam.zoom = state.zoom;
      cam.updateProjectionMatrix();
    }
  }
}
