import * as THREE from 'three';
import type { GraphData, Point2D } from '../core/graph/index.ts';
import {
  computeOctilinearNetwork,
  type ClearanceReport,
  type PlacementPreviewState,
} from '../core/routing/index.ts';
import {
  buildPlacementPreviewGroup,
  disposePlacementPreviewGroup,
} from './placementPreview.ts';
import {
  AssetRegistry,
  createBuildingGroup,
  createBuildingHighlightRing,
  defaultAssetRegistry,
} from './buildings.ts';
import {
  FixedDioramaCameraController,
  type CameraBounds,
  type CameraCalibrationSnapshot,
  type CameraProjectionMode,
  type CameraState,
} from './camera.ts';
import {
  DEFAULT_TERRAIN_DIMENSIONS,
  RENDERER_PALETTE,
  type TerrainDimensions,
} from './config.ts';
import {
  createPerimeterFoliageGroup,
  createTerrainGrid,
  createTerrainGroup,
} from './perimeter.ts';
import {
  createOrientationPrototypeGroup,
  type OrientationPrototypeOptions,
} from './orientationPrototype.ts';
import {
  createOctilinearRoadNetworkGroup,
  updateOctilinearRoadHighlights,
  type OctilinearRoadNetworkIndex,
} from './octilinearRoads.ts';
import {
  disposeRoadGroup,
  resolveRoadPickFromHits,
} from './roads.ts';

function disposeObject3D(root: THREE.Object3D): void {
  disposeRoadGroup(root);
}

export interface WorldSelectionState {
  readonly selectedVertexId: string | null;
  readonly selectedEdgeId: string | null;
  readonly hoveredEdgeId: string | null;
  readonly hoveredTileEdgeIds?: readonly string[];
}

export type SceneEditorTool = 'select' | 'place' | 'road' | 'erase' | 'edit';

export interface ExperimentalSceneHandlers {
  readonly onHoverHits?: (hits: readonly THREE.Intersection[]) => void;
  readonly onClickHits?: (hits: readonly THREE.Intersection[]) => void;
}

export interface WorldSceneOptions {
  readonly assetRegistry?: AssetRegistry;
  readonly terrainDimensions?: TerrainDimensions;
  readonly cameraBounds?: CameraBounds;
  readonly showGrid?: boolean;
  readonly projectionMode?: CameraProjectionMode;
  readonly onCameraChange?: (snapshot: CameraCalibrationSnapshot) => void;
  readonly onSelectVertex?: (vertexId: string | null) => void;
  readonly onSelectEdge?: (edgeId: string | null, coLocatedEdgeIds: readonly string[]) => void;
  readonly onHoverEdge?: (edgeId: string | null, coLocatedEdgeIds: readonly string[]) => void;
  readonly onClearSelection?: () => void;
  readonly onPreviewGroundMove?: (point: Point2D) => void;
  readonly onPreviewConfirm?: () => void;
  readonly onStartBuildingDrag?: (vertexId: string) => void;
  readonly onRoadVertexClick?: (vertexId: string) => void;
  readonly onEraseVertex?: (vertexId: string) => void;
  readonly onEraseEdge?: (edgeId: string) => void;
  readonly onRoutingDiagnostics?: (report: ClearanceReport) => void;
}

/**
 * Three.js WorldSceneManager.
 * Read-only consumer of pure GraphData; renders on demand when graph, camera, grid, or viewport changes.
 */
