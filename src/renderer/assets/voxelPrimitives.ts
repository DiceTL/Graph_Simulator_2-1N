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
/** Subtle outward offset (world units) preventing coplanar z-fighting on outlined geometry. */
const OUTLINE_Z_FIGHT_OFFSET = 0.003;
const PLANE_MERGE_EPS = 1e-4;

export interface OutlineBox {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  readonly d: number;
}

export interface OutlineAssemblyOptions {
  /** Emit inner 90° concave crease edges (e.g. recessed parapet wells). Defaults to true. */
  readonly includeConcave?: boolean;
  /** Suppress edges running parallel to selected axes (useful for stepped roofs). */
  readonly suppressZInterior?: boolean;
}

export interface BoxOptions {
  readonly roughness?: number;
  readonly metalness?: number;
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly name?: string;
  /** When true, emit thin black architectural edges for this standalone component. */
  readonly outline?: boolean;
  /** Optional flat position buffer (`x,y,z,...`) to batch outlines into one `LineSegments` per building. */
  readonly outlineCollector?: number[];
  /** Optional connected-assembly list; boxes pushed here are merged before extracting exterior edges. */
  readonly outlineAssembly?: OutlineBox[];
}

export function createOutlineCollector(): number[] {
  return [];
}

export function createOutlineAssembly(): OutlineBox[] {
  return [];
}

function uniqueSortedPlanes(values: number[]): number[] {
  values.sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of values) {
    if (out.length === 0 || v - out[out.length - 1]! > PLANE_MERGE_EPS) {
      out.push(v);
    }
  }
  return out;
}

/**
 * Extract clean, connected exterior architectural edges from a logical assembly of axis-aligned boxes.
 * Removes internal overlapping faces, suppresses coplanar seams between flush/touching boxes,
 * merges collinear segments, and biases lines slightly outward toward empty space to avoid z-fighting.
 */
