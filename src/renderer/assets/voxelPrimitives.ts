import * as THREE from 'three';
import { RENDERER_PALETTE, VOXEL_MATERIAL_DEFAULTS } from '../config.ts';

/**
 * Single shared black line material for selective thin architectural outlines.
 * Marked `userData.shared = true` so scene rebuilds never dispose it.
 */
export const SHARED_OUTLINE_MATERIAL = new THREE.LineBasicMaterial({
  color: 0x000000,
});
SHARED_OUTLINE_MATERIAL.userData.shared = true;

const OUTLINE_EDGE_THRESHOLD_DEG = 30;
/** Subtle outward offset (world units) preventing coplanar z-fighting on outlined boxes. */
const OUTLINE_Z_FIGHT_OFFSET = 0.0025;

export interface BoxOptions {
  readonly roughness?: number;
  readonly metalness?: number;
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly name?: string;
  /** When true, emit thin black architectural edges for this major visible component. */
  readonly outline?: boolean;
  /** Optional flat position buffer (`x,y,z,...`) to batch outlines into one `LineSegments` per building. */
  readonly outlineCollector?: number[];
}

export function createOutlineCollector(): number[] {
  return [];
}

function appendBoxEdgesToCollector(
  collector: number[],
  geo: THREE.BoxGeometry,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): void {
  const edges = new THREE.EdgesGeometry(geo, OUTLINE_EDGE_THRESHOLD_DEG);
  const pos = edges.getAttribute('position');
  const sx = w > 1e-4 ? 1 + (OUTLINE_Z_FIGHT_OFFSET * 2) / w : 1;
  const sy = h > 1e-4 ? 1 + (OUTLINE_Z_FIGHT_OFFSET * 2) / h : 1;
  const sz = d > 1e-4 ? 1 + (OUTLINE_Z_FIGHT_OFFSET * 2) / d : 1;

  for (let i = 0; i < pos.count; i++) {
    collector.push(pos.getX(i) * sx + x, pos.getY(i) * sy + y, pos.getZ(i) * sz + z);
  }
  edges.dispose();
}

/**
 * Create a single batched `THREE.LineSegments` from collected outline vertex positions.
 * Parent the returned object directly to a building group so it rotates cleanly in 360°.
 */