export class WorldSceneManager {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraController: FixedDioramaCameraController;
  private readonly assetRegistry: AssetRegistry;
  private readonly terrainGroup: THREE.Group;
  private readonly perimeterGroup: THREE.Group;
  private readonly terrainGrid: THREE.LineSegments;
  private readonly worldGroup: THREE.Group;
  private readonly buildingHighlightsGroup: THREE.Group;
  private readonly previewContainerGroup: THREE.Group;
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly groundHitPoint = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private readonly onCameraChange?: (snapshot: CameraCalibrationSnapshot) => void;
  private readonly onSelectVertex?: (vertexId: string | null) => void;
  private readonly onSelectEdge?: (edgeId: string | null, coLocatedEdgeIds: readonly string[]) => void;
  private readonly onHoverEdge?: (edgeId: string | null, coLocatedEdgeIds: readonly string[]) => void;
  private readonly onClearSelection?: () => void;
  private readonly onPreviewGroundMove?: (point: Point2D) => void;
  private readonly onPreviewConfirm?: () => void;
  private readonly onStartBuildingDrag?: (vertexId: string) => void;
  private readonly onRoadVertexClick?: (vertexId: string) => void;
  private readonly onEraseVertex?: (vertexId: string) => void;
  private readonly onEraseEdge?: (edgeId: string) => void;
  private readonly onRoutingDiagnostics?: (report: ClearanceReport) => void;

  private activeTool: SceneEditorTool = 'select';
  private hasActivePreview = false;
  private activePointerId: number | null = null;
  private activeDragMode: 'pan' | 'orbit' | 'move_drag' = 'pan';
  private dragCandidateVertexId: string | null = null;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private animationFrameId: number | null = null;
  private lastSyncedGraph: GraphData | null = null;
  private roadHighlightsGroup: THREE.Group | null = null;
  private roadNetworkIndex: OctilinearRoadNetworkIndex | null = null;
  private readonly buildingHeightsByVertexId = new Map<string, number>();
  private selectionState: WorldSelectionState = {
    selectedVertexId: null,
    selectedEdgeId: null,
    hoveredEdgeId: null,
    hoveredTileEdgeIds: [],
  };
  private prototypeActive = false;
  private experimentalMode = false;
  private experimentalHandlers: ExperimentalSceneHandlers | null = null;
  private readonly experimentalOverlayGroup: THREE.Group;