export function appendMergedBoxAssemblyOutlines(
  collector: number[],
  boxes: readonly OutlineBox[],
  options?: OutlineAssemblyOptions,
): void {
  if (boxes.length === 0) return;

  const includeConcave = options?.includeConcave ?? true;
  const xsRaw: number[] = [];
  const ysRaw: number[] = [];
  const zsRaw: number[] = [];

  const bounds = boxes.map((b) => {
    const minX = b.x - b.w / 2;
    const maxX = b.x + b.w / 2;
    const minY = b.y - b.h / 2;
    const maxY = b.y + b.h / 2;
    const minZ = b.z - b.d / 2;
    const maxZ = b.z + b.d / 2;
    xsRaw.push(minX, maxX);
    ysRaw.push(minY, maxY);
    zsRaw.push(minZ, maxZ);
    return { minX, maxX, minY, maxY, minZ, maxZ };
  });

  const xs = uniqueSortedPlanes(xsRaw);
  const ys = uniqueSortedPlanes(ysRaw);
  const zs = uniqueSortedPlanes(zsRaw);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const nz = zs.length - 1;
  if (nx <= 0 || ny <= 0 || nz <= 0) return;

  const occ = new Uint8Array(nx * ny * nz);
  const idx = (ix: number, iy: number, iz: number) => (ix * ny + iy) * nz + iz;

  for (let ix = 0; ix < nx; ix++) {
    const cx = (xs[ix]! + xs[ix + 1]!) * 0.5;
    for (let iy = 0; iy < ny; iy++) {
      const cy = (ys[iy]! + ys[iy + 1]!) * 0.5;
      for (let iz = 0; iz < nz; iz++) {
        const cz = (zs[iz]! + zs[iz + 1]!) * 0.5;
        for (const b of bounds) {
          if (
            cx >= b.minX - 1e-5 &&
            cx <= b.maxX + 1e-5 &&
            cy >= b.minY - 1e-5 &&
            cy <= b.maxY + 1e-5 &&
            cz >= b.minZ - 1e-5 &&
            cz <= b.maxZ + 1e-5
          ) {
            occ[idx(ix, iy, iz)] = 1;
            break;
          }
        }
      }
    }
  }

  const getOcc = (ix: number, iy: number, iz: number): number => {
    if (ix < 0 || ix >= nx || iy < 0 || iy >= ny || iz < 0 || iz >= nz) return 0;
    return occ[idx(ix, iy, iz)]!;
  };

  /**
   * Evaluate the 4 cells surrounding a grid edge:
   * c00=(-u,-v), c10=(+u,-v), c01=(-u,+v), c11=(+u,+v).
   * Returns packed outward bias `(du, dv)` in {-1, 0, 1} or null if no edge should be drawn.
   */
  const classifyEdge = (c00: number, c10: number, c01: number, c11: number): [number, number] | null => {
    const sum = c00 + c10 + c01 + c11;
    if (sum === 0 || sum === 4) return null;
    if (sum === 2) {
      // Coplanar flat surface (2 adjacent cells occupied) -> suppress internal seam
      if ((c00 === c10 && c01 === c11) || (c00 === c01 && c10 === c11)) return null;
      // Diagonal touch -> draw un-biased edge
      return [0, 0];
    }
    if (sum === 3 && !includeConcave) return null;
    // Bias toward empty neighbor cells so lines sit slightly outside solid faces
    const du = Math.sign((1 - c10) + (1 - c11) - ((1 - c00) + (1 - c01)));
    const dv = Math.sign((1 - c01) + (1 - c11) - ((1 - c00) + (1 - c10)));
    return [du, dv];
  };

  // 1. Edges parallel to X (fixed iy, iz; varying ix)
  for (let iy = 0; iy <= ny; iy++) {
    for (let iz = 0; iz <= nz; iz++) {
      let runStart = -1;
      let runKey = 0;
      let runDy = 0;
      let runDz = 0;
      for (let ix = 0; ix <= nx; ix++) {
        const edge =
          ix < nx
            ? classifyEdge(
                getOcc(ix, iy - 1, iz - 1),
                getOcc(ix, iy, iz - 1),
                getOcc(ix, iy - 1, iz),
                getOcc(ix, iy, iz),
              )
            : null;
        const key = edge ? (edge[0] + 2) * 5 + (edge[1] + 2) : 0;
        if (key !== runKey) {
          if (runStart !== -1) {
            const y = ys[iy]! + runDy * OUTLINE_Z_FIGHT_OFFSET;
            const z = zs[iz]! + runDz * OUTLINE_Z_FIGHT_OFFSET;
            collector.push(xs[runStart]!, y, z, xs[ix]!, y, z);
          }
          if (edge) {
            runStart = ix;
            runKey = key;
            runDy = edge[0];
            runDz = edge[1];
          } else {
            runStart = -1;
            runKey = 0;
          }
        }
      }
    }
  }

  // 2. Edges parallel to Y (fixed ix, iz; varying iy)
  for (let ix = 0; ix <= nx; ix++) {
    for (let iz = 0; iz <= nz; iz++) {
      let runStart = -1;
      let runKey = 0;
      let runDx = 0;
      let runDz = 0;
      for (let iy = 0; iy <= ny; iy++) {
        const edge =
          iy < ny
            ? classifyEdge(
                getOcc(ix - 1, iy, iz - 1),
                getOcc(ix, iy, iz - 1),
                getOcc(ix - 1, iy, iz),
                getOcc(ix, iy, iz),
              )
            : null;
        const key = edge ? (edge[0] + 2) * 5 + (edge[1] + 2) : 0;
        if (key !== runKey) {
          if (runStart !== -1) {
            const x = xs[ix]! + runDx * OUTLINE_Z_FIGHT_OFFSET;
            const z = zs[iz]! + runDz * OUTLINE_Z_FIGHT_OFFSET;
            collector.push(x, ys[runStart]!, z, x, ys[iy]!, z);
          }
          if (edge) {
            runStart = iy;
            runKey = key;
            runDx = edge[0];
            runDz = edge[1];
          } else {
            runStart = -1;
            runKey = 0;
          }
        }
      }
    }
  }

  // 3. Edges parallel to Z (fixed ix, iy; varying iz)
  for (let ix = 0; ix <= nx; ix++) {
    for (let iy = 0; iy <= ny; iy++) {
      let runStart = -1;
      let runKey = 0;
      let runDx = 0;
      let runDy = 0;
      for (let iz = 0; iz <= nz; iz++) {
        let edge =
          iz < nz
            ? classifyEdge(
                getOcc(ix - 1, iy - 1, iz),
                getOcc(ix, iy - 1, iz),
                getOcc(ix - 1, iy, iz),
                getOcc(ix, iy, iz),
              )
            : null;
        if (edge && options?.suppressZInterior && ix > 0 && ix < nx && iy > 0 && iy < ny) {
          edge = null;
        }
        const key = edge ? (edge[0] + 2) * 5 + (edge[1] + 2) : 0;
        if (key !== runKey) {
          if (runStart !== -1) {
            const x = xs[ix]! + runDx * OUTLINE_Z_FIGHT_OFFSET;
            const y = ys[iy]! + runDy * OUTLINE_Z_FIGHT_OFFSET;
            collector.push(x, y, zs[runStart]!, x, y, zs[iz]!);
          }
          if (edge) {
            runStart = iz;
            runKey = key;
            runDx = edge[0];
            runDy = edge[1];
          } else {
            runStart = -1;
            runKey = 0;
          }
        }
      }
    }
  }
}

