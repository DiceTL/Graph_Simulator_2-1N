import * as THREE from 'three';
import type { Vertex } from '../core/graph/index.ts';
import { BUILDING_HALF_FOOTPRINT } from '../core/routing/index.ts';

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
  castShadow = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.04 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Build a single high-contrast floating vertex label sprite above a building. */
function createVertexLabelSprite(label: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const padX = 24;
    const padY = 20;
    const w = canvas.width - padX * 2;
    const h = canvas.height - padY * 2;
    const r = 24;

    ctx.fillStyle = '#FAF8F4';
    ctx.strokeStyle = '#2D2B28';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(padX, padY, w, h, r);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2D2B28';
    ctx.font = 'bold 56px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.7, 0.85, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function buildTerracottaCottage(group: THREE.Group): number {
  const foot = BUILDING_HALF_FOOTPRINT * 2;
  // Stone foundation plinth matching shared footprint
  addBox(group, foot, 0.25, foot, 0, 0.125, 0, 0xc9c0b1);
  // Warm plaster walls
  addBox(group, 2.3, 1.5, 2.2, 0, 1.0, 0, 0xeadbc4);
  // Pitched voxel terracotta roof (stepped layers)
  addBox(group, 2.6, 0.45, 2.5, 0, 1.95, 0, 0xc05c3c);
  addBox(group, 2.0, 0.45, 2.5, 0, 2.4, 0, 0xb65233);
  addBox(group, 1.2, 0.4, 2.5, 0, 2.8, 0, 0xa7482b);
  // Chimney
  addBox(group, 0.42, 0.9, 0.42, -0.65, 2.95, -0.55, 0x8f7e6f);
  // Front wooden door & warm windows
  addBox(group, 0.55, 0.95, 0.12, 0, 0.72, 1.12, 0x7b4c2e, false);
  addBox(group, 0.45, 0.45, 0.12, -0.7, 1.05, 1.12, 0x5c7382, false);
  addBox(group, 0.45, 0.45, 0.12, 0.7, 1.05, 1.12, 0x5c7382, false);
  return 3.4;
}

function buildTimberHouse(group: THREE.Group): number {
  const foot = BUILDING_HALF_FOOTPRINT * 2;
  // Stone foundation plinth matching shared footprint
  addBox(group, foot, 0.25, foot, 0, 0.125, 0, 0xc3b9a8);
  // Ground floor warm cream walls + timber trim
  addBox(group, 2.35, 1.25, 2.25, 0, 0.875, 0, 0xf0e4cf);
  addBox(group, 2.45, 0.18, 2.35, 0, 1.55, 0, 0x6b4b33);
  // Upper timber-framed story
  addBox(group, 2.35, 1.15, 2.25, 0, 2.2, 0, 0xeadbc1);
  // Dark brown pitched gable roof
  addBox(group, 2.65, 0.42, 2.55, 0, 2.95, 0, 0x5a4030);
  addBox(group, 1.9, 0.42, 2.55, 0, 3.35, 0, 0x4e3728);
  addBox(group, 1.05, 0.35, 2.55, 0, 3.72, 0, 0x432f22);
  // Front door & upper/lower windows
  addBox(group, 0.55, 0.9, 0.12, 0, 0.7, 1.15, 0x5c3a23, false);
  addBox(group, 0.42, 0.42, 0.12, -0.68, 2.2, 1.15, 0x556c7a, false);
  addBox(group, 0.42, 0.42, 0.12, 0.68, 2.2, 1.15, 0x556c7a, false);
  return 4.1;
}

/** Create a complete procedural voxel building + single floating vertex label for `vertex`. */
export function createBuildingGroup(vertex: Vertex): THREE.Group {
  const group = new THREE.Group();
  group.name = `vertex_${vertex.id}`;
  group.position.set(vertex.position.x, 0, vertex.position.y);

  const roofTopY =
    vertex.buildingStyleId === 'timber_house'
      ? buildTimberHouse(group)
      : buildTerracottaCottage(group);

  const labelSprite = createVertexLabelSprite(vertex.label);
  labelSprite.position.set(0, roofTopY + 0.85, 0);
  group.add(labelSprite);

  return group;
}
