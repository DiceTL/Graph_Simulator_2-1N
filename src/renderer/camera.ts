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

/** Temporary calibration readout for choosing final ADR-002 camera parameters. */
export interface CameraCalibrationSnapshot extends CameraState {
  readonly projection: CameraProjectionMode;
  readonly azimuthDeg: number;
  readonly elevationDeg: number;
  readonly fovDeg: number;
  readonly distance: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly offsetZ: number;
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
  panX: 1.36,
  panY: 0.28,
  zoom: 0.65,
} as const;

export const DEFAULT_CAMERA_BOUNDS: CameraBounds = {
  minPanX: -12,
  maxPanX: 12,
  minPanY: -9,
  maxPanY: 9,
  minZoom: 0.45,
  maxZoom: 2.4,
} as const;

/**
 * Default elevated three-quarter camera rig parameters (ADR-002 provisional baseline).
 * Azimuth: 14.4° | Elevation: 48.8° | FOV: 30° | Offset: (5.11, 23.43, 19.87) | Zoom: 0.65.
 */
export const FIXED_CAMERA_RIG = {
  azimuthDeg: 14.4,
  elevationDeg: 48.8,
  offsetX: 5.11,
  offsetY: 23.43,
  offsetZ: 19.87,
  perspectiveFovDeg: 30,
  near: 0.5,
  far: 200,
  dampingFactor: 0.18,
  settleEpsilon: 0.001,
} as const;