  constructor(container: HTMLElement, options?: WorldSceneOptions) {
    this.container = container;
    this.assetRegistry = options?.assetRegistry ?? defaultAssetRegistry;
    this.onCameraChange = options?.onCameraChange;
    this.onSelectVertex = options?.onSelectVertex;
    this.onSelectEdge = options?.onSelectEdge;
    this.onHoverEdge = options?.onHoverEdge;
    this.onClearSelection = options?.onClearSelection;
    this.onPreviewGroundMove = options?.onPreviewGroundMove;
    this.onPreviewConfirm = options?.onPreviewConfirm;
    this.onStartBuildingDrag = options?.onStartBuildingDrag;
    this.onRoadVertexClick = options?.onRoadVertexClick;
    this.onEraseVertex = options?.onEraseVertex;
    this.onEraseEdge = options?.onEraseEdge;
    this.onRoutingDiagnostics = options?.onRoutingDiagnostics;
    const terrainDims = options?.terrainDimensions ?? DEFAULT_TERRAIN_DIMENSIONS;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(RENDERER_PALETTE.bgCanvas);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    // Fixed-angle diorama camera controller (pan + zoom + reset; free rotation strictly disabled)
    this.cameraController = new FixedDioramaCameraController(
      width / height,
      options?.projectionMode ?? 'perspective',
      options?.cameraBounds,
    );

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.setupLighting(terrainDims);

    // Terrain platform & once-initialized perimeter foliage group
    this.terrainGroup = createTerrainGroup(terrainDims);
    this.scene.add(this.terrainGroup);

    this.terrainGrid = createTerrainGrid(terrainDims, 1);
    this.terrainGrid.visible = options?.showGrid ?? false;
    this.scene.add(this.terrainGrid);

    this.perimeterGroup = createPerimeterFoliageGroup(terrainDims);
    this.scene.add(this.perimeterGroup);

    this.worldGroup = new THREE.Group();
    this.worldGroup.name = 'graph_world_dynamic';
    this.scene.add(this.worldGroup);

    this.buildingHighlightsGroup = new THREE.Group();
    this.buildingHighlightsGroup.name = 'building_highlights';
    this.scene.add(this.buildingHighlightsGroup);

    this.previewContainerGroup = new THREE.Group();
    this.previewContainerGroup.name = 'placement_preview_container';
    this.scene.add(this.previewContainerGroup);

    this.experimentalOverlayGroup = new THREE.Group();
    this.experimentalOverlayGroup.name = 'experimental_overlay_container';
    this.scene.add(this.experimentalOverlayGroup);

    this.bindCameraEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private setupLighting(terrainDims: TerrainDimensions): void {
    // Warm ambient lift so shaded facades and cast shadows stay soft and readable
    const ambient = new THREE.AmbientLight(0xfff7e8, 0.55);
    this.scene.add(ambient);

    // Bright warm sky / sunlit sage-ground hemisphere bounce
    const hemi = new THREE.HemisphereLight(0xfffbf0, 0xc4cf82, 1.05);
    this.scene.add(hemi);

    // Primary golden daylight key light from the upper-left casting soft shadows
    const sun = new THREE.DirectionalLight(0xfff4d8, 1.85);
    sun.position.set(-22, 34, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 110;
    const outerHalfW = terrainDims.buildableWidth / 2 + terrainDims.borderWidth + terrainDims.rimThickness;
    const outerHalfD = terrainDims.buildableDepth / 2 + terrainDims.borderWidth + terrainDims.rimThickness;
    const shadowHalfX = Math.max(28, Math.ceil(outerHalfW + 9));
    const shadowHalfY = Math.max(24, Math.ceil(outerHalfD + 10));
    sun.shadow.camera.left = -shadowHalfX;
    sun.shadow.camera.right = shadowHalfX;
    sun.shadow.camera.top = shadowHalfY;
    sun.shadow.camera.bottom = -shadowHalfY;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 2.5;
    this.scene.add(sun);

    // Gentle warm front-right fill light so right/front facades stay crisp without flattening depth
    const fill = new THREE.DirectionalLight(0xfff0d4, 0.58);
    fill.position.set(18, 16, 16);
    fill.castShadow = false;
    this.scene.add(fill);
  }

  private bindCameraEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  private unbindCameraEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointercancel', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.activePointerId !== null) return;
    this.dragCandidateVertexId = null;

    // Temporary ADR-002 calibration: right-drag or Shift+left-drag orbits; middle-drag pans
    if (event.button === 2 || (event.button === 0 && event.shiftKey)) {
      this.activeDragMode = 'orbit';
    } else if (event.button === 1) {
      this.activeDragMode = 'pan';
    } else if (event.button === 0) {
      this.activeDragMode = 'pan';
      // In select mode (without an active menu-driven preview), dragging a building initiates a Move drag
      if (!this.prototypeActive && !this.experimentalMode && this.activeTool === 'select' && !this.hasActivePreview) {
        const hits = this.raycastWorld(event.clientX, event.clientY);
        const buildingHit = hits.find(
          (h) => h.object.userData?.selectableKind === 'building' && h.object.userData?.vertexId,
        );
        if (buildingHit) {
          this.dragCandidateVertexId = String(buildingHit.object.userData.vertexId);
        }
      }
    } else {
      return;
    }

    this.activePointerId = event.pointerId;
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
    this.pointerMoved = false;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.style.cursor =
      this.activeDragMode === 'orbit'
        ? 'move'
        : this.dragCandidateVertexId
          ? 'grabbing'
          : 'grabbing';
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.activePointerId === null) {
      if (this.experimentalMode) {
        if (this.experimentalHandlers?.onHoverHits) {
          this.experimentalHandlers.onHoverHits(this.raycastWorld(event.clientX, event.clientY));
        }
        return;
      }
      if (!this.prototypeActive) {
        if (this.hasActivePreview) {
          const groundPt = this.raycastGroundPlane(event.clientX, event.clientY);
          if (groundPt) this.onPreviewGroundMove?.(groundPt);
          this.renderer.domElement.style.cursor = 'crosshair';
        } else {
          this.handleHoverRaycast(event.clientX, event.clientY);
        }
      }
      return;
    }
    if (this.activePointerId !== event.pointerId) return;

    const dx = event.clientX - this.lastPointerX;
    const dy = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    const dist = Math.hypot(event.clientX - this.pointerDownX, event.clientY - this.pointerDownY);
    if (dist > 5) {
      this.pointerMoved = true;
      if (this.dragCandidateVertexId && this.activeDragMode === 'pan') {
        this.activeDragMode = 'move_drag';
        this.onStartBuildingDrag?.(this.dragCandidateVertexId);
      }
    }

    if (this.activeDragMode === 'move_drag') {
      const groundPt = this.raycastGroundPlane(event.clientX, event.clientY);
      if (groundPt) this.onPreviewGroundMove?.(groundPt);
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.activeDragMode === 'orbit') {
      this.cameraController.orbitByPixels(dx, dy);
      this.render();
      this.onCameraChange?.(this.cameraController.getCalibrationSnapshot());
      return;
    }

    const viewportHeight = Math.max(this.container.clientHeight, 1);
    this.cameraController.panByPixels(dx, dy, viewportHeight, false);
    this.scheduleCameraAnimation();
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (this.activePointerId !== event.pointerId) return;
    if (this.renderer.domElement.hasPointerCapture(event.pointerId)) {
      this.renderer.domElement.releasePointerCapture(event.pointerId);
    }
    const mode = this.activeDragMode;
    const wasClick = !this.pointerMoved && mode === 'pan' && event.button === 0;
    this.activePointerId = null;
    this.dragCandidateVertexId = null;
    this.activeDragMode = 'pan';
    this.renderer.domElement.style.cursor = this.hasActivePreview ? 'crosshair' : 'grab';

    if (mode === 'move_drag') {
      const groundPt = this.raycastGroundPlane(event.clientX, event.clientY);
      if (groundPt) this.onPreviewGroundMove?.(groundPt);
      this.onPreviewConfirm?.();
      return;
    }

    if (wasClick && this.experimentalMode) {
      if (this.experimentalHandlers?.onClickHits) {
        this.experimentalHandlers.onClickHits(this.raycastWorld(event.clientX, event.clientY));
      }
      return;
    }

    if (wasClick && !this.prototypeActive) {
      if (this.hasActivePreview) {
        const groundPt = this.raycastGroundPlane(event.clientX, event.clientY);
        if (groundPt) this.onPreviewGroundMove?.(groundPt);
        this.onPreviewConfirm?.();
        return;
      }
      this.handleClickRaycast(event.clientX, event.clientY);
    }
  };

