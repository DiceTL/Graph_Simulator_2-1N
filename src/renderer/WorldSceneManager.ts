import * as THREE from 'three';
import type { GraphData } from '../core/graph/index.ts';
import { routeAllRoads } from '../core/routing/index.ts';
import { AssetRegistry, createBuildingGroup, defaultAssetRegistry } from './buildings.ts';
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
import { createRoadGroup } from './roads.ts';

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) mat.dispose();
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
}

export interface WorldSceneOptions {
  readonly assetRegistry?: AssetRegistry;
  readonly terrainDimensions?: TerrainDimensions;
  readonly showGrid?: boolean;
}

/**
 * Three.js WorldSceneManager.
 * Read-only consumer of pure GraphData; renders on demand when graph, grid, or viewport changes.
 */
export class WorldSceneManager {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly assetRegistry: AssetRegistry;
  private readonly terrainGroup: THREE.Group;
  private readonly perimeterGroup: THREE.Group;
  private readonly terrainGrid: THREE.LineSegments;
  private readonly worldGroup: THREE.Group;
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, options?: WorldSceneOptions) {
    this.container = container;
    this.assetRegistry = options?.assetRegistry ?? defaultAssetRegistry;
    const terrainDims = options?.terrainDimensions ?? DEFAULT_TERRAIN_DIMENSIONS;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(RENDERER_PALETTE.bgCanvas);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    // Fixed elevated three-quarter camera showing both rooftops and facades (no free rotation)
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 200);
    this.camera.position.set(0, 19, 21);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.setupLighting();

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

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private setupLighting(): void {
    // Soft warm sky/ground hemisphere bounce
    const hemi = new THREE.HemisphereLight(0xfff8ea, 0x9aa46c, 0.85);
    this.scene.add(hemi);

    // Primary daylight key light from the upper-left casting soft contact shadows
    const sun = new THREE.DirectionalLight(0xfff3d6, 1.18);
    sun.position.set(-15, 25, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 65;
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    // Subtle warm fill light from the right so shaded facades stay legible
    const fill = new THREE.DirectionalLight(0xfff1dc, 0.28);
    fill.position.set(12, 10, 10);
    fill.castShadow = false;
    this.scene.add(fill);
  }

  /** Toggle visibility of the faint placement grid on the central terrain surface. */
  public setGridVisible(visible: boolean): void {
    if (this.terrainGrid.visible === visible) return;
    this.terrainGrid.visible = visible;
    this.render();
  }

  /** Rebuild dynamic buildings and auto-routed roads from pure GraphData and render once. */
  public syncGraph(graph: GraphData): void {
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      if (!child) break;
      this.worldGroup.remove(child);
      disposeObject3D(child);
    }

    const routes = routeAllRoads(graph);
    for (const road of routes) {
      this.worldGroup.add(createRoadGroup(road));
    }

    for (const vertex of graph.vertices) {
      this.worldGroup.add(createBuildingGroup(vertex, this.assetRegistry));
    }

    this.render();
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.render();
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    disposeObject3D(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
