import * as THREE from 'three';
import { RENDERER_PALETTE, VOXEL_MATERIAL_DEFAULTS } from '../config.ts';

export interface BoxOptions {
  readonly roughness?: number;
  readonly metalness?: number;
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly name?: string;
}

/**
 * Add a procedural voxel box mesh using `THREE.BoxGeometry` and `THREE.MeshStandardMaterial`.
 */
export function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
  options?: BoxOptions | boolean,
): THREE.Mesh {
  const opts: BoxOptions = typeof options === 'boolean' ? { castShadow: options } : (options ?? {});
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? VOXEL_MATERIAL_DEFAULTS.roughness,
    metalness: opts.metalness ?? VOXEL_MATERIAL_DEFAULTS.metalness,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  if (opts.name) {
    mesh.name = opts.name;
  }
  parent.add(mesh);
  return mesh;
}

/**
 * Add a crisp framed voxel window on a front/back (`axis === 'z'`) or side (`axis === 'x'`) wall.
 */
export function addFramedWindow(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  axis: 'z' | 'x' = 'z',
  facingSign: 1 | -1 = 1,
  sillColor: number = RENDERER_PALETTE.windowSill,
): void {
  const frameDepth = 0.08;
  const glassDepth = 0.09;
  const sillDepth = 0.12;
  const offset = 0.015 * facingSign;

  if (axis === 'z') {
    addBox(parent, width + 0.08, height + 0.08, frameDepth, x, y, z, RENDERER_PALETTE.windowFrame, {
      castShadow: false,
    });
    addBox(parent, width, height, glassDepth, x, y, z + offset, RENDERER_PALETTE.windowGlass, {
      castShadow: false,
      roughness: 0.72,
    });
    addBox(
      parent,
      width + 0.14,
      0.07,
      sillDepth,
      x,
      y - height / 2 - 0.04,
      z + 0.03 * facingSign,
      sillColor,
      { castShadow: false },
    );
  } else {
    addBox(parent, frameDepth, height + 0.08, width + 0.08, x, y, z, RENDERER_PALETTE.windowFrame, {
      castShadow: false,
    });
    addBox(parent, glassDepth, height, width, x + offset, y, z, RENDERER_PALETTE.windowGlass, {
      castShadow: false,
      roughness: 0.72,
    });
    addBox(
      parent,
      sillDepth,
      0.07,
      width + 0.14,
      x + 0.03 * facingSign,
      y - height / 2 - 0.04,
      z,
      sillColor,
      { castShadow: false },
    );
  }
}

/**
 * Build the single high-contrast camera-facing floating vertex label pill above a building.
 * Cream/white pill (`#FAF8F4` fill, `#2D2B28` text & stroke).
 */
export function createVertexLabelSprite(label: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const padX = 28;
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
  sprite.name = 'vertex_label_badge';
  sprite.scale.set(1.65, 0.825, 1);
  sprite.renderOrder = 10;
  return sprite;
}