  private raycastGroundPlane(clientX: number, clientY: number): Point2D | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraController.activeCamera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.groundHitPoint);
    if (!hit) return null;
    return { x: hit.x, y: hit.z };
  }

  private raycastWorld(clientX: number, clientY: number): THREE.Intersection[] {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraController.activeCamera);
    return this.raycaster.intersectObjects(this.worldGroup.children, true);
  }

  private handleHoverRaycast(clientX: number, clientY: number): void {
    const hits = this.raycastWorld(clientX, clientY);
    const roadHits = hits.map((h) => ({ userData: h.object.userData, distance: h.distance }));
    const roadPick = resolveRoadPickFromHits(roadHits, this.selectionState.selectedEdgeId, false);
    if (roadPick) {
      this.renderer.domElement.style.cursor = 'pointer';
      this.onHoverEdge?.(roadPick.edgeId, roadPick.coLocatedEdgeIds);
      return;
    }
    const hitBuilding = hits.some((h) => h.object.userData?.selectableKind === 'building');
    this.renderer.domElement.style.cursor = hitBuilding ? 'pointer' : 'grab';
    this.onHoverEdge?.(null, []);
  }

  private handleClickRaycast(clientX: number, clientY: number): void {
    const hits = this.raycastWorld(clientX, clientY);
    const roadHits = hits.map((h) => ({ userData: h.object.userData, distance: h.distance }));
    const roadPick = resolveRoadPickFromHits(roadHits, this.selectionState.selectedEdgeId, true);
    const buildingHit = hits.find(
      (h) => h.object.userData?.selectableKind === 'building' && h.object.userData?.vertexId,
    );

    if (this.activeTool === 'road') {
      if (buildingHit) {
        this.onRoadVertexClick?.(String(buildingHit.object.userData.vertexId));
      }
      return;
    }

    if (this.activeTool === 'erase') {
      if (
        roadPick &&
        (roadPick.source === 'signpost' ||
          roadPick.source === 'arrow' ||
          roadPick.source === 'edge_strip')
      ) {
        this.onEraseEdge?.(roadPick.edgeId);
        return;
      }
      if (buildingHit) {
        this.onEraseVertex?.(String(buildingHit.object.userData.vertexId));
        return;
      }
      if (roadPick) {
        this.onEraseEdge?.(roadPick.edgeId);
      }
      return;
    }

    // Select / Edit mode: Tier 1 & 2 road markers/strips always take priority
    if (
      roadPick &&
      (roadPick.source === 'signpost' ||
        roadPick.source === 'arrow' ||
        roadPick.source === 'edge_strip')
    ) {
      this.onSelectEdge?.(roadPick.edgeId, roadPick.coLocatedEdgeIds);
      return;
    }

    if (buildingHit) {
      this.onSelectVertex?.(String(buildingHit.object.userData.vertexId));
      return;
    }

    if (roadPick) {
      this.onSelectEdge?.(roadPick.edgeId, roadPick.coLocatedEdgeIds);
      return;
    }

    this.onClearSelection?.();
  }

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const clampedDelta = THREE.MathUtils.clamp(event.deltaY, -160, 160);
    const factor = Math.exp(-clampedDelta * 0.0014);
    this.cameraController.zoomByFactor(factor, false);
    this.scheduleCameraAnimation();
  };

  private readonly handleContextMenu = (event: MouseEvent): void => {
    // Prevent native context menu on right-drag while keeping rotation permanently disabled
    event.preventDefault();
  };

  private scheduleCameraAnimation(): void {
    if (this.animationFrameId !== null) return;
    const tick = () => {
      this.animationFrameId = null;
      const moved = this.cameraController.step();
      if (moved) {
        this.render();
        this.onCameraChange?.(this.cameraController.getCalibrationSnapshot());
      }
      if (this.cameraController.isAnimating()) {
        this.animationFrameId = window.requestAnimationFrame(tick);
      }
    };
    this.animationFrameId = window.requestAnimationFrame(tick);
  }

  /** Switch between high-angle narrow-FOV perspective and orthographic dimetric projections (ADR-002). */
  public setProjectionMode(mode: CameraProjectionMode): void {
    if (this.cameraController.getProjectionMode() === mode) return;
    this.cameraController.setProjectionMode(mode);
    this.render();
    this.onCameraChange?.(this.cameraController.getCalibrationSnapshot());
  }

  /** Temporary ADR-002 calibration FOV adjustment. */
  public setFovDeg(fovDeg: number): void {
    this.cameraController.setFovDeg(fovDeg);
    this.render();
    this.onCameraChange?.(this.cameraController.getCalibrationSnapshot());
  }

  /** Smoothly zoom in by a comfortable step within configured limits. */
  public zoomIn(): void {
    this.cameraController.zoomByFactor(1.2, false);
    this.scheduleCameraAnimation();
  }

  /** Smoothly zoom out by a comfortable step within configured limits. */
  public zoomOut(): void {
    this.cameraController.zoomByFactor(1 / 1.2, false);
    this.scheduleCameraAnimation();
  }

  /** Smoothly reset camera pan, zoom, and temporary calibration angles to default diorama framing. */
  public resetCamera(): void {
    this.cameraController.reset(false);
    this.render();
    this.onCameraChange?.(this.cameraController.getCalibrationSnapshot());
    this.scheduleCameraAnimation();
  }

  public getCameraState(): CameraState {
    return this.cameraController.getCurrentState();
  }

  /** Toggle visibility of the faint placement grid on the central terrain surface. */
  public setGridVisible(visible: boolean): void {
    if (this.terrainGrid.visible === visible) return;
    this.terrainGrid.visible = visible;
    this.render();
  }

  /** Temporary ADR-002/T1.3a calibration view setter (angles, pan, zoom, projection). */
  public setCalibrationView(opts: {
    readonly azimuthDeg?: number;
    readonly elevationDeg?: number;
    readonly panX?: number;
    readonly panY?: number;
    readonly zoom?: number;
    readonly projection?: CameraProjectionMode;
  }): void {
    this.cameraController.setCalibrationView({ ...opts, immediate: true });
    this.render();
    this.onCameraChange?.(this.cameraController.getCalibrationSnapshot());
  }

  /** Rebuild dynamic buildings and auto-routed octilinear roads from pure GraphData and render once. */
  public syncGraph(graph: GraphData): void {
    this.lastSyncedGraph = graph;
    if (this.prototypeActive || this.experimentalMode) return;
    this.clearWorldGroup();

    const network = computeOctilinearNetwork(graph);
    const roadGroup = createOctilinearRoadNetworkGroup(graph, network);
    this.roadHighlightsGroup = (roadGroup.getObjectByName('road_highlights') as THREE.Group | undefined) ?? null;
    this.roadNetworkIndex = (roadGroup.userData.octilinearIndex as OctilinearRoadNetworkIndex | undefined) ?? null;
    this.worldGroup.add(roadGroup);
    this.onRoutingDiagnostics?.(network.clearanceReport);

    for (const vertex of graph.vertices) {
      const buildingGroup = createBuildingGroup(vertex, this.assetRegistry);
      const roofTopY = Number(buildingGroup.userData.roofTopY);
      if (Number.isFinite(roofTopY) && roofTopY > 0) {
        this.buildingHeightsByVertexId.set(vertex.id, roofTopY);
      }
      this.worldGroup.add(buildingGroup);
    }

    this.refreshSelectionHighlights();
    this.render();
  }

  /**
   * Update hover/selection route ribbons and endpoint building highlights without rebuilding
   * `road_pavement`, `road_edge_markers`, or building meshes.
   */
  public setSelectionState(state: WorldSelectionState): void {
    this.selectionState = state;
    if (this.prototypeActive || this.experimentalMode) return;
    this.refreshSelectionHighlights();
    this.render();
  }

  public setActiveTool(tool: SceneEditorTool): void {
    this.activeTool = tool;
    if (!this.hasActivePreview) {
      this.renderer.domElement.style.cursor =
        tool === 'place' ? 'crosshair' : tool === 'erase' ? 'not-allowed' : 'grab';
    }
  }

  public setPlacementPreview(preview: PlacementPreviewState | null): void {
    while (this.previewContainerGroup.children.length > 0) {
      const child = this.previewContainerGroup.children[0];
      if (!child) break;
      this.previewContainerGroup.remove(child);
      disposePlacementPreviewGroup(child as THREE.Group);
    }

    this.hasActivePreview = preview !== null && preview.mode !== 'none';
    if (preview && preview.mode !== 'none' && !this.prototypeActive) {
      const group = buildPlacementPreviewGroup(preview, this.assetRegistry);
      this.previewContainerGroup.add(group);
      this.renderer.domElement.style.cursor = 'crosshair';
    } else if (this.activePointerId === null) {
      this.renderer.domElement.style.cursor = 'grab';
    }
    this.render();
  }

  public getRoadNetworkIndex(): OctilinearRoadNetworkIndex | null {
    return this.roadNetworkIndex;
  }

  private refreshSelectionHighlights(): void {
    const graph = this.lastSyncedGraph;
    if (this.roadHighlightsGroup && this.roadNetworkIndex && graph) {
      updateOctilinearRoadHighlights(this.roadHighlightsGroup, this.roadNetworkIndex, {
        selectedEdgeId: this.selectionState.selectedEdgeId,
        hoveredEdgeId: this.selectionState.hoveredEdgeId,
        graph,
      });
    }

    while (this.buildingHighlightsGroup.children.length > 0) {
      const child = this.buildingHighlightsGroup.children[0];
      if (!child) break;
      this.buildingHighlightsGroup.remove(child);
      disposeObject3D(child);
    }

    if (!graph) return;
    const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
    const highlighted = new Map<string, number>();

    if (this.selectionState.hoveredEdgeId && this.roadNetworkIndex) {
      const hoveredRoad = this.roadNetworkIndex.routesByEdgeId.get(this.selectionState.hoveredEdgeId);
      if (hoveredRoad) {
        highlighted.set(hoveredRoad.sourceId, 0xf59e0b);
        highlighted.set(hoveredRoad.targetId, 0xf59e0b);
      }
    }
    if (this.selectionState.selectedEdgeId && this.roadNetworkIndex) {
      const selectedRoad = this.roadNetworkIndex.routesByEdgeId.get(this.selectionState.selectedEdgeId);
      if (selectedRoad) {
        highlighted.set(selectedRoad.sourceId, 0x06b6d4);
        highlighted.set(selectedRoad.targetId, 0x06b6d4);
      }
    }
    if (this.selectionState.selectedVertexId) {
      highlighted.set(this.selectionState.selectedVertexId, 0x06b6d4);
    }

    for (const [vertexId, colorHex] of highlighted) {
      const vertex = vertexById.get(vertexId);
      if (vertex) {
        const height = this.buildingHeightsByVertexId.get(vertexId);
        this.buildingHighlightsGroup.add(createBuildingHighlightRing(vertex, colorHex, height));
      }
    }
  }

  /**
   * Toggle or update the temporary T1.3a eight-orientation visual prototype scene.
   * Passing `null` exits prototype mode and restores the last synced GraphData.
   */
  public setOrientationPrototype(options: OrientationPrototypeOptions | null): void {
    if (options === null) {
      this.prototypeActive = false;
      if (this.lastSyncedGraph) {
        this.syncGraph(this.lastSyncedGraph);
      } else {
        this.clearWorldGroup();
        this.render();
      }
      return;
    }

    this.prototypeActive = true;
    this.clearWorldGroup();
    this.worldGroup.add(createOrientationPrototypeGroup(this.assetRegistry, options));
    this.render();
  }

  /**
   * Mount an isolated experimental Three.js scene group while keeping raycast picking active.
   * Passing `null` exits experimental mode cleanly and disposes experimental resources.
   */
  public setExperimentalScene(
    group: THREE.Group | null,
    handlers?: ExperimentalSceneHandlers | null,
  ): void {
    this.setExperimentalOverlay(null);
    if (group === null) {
      this.experimentalMode = false;
      this.experimentalHandlers = null;
      this.clearWorldGroup();
      this.render();
      return;
    }

    this.prototypeActive = false;
    this.experimentalMode = true;
    this.experimentalHandlers = handlers ?? null;
    this.clearWorldGroup();
    this.worldGroup.add(group);
    this.render();
  }

  /** Replace the lightweight experimental highlight/overlay layer without rebuilding the scene. */
  public setExperimentalOverlay(group: THREE.Group | null): void {
    while (this.experimentalOverlayGroup.children.length > 0) {
      const child = this.experimentalOverlayGroup.children[0];
      if (!child) break;
      this.experimentalOverlayGroup.remove(child);
      disposeObject3D(child);
    }
    if (group) {
      this.experimentalOverlayGroup.add(group);
    }
    this.render();
  }

  public setCursor(cursor: string): void {
    this.renderer.domElement.style.cursor = cursor;
  }

  private clearWorldGroup(): void {
    this.roadHighlightsGroup = null;
    this.roadNetworkIndex = null;
    this.buildingHeightsByVertexId.clear();
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      if (!child) break;
      this.worldGroup.remove(child);
      disposeObject3D(child);
    }
  }

  public render(): void {
    this.renderer.render(this.scene, this.cameraController.activeCamera);
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.cameraController.setAspect(width / height);
    this.renderer.setSize(width, height);
    this.render();
  }

  public dispose(): void {
    if (this.animationFrameId !== null) {
      window.cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.unbindCameraEvents();
    this.resizeObserver.disconnect();
    disposeObject3D(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