const BASE_DISTANCE = Math.hypot(
  FIXED_CAMERA_RIG.offsetX,
  FIXED_CAMERA_RIG.offsetY,
  FIXED_CAMERA_RIG.offsetZ,
);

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
  // Temporary ADR-002 calibration angles (kept active until final ADR-002 lock-in; deadline before T4.2)
  private azimuthRad = THREE.MathUtils.degToRad(FIXED_CAMERA_RIG.azimuthDeg);
  private elevationRad = THREE.MathUtils.degToRad(FIXED_CAMERA_RIG.elevationDeg);
  private fovDeg: number = FIXED_CAMERA_RIG.perspectiveFovDeg;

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

    const halfH = this.getOrthoHalfHeight();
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

  /** Compute orthographic frustum half-height synchronized with current `this.fovDeg`. */
  private getOrthoHalfHeight(): number {
    return BASE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(this.fovDeg / 2));
  }

  public setAspect(aspect: number): void {
    this.aspect = Math.max(aspect, 0.1);
    this.perspectiveCamera.aspect = this.aspect;
    const halfH = this.getOrthoHalfHeight();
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
    const visibleWorldHeight = (this.getOrthoHalfHeight() * 2) / this.targetState.zoom;
    const worldPerPixel = visibleWorldHeight / safeHeight;
    const elevationSin = Math.max(Math.sin(this.elevationRad), 0.2);

    const screenX = -dx * worldPerPixel;
    const screenZ = (-dy * worldPerPixel) / elevationSin;
    const cosA = Math.cos(this.azimuthRad);
    const sinA = Math.sin(this.azimuthRad);

    const next = clampCameraState(
      {
        panX: this.targetState.panX + screenX * cosA + screenZ * sinA,
        panY: this.targetState.panY - screenX * sinA + screenZ * cosA,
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

  /** Temporary calibration orbit: adjust azimuth (yaw) and elevation (pitch) via pointer drag. */
  public orbitByPixels(dx: number, dy: number): void {
    const sensitivity = 0.0065;
    this.azimuthRad -= dx * sensitivity;
    const minElev = THREE.MathUtils.degToRad(10);
    const maxElev = THREE.MathUtils.degToRad(85);
    this.elevationRad = THREE.MathUtils.clamp(this.elevationRad + dy * sensitivity, minElev, maxElev);
    this.applyStateToCameras(this.currentState);
  }

  /** Temporary calibration FOV adjustment (15°–65°). */
  public setFovDeg(fovDeg: number): void {
    this.fovDeg = THREE.MathUtils.clamp(fovDeg, 15, 65);
    this.perspectiveCamera.fov = this.fovDeg;
    const halfH = this.getOrthoHalfHeight();
    const halfW = halfH * this.aspect;
    this.orthographicCamera.left = -halfW;
    this.orthographicCamera.right = halfW;
    this.orthographicCamera.top = halfH;
    this.orthographicCamera.bottom = -halfH;
    this.perspectiveCamera.updateProjectionMatrix();
    this.orthographicCamera.updateProjectionMatrix();
  }

  /** Temporary calibration view setter for ADR-002/T1.3a evaluation (angled vs top-down & zoom). */
  public setCalibrationView(opts: {
    readonly azimuthDeg?: number;
    readonly elevationDeg?: number;
    readonly panX?: number;
    readonly panY?: number;
    readonly zoom?: number;
    readonly projection?: CameraProjectionMode;
    readonly immediate?: boolean;
  }): void {
    if (opts.projection !== undefined) {
      this.projectionMode = opts.projection;
    }
    if (opts.azimuthDeg !== undefined) {
      this.azimuthRad = THREE.MathUtils.degToRad(opts.azimuthDeg);
    }
    if (opts.elevationDeg !== undefined) {
      const minElev = THREE.MathUtils.degToRad(10);
      const maxElev = THREE.MathUtils.degToRad(85);
      this.elevationRad = THREE.MathUtils.clamp(
        THREE.MathUtils.degToRad(opts.elevationDeg),
        minElev,
        maxElev,
      );
    }
    const next = clampCameraState(
      {
        panX: opts.panX ?? this.targetState.panX,
        panY: opts.panY ?? this.targetState.panY,
        zoom: opts.zoom ?? this.targetState.zoom,
      },
      this.bounds,
    );
    this.targetState = next;
    if (opts.immediate ?? true) {
      this.currentState = next;
    }
    this.applyStateToCameras(this.currentState);
  }

  /** Return full mathematical camera coordinates and angles for ADR-002 calibration. */
  public getCalibrationSnapshot(): CameraCalibrationSnapshot {
    const horiz = BASE_DISTANCE * Math.cos(this.elevationRad);
    const offsetX = horiz * Math.sin(this.azimuthRad);
    const offsetY = BASE_DISTANCE * Math.sin(this.elevationRad);
    const offsetZ = horiz * Math.cos(this.azimuthRad);
    let azimuthDeg = THREE.MathUtils.radToDeg(this.azimuthRad) % 360;
    if (azimuthDeg > 180) azimuthDeg -= 360;
    if (azimuthDeg <= -180) azimuthDeg += 360;

    return {
      ...this.currentState,
      projection: this.projectionMode,
      azimuthDeg,
      elevationDeg: THREE.MathUtils.radToDeg(this.elevationRad),
      fovDeg: this.fovDeg,
      distance: BASE_DISTANCE,
      offsetX,
      offsetY,
      offsetZ,
    };
  }

  /** Reset pan, zoom, and temporary calibration angles to default diorama framing. */
  public reset(immediate = false): void {
    this.azimuthRad = THREE.MathUtils.degToRad(FIXED_CAMERA_RIG.azimuthDeg);
    this.elevationRad = THREE.MathUtils.degToRad(FIXED_CAMERA_RIG.elevationDeg);
    this.setFovDeg(FIXED_CAMERA_RIG.perspectiveFovDeg);
    this.targetState = { ...DEFAULT_CAMERA_STATE };
    if (immediate) {
      this.currentState = { ...DEFAULT_CAMERA_STATE };
    }
    this.applyStateToCameras(this.currentState);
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
    const horiz = BASE_DISTANCE * Math.cos(this.elevationRad);
    const offsetX = horiz * Math.sin(this.azimuthRad);
    const offsetY = BASE_DISTANCE * Math.sin(this.elevationRad);
    const offsetZ = horiz * Math.cos(this.azimuthRad);

    const posX = state.panX + offsetX;
    const posY = offsetY;
    const posZ = state.panY + offsetZ;

    for (const cam of [this.perspectiveCamera, this.orthographicCamera]) {
      cam.position.set(posX, posY, posZ);
      cam.lookAt(state.panX, 0, state.panY);
      cam.zoom = state.zoom;
      cam.updateProjectionMatrix();
    }
  }
}
