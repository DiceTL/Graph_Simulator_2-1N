import * as THREE from 'three';
import type { GraphData } from '../core/graph/index.ts';
import { routeAllRoads } from '../core/routing/index.ts';
import { createBuildingGroup } from './buildings.ts';
import { createRoadGroup } from './roads.ts';

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) mat.dispose();
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
}

/**
 * Minimal Slice 0 Three.js WorldSceneManager.
 * Read-only consumer of pure GraphData; renders on demand when graph or viewport changes.
 */
export class WorldSceneManager {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly worldGroup: THREE.Group;
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe8dfc5); // --bg-canvas

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    // Fixed elevated three-quarter camera showing both rooftops and facades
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
    this.setupTerrain();

    this.worldGroup = new THREE.Group();
    this.worldGroup.name = 'graph_world_dynamic';
    this.scene.add(this.worldGroup);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xfff7e6, 0x9aa46c, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4dc, 1.15);
    sun.position.set(14, 24, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 65;
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
  }

  private setupTerrain(): void {
    // Wood-toned diorama rim
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(27.2, 0.7, 21.2),
      new THREE.MeshStandardMaterial({ color: 0xa87b4c, roughness: 0.9 }),
    );
    rim.position.set(0, -0.45, 0);
    rim.receiveShadow = true;
    this.scene.add(rim);

    // Muted olive perimeter grass strip
    const border = new THREE.Mesh(
      new THREE.BoxGeometry(26.2, 0.16, 20.2),
      new THREE.MeshStandardMaterial({ color: 0x8fa654, roughness: 0.92 }),
    );
    border.position.set(0, -0.08, 0);
    border.receiveShadow = true;
    this.scene.add(border);

    // Flat muted sage-beige buildable plot
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(23.6, 0.18, 17.6),
      new THREE.MeshStandardMaterial({ color: 0xc7cc8a, roughness: 0.95 }),
    );
    ground.position.set(0, -0.07, 0);
    ground.receiveShadow = true;
    this.scene.add(ground);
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
      this.worldGroup.add(createBuildingGroup(vertex));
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