export function createBatchedOutlineSegments(
  positions: readonly number[],
  name = 'building_outlines',
): THREE.LineSegments | null {
  if (positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(geometry, SHARED_OUTLINE_MATERIAL);
  lines.name = name;
  lines.renderOrder = 2;
  return lines;
}

/**
 * Add a procedural voxel box mesh using `THREE.BoxGeometry` and `THREE.MeshStandardMaterial`.
 * Supports selective thin black outlines (batched via `outlineCollector` or attached to the mesh).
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

  if (opts.outline) {
    if (opts.outlineCollector) {
      appendBoxEdgesToCollector(opts.outlineCollector, geo, w, h, d, x, y, z);
    } else {
      const edges = new THREE.EdgesGeometry(geo, OUTLINE_EDGE_THRESHOLD_DEG);
      const sx = w > 1e-4 ? 1 + (OUTLINE_Z_FIGHT_OFFSET * 2) / w : 1;
      const sy = h > 1e-4 ? 1 + (OUTLINE_Z_FIGHT_OFFSET * 2) / h : 1;
      const sz = d > 1e-4 ? 1 + (OUTLINE_Z_FIGHT_OFFSET * 2) / d : 1;
      edges.scale(sx, sy, sz);
      const lines = new THREE.LineSegments(edges, SHARED_OUTLINE_MATERIAL);
      lines.name = opts.name ? `${opts.name}_outline` : 'box_outline';
      lines.renderOrder = 2;
      mesh.add(lines);
    }
  }

  return mesh;
}

export interface FramedWindowOptions {
  readonly sillColor?: number;
  readonly frameColor?: number;
  readonly lintelColor?: number;
  readonly mullion?: boolean;
  readonly flowerBox?: boolean;
}

/**
 * Add a recessed multi-box framed voxel window on a front/back (`axis === 'z'`) or side (`axis === 'x'`) wall.
 * Built from 4 surrounding frame pieces, recessed dark glass, optional cross mullion, sill, and lintel.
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
  sillOrOpts: number | FramedWindowOptions = RENDERER_PALETTE.windowSill,
): void {
  const opts: FramedWindowOptions =
    typeof sillOrOpts === 'number' ? { sillColor: sillOrOpts } : sillOrOpts;
  const frameColor = opts.frameColor ?? RENDERER_PALETTE.windowFrame;
  const sillColor = opts.sillColor ?? RENDERER_PALETTE.windowSill;
  const lintelColor = opts.lintelColor;
  const mullion = opts.mullion ?? true;

  const frameThick = 0.055;
  const frameDepth = 0.095;
  const glassDepth = 0.04;
  const sillDepth = 0.13;
  const out = 0.025 * facingSign;
  const glassOffset = -0.005 * facingSign;
  const halfW = width / 2;
  const halfH = height / 2;

  if (axis === 'z') {
    // Recessed glass pane
    addBox(parent, width, height, glassDepth, x, y, z + glassOffset, RENDERER_PALETTE.windowGlass, {
      castShadow: false,
      roughness: 0.68,
    });
    // 4-sided raised outer frame creating a real recess around the glass
    addBox(parent, frameThick, height + frameThick * 2, frameDepth, x - halfW - frameThick / 2, y, z + out, frameColor, {
      castShadow: false,
    });
    addBox(parent, frameThick, height + frameThick * 2, frameDepth, x + halfW + frameThick / 2, y, z + out, frameColor, {
      castShadow: false,
    });
    addBox(parent, width, frameThick, frameDepth, x, y + halfH + frameThick / 2, z + out, frameColor, {
      castShadow: false,
    });
    addBox(parent, width, frameThick, frameDepth, x, y - halfH - frameThick / 2, z + out, frameColor, {
      castShadow: false,
    });
    // Center mullion bars
    if (mullion) {
      addBox(parent, 0.032, height, 0.05, x, y, z + 0.015 * facingSign, frameColor, { castShadow: false });
      addBox(parent, width, 0.032, 0.05, x, y + 0.02, z + 0.015 * facingSign, frameColor, { castShadow: false });
    }
    // Projecting window sill
    addBox(parent, width + 0.18, 0.065, sillDepth, x, y - halfH - frameThick - 0.02, z + 0.045 * facingSign, sillColor, {
      castShadow: false,
    });
    // Optional stone/wood lintel header
    if (lintelColor !== undefined) {
      addBox(parent, width + 0.18, 0.07, 0.11, x, y + halfH + frameThick + 0.025, z + 0.035 * facingSign, lintelColor, {
        castShadow: false,
      });
    }
    // Optional tiny wooden flower box under sill
    if (opts.flowerBox) {
      const boxY = y - halfH - frameThick - 0.095;
      const boxZ = z + 0.08 * facingSign;
      addBox(parent, width + 0.1, 0.09, 0.11, x, boxY, boxZ, RENDERER_PALETTE.planterWood, { castShadow: false });
      addBox(parent, width + 0.04, 0.06, 0.07, x, boxY + 0.06, boxZ, RENDERER_PALETTE.foliageMid, { castShadow: false });
      addBox(parent, 0.06, 0.05, 0.05, x - width * 0.25, boxY + 0.1, boxZ, RENDERER_PALETTE.flowerPink, { castShadow: false });
      addBox(parent, 0.06, 0.05, 0.05, x + width * 0.22, boxY + 0.1, boxZ, RENDERER_PALETTE.flowerYellow, { castShadow: false });
    }
  } else {
    // Recessed glass pane
    addBox(parent, glassDepth, height, width, x + glassOffset, y, z, RENDERER_PALETTE.windowGlass, {
      castShadow: false,
      roughness: 0.68,
    });
    // 4-sided raised outer frame
    addBox(parent, frameDepth, height + frameThick * 2, frameThick, x + out, y, z - halfW - frameThick / 2, frameColor, {
      castShadow: false,
    });
    addBox(parent, frameDepth, height + frameThick * 2, frameThick, x + out, y, z + halfW + frameThick / 2, frameColor, {
      castShadow: false,
    });
    addBox(parent, frameDepth, frameThick, width, x + out, y + halfH + frameThick / 2, z, frameColor, {
      castShadow: false,
    });
    addBox(parent, frameDepth, frameThick, width, x + out, y - halfH - frameThick / 2, z, frameColor, {
      castShadow: false,
    });
    if (mullion) {
      addBox(parent, 0.05, height, 0.032, x + 0.015 * facingSign, y, z, frameColor, { castShadow: false });
      addBox(parent, 0.05, 0.032, width, x + 0.015 * facingSign, y + 0.02, z, frameColor, { castShadow: false });
    }
    addBox(parent, sillDepth, 0.065, width + 0.18, x + 0.045 * facingSign, y - halfH - frameThick - 0.02, z, sillColor, {
      castShadow: false,
    });
    if (lintelColor !== undefined) {
      addBox(parent, 0.11, 0.07, width + 0.18, x + 0.035 * facingSign, y + halfH + frameThick + 0.025, z, lintelColor, {
        castShadow: false,
      });
    }
  }
}

export interface RecessedDoorOptions {
  readonly doorColor?: number;
  readonly frameColor?: number;
  readonly glassWindow?: boolean;
}

/**
 * Add a recessed multi-box framed door on a front (+Z) or back (-Z) facade.
 */
export function addRecessedDoor(
  parent: THREE.Object3D,
  x: number,
  bottomY: number,
  z: number,
  width: number,
  height: number,
  facingSign: 1 | -1 = 1,
  options?: RecessedDoorOptions,
): void {
  const doorColor = options?.doorColor ?? RENDERER_PALETTE.doorWood;
  const frameColor = options?.frameColor ?? RENDERER_PALETTE.timberBeam;
  const jamb = 0.065;
  const centerY = bottomY + height / 2;

  // Recessed door leaf
  addBox(parent, width, height, 0.06, x, centerY, z + 0.01 * facingSign, doorColor, {
    castShadow: false,
  });
  // Raised left/right jambs & lintel header
  addBox(parent, jamb, height + jamb, 0.11, x - width / 2 - jamb / 2, centerY + jamb / 2, z + 0.035 * facingSign, frameColor, {
    castShadow: false,
  });
  addBox(parent, jamb, height + jamb, 0.11, x + width / 2 + jamb / 2, centerY + jamb / 2, z + 0.035 * facingSign, frameColor, {
    castShadow: false,
  });
  addBox(parent, width + jamb * 2 + 0.06, jamb + 0.02, 0.13, x, bottomY + height + jamb / 2 + 0.01, z + 0.045 * facingSign, frameColor, {
    castShadow: false,
  });

  if (options?.glassWindow) {
    addBox(parent, width * 0.62, height * 0.42, 0.04, x, bottomY + height * 0.66, z + 0.038 * facingSign, RENDERER_PALETTE.windowGlass, {
      castShadow: false,
      roughness: 0.68,
    });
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