/**
 * Emit clean architectural outlines for a stepped pitched gable roof:
 * draws the merged front/back stepped gable profiles, outer left/right eave lines,
 * and top ridge lines—suppressing internal horizontal zebra-stripe lines across the slopes.
 */
export function appendPitchedRoofOutlines(
  collector: number[],
  boxes: readonly OutlineBox[],
): void {
  appendMergedBoxAssemblyOutlines(collector, boxes, {
    includeConcave: true,
    suppressZInterior: true,
  });
}

function appendBoxEdgesToCollector(
  collector: number[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): void {
  appendMergedBoxAssemblyOutlines(collector, [{ x, y, z, w, h, d }]);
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

  if (opts.outlineAssembly) {
    opts.outlineAssembly.push({ x, y, z, w, h, d });
  } else if (opts.outline) {
    if (opts.outlineCollector) {
      appendBoxEdgesToCollector(opts.outlineCollector, w, h, d, x, y, z);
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
  readonly glassColor?: number;
  readonly shutterColor?: number;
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
  const glassColor = opts.glassColor ?? RENDERER_PALETTE.windowGlass;
  const lintelColor = opts.lintelColor;
  const shutterColor = opts.shutterColor;
  const mullion = opts.mullion ?? true;

  const frameThick = 0.055;
  const frameDepth = 0.095;
  const glassDepth = 0.04;
  const sillDepth = 0.14;
  const out = 0.025 * facingSign;
  const glassOffset = -0.005 * facingSign;
  const halfW = width / 2;
  const halfH = height / 2;

  if (axis === 'z') {
    // Recessed glass pane
    addBox(parent, width, height, glassDepth, x, y, z + glassOffset, glassColor, {
      castShadow: false,
      roughness: 0.62,
    });
    // Optional flanking wooden shutters
    if (shutterColor !== undefined) {
      const sw = 0.13;
      const sx = halfW + frameThick + sw / 2 + 0.01;
      addBox(parent, sw, height + frameThick * 1.6, 0.055, x - sx, y, z + 0.028 * facingSign, shutterColor, {
        castShadow: false,
      });
      addBox(parent, sw, height + frameThick * 1.6, 0.055, x + sx, y, z + 0.028 * facingSign, shutterColor, {
        castShadow: false,
      });
    }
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
    addBox(parent, glassDepth, height, width, x + glassOffset, y, z, glassColor, {
      castShadow: false,
      roughness: 0.62,
    });
    if (shutterColor !== undefined) {
      const sw = 0.13;
      const sz = halfW + frameThick + sw / 2 + 0.01;
      addBox(parent, 0.055, height + frameThick * 1.6, sw, x + 0.028 * facingSign, y, z - sz, shutterColor, {
        castShadow: false,
      });
      addBox(parent, 0.055, height + frameThick * 1.6, sw, x + 0.028 * facingSign, y, z + sz, shutterColor, {
        castShadow: false,
      });
    }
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
  let texture: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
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

    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
  }

  const material = new THREE.SpriteMaterial({
    map: texture,
    color: texture ? 0xffffff : 0xfaf8f4,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.name = 'vertex_label_badge';
  sprite.scale.set(1.65, 0.825, 1);
  sprite.renderOrder = 10;
  return sprite;
}
