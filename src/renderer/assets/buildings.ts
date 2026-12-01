import * as THREE from 'three';
import { RENDERER_PALETTE } from '../config.ts';
import {
  SHARED_BUILDING_FOOTPRINT,
  SHARED_ENTRANCE_ANCHOR,
  type BuildingBuildResult,
} from './types.ts';
import { addBox, addFramedWindow } from './voxelPrimitives.ts';

const P = RENDERER_PALETTE;
const PLINTH_HEIGHT = 0.22;

function addSharedPlinth(group: THREE.Group, color: number = P.plinthStone): void {
  addBox(
    group,
    SHARED_BUILDING_FOOTPRINT.width,
    PLINTH_HEIGHT,
    SHARED_BUILDING_FOOTPRINT.depth,
    0,
    PLINTH_HEIGHT / 2,
    0,
    color,
    { name: 'foundation_plinth', roughness: 0.9 },
  );
}

function finalizeBuilding(group: THREE.Group, roofTopY: number): BuildingBuildResult {
  return {
    group,
    roofTopY,
    footprint: SHARED_BUILDING_FOOTPRINT,
    entranceAnchor: SHARED_ENTRANCE_ANCHOR,
  };
}

/**
 * 1. Terracotta Cottage (`cottage_terracotta`) — Building A in reference.
 * Compact warm-cream plaster cottage, stepped voxel terracotta pitched roof,
 * dormer accent, left-side chimney, centered wooden door + flanking windows.
 */
export function buildTerracottaCottage(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_cottage_terracotta';
  addSharedPlinth(group, P.plinthStone);

  // Main plaster body
  addBox(group, 2.34, 1.18, 2.18, 0, PLINTH_HEIGHT + 0.59, -0.02, P.plasterWarm);
  // Warm dark-wood base trim & eaves trim
  addBox(group, 2.4, 0.1, 2.24, 0, PLINTH_HEIGHT + 0.05, -0.02, P.timberBeam);
  addBox(group, 2.42, 0.1, 2.26, 0, PLINTH_HEIGHT + 1.18, -0.02, P.timberBeam);

  // Front gable plaster infill triangle (stepped boxes)
  addBox(group, 1.95, 0.34, 2.1, 0, 1.62, -0.02, P.plasterCream);
  addBox(group, 1.35, 0.34, 2.1, 0, 1.96, -0.02, P.plasterCream);
  addBox(group, 0.72, 0.3, 2.1, 0, 2.28, -0.02, P.plasterCream);

  // Stepped voxel terracotta pitched roof (5 descending layers)
  const roofLayers: readonly { w: number; h: number; y: number; color: number }[] = [
    { w: 2.68, h: 0.28, y: 1.54, color: P.terracottaLight },
    { w: 2.24, h: 0.28, y: 1.82, color: P.terracottaMid },
    { w: 1.76, h: 0.28, y: 2.1, color: P.terracottaLight },
    { w: 1.24, h: 0.28, y: 2.38, color: P.terracottaDark },
    { w: 0.68, h: 0.26, y: 2.65, color: P.terracottaDeep },
  ];
  for (const layer of roofLayers) {
    addBox(group, layer.w, layer.h, 2.46, 0, layer.y, -0.02, layer.color, { roughness: 0.88 });
  }

  // Right-slope dormer matching reference silhouette
  addBox(group, 0.52, 0.44, 0.52, 0.68, 2.02, 0.12, P.plasterWarm);
  addBox(group, 0.62, 0.18, 0.6, 0.68, 2.31, 0.12, P.terracottaDark);
  addBox(group, 0.38, 0.14, 0.58, 0.68, 2.46, 0.12, P.terracottaDeep);
  addBox(group, 0.08, 0.24, 0.24, 0.94, 2.0, 0.12, P.windowGlass, { castShadow: false });

  // Chimney on the left side of the roof
  addBox(group, 0.4, 1.05, 0.4, -0.66, 2.54, -0.46, P.chimneyStone);
  addBox(group, 0.48, 0.12, 0.48, -0.66, 3.12, -0.46, P.chimneyCap);

  // Front entrance door centered on +Z face with step to entrance anchor
  addBox(group, 0.62, 0.12, 0.28, 0, PLINTH_HEIGHT + 0.06, 1.21, P.plinthStoneCool, {
    castShadow: false,
  });
  addBox(group, 0.56, 0.88, 0.1, 0, PLINTH_HEIGHT + 0.48, 1.08, P.doorWood, { castShadow: false });
  addBox(group, 0.64, 0.1, 0.14, 0, PLINTH_HEIGHT + 0.95, 1.08, P.timberBeam, { castShadow: false });

  // Two flanking front windows
  addFramedWindow(group, -0.74, PLINTH_HEIGHT + 0.64, 1.08, 0.36, 0.36, 'z', 1);
  addFramedWindow(group, 0.74, PLINTH_HEIGHT + 0.64, 1.08, 0.36, 0.36, 'z', 1);

  // Side windows for three-quarter readability
  addFramedWindow(group, -1.17, PLINTH_HEIGHT + 0.64, 0.18, 0.36, 0.36, 'x', -1);
  addFramedWindow(group, 1.17, PLINTH_HEIGHT + 0.64, 0.18, 0.36, 0.36, 'x', 1);

  return finalizeBuilding(group, 3.18);
}

/**
 * 2. Timber-Framed House (`timber_house`) — Building B in reference.
 * Two-story cream plaster with dark brown timber framing, covered front porch with posts,
 * steep layered dark-brown gable roof.
 */
export function buildTimberHouse(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_timber_house';
  addSharedPlinth(group, P.plinthStoneCool);

  // Ground floor walls (slightly recessed from front to leave room for covered porch)
  addBox(group, 2.34, 1.05, 1.88, 0, PLINTH_HEIGHT + 0.525, -0.22, P.plasterCream);
  // Horizontal timber belt between floors
  addBox(group, 2.46, 0.16, 2.02, 0, PLINTH_HEIGHT + 1.12, -0.2, P.timberBeam);

  // Upper story walls
  addBox(group, 2.38, 1.02, 1.94, 0, PLINTH_HEIGHT + 1.71, -0.2, P.plasterWarm);
  // Upper eaves beam
  addBox(group, 2.48, 0.14, 2.04, 0, PLINTH_HEIGHT + 2.28, -0.2, P.timberBeam);

  // Visible dark timber framing posts (front & sides)
  const postXs = [-1.16, -0.44, 0.44, 1.16];
  for (const px of postXs) {
    addBox(group, 0.11, 1.02, 0.11, px, PLINTH_HEIGHT + 1.71, 0.77, P.timberBeam, {
      castShadow: false,
    });
  }
  // Corner posts on ground floor & rear
  for (const px of [-1.15, 1.15]) {
    addBox(group, 0.12, 1.05, 0.12, px, PLINTH_HEIGHT + 0.525, 0.72, P.timberBeam);
    addBox(group, 0.12, 2.15, 0.12, px, PLINTH_HEIGHT + 1.1, -1.14, P.timberBeam);
    // Side mid-post on upper floor
    addBox(group, 0.1, 1.02, 0.11, px * 1.01, PLINTH_HEIGHT + 1.71, -0.2, P.timberBeam, {
      castShadow: false,
    });
  }
  // Upper front cross-rail
  addBox(group, 2.4, 0.09, 0.08, 0, PLINTH_HEIGHT + 1.68, 0.78, P.timberBeam, { castShadow: false });

  // Covered front porch (+Z side, reaching right up to shared entrance anchor)
  addBox(group, 2.36, 0.12, 0.62, 0, PLINTH_HEIGHT + 0.06, 1.02, P.doorWoodDark);
  // Front entrance step aligned with entrance anchor
  addBox(group, 0.72, 0.1, 0.18, 0, PLINTH_HEIGHT + 0.05, 1.32, P.plinthStone, { castShadow: false });
  // Porch posts
  for (const px of [-1.08, -0.44, 0.44, 1.08]) {
    addBox(group, 0.11, 0.92, 0.11, px, PLINTH_HEIGHT + 0.58, 1.24, P.timberBeam);
  }
  // Porch railings (left & right of center entrance)
  addBox(group, 0.62, 0.28, 0.08, -0.76, PLINTH_HEIGHT + 0.28, 1.24, P.doorWood);
  addBox(group, 0.62, 0.28, 0.08, 0.76, PLINTH_HEIGHT + 0.28, 1.24, P.doorWood);
  // Sloped stepped porch roof
  addBox(group, 2.5, 0.14, 0.68, 0, PLINTH_HEIGHT + 1.08, 1.02, P.timberRoofLight);
  addBox(group, 2.44, 0.12, 0.36, 0, PLINTH_HEIGHT + 1.2, 0.88, P.timberRoofMid);

  // Front door & ground-floor windows under porch
  addBox(group, 0.52, 0.86, 0.1, 0, PLINTH_HEIGHT + 0.52, 0.73, P.doorWoodDark, {
    castShadow: false,
  });
  addFramedWindow(group, -0.78, PLINTH_HEIGHT + 0.62, 0.73, 0.3, 0.34, 'z', 1);
  addFramedWindow(group, 0.78, PLINTH_HEIGHT + 0.62, 0.73, 0.3, 0.34, 'z', 1);

  // Upper floor windows (front & sides)
  addFramedWindow(group, -0.78, PLINTH_HEIGHT + 1.72, 0.78, 0.32, 0.36, 'z', 1);
  addFramedWindow(group, 0.78, PLINTH_HEIGHT + 1.72, 0.78, 0.32, 0.36, 'z', 1);
  addFramedWindow(group, -1.19, PLINTH_HEIGHT + 1.72, -0.55, 0.3, 0.34, 'x', -1);
  addFramedWindow(group, 1.19, PLINTH_HEIGHT + 1.72, -0.55, 0.3, 0.34, 'x', 1);

  // Gable wall infill + steep dark-brown layered roof
  addBox(group, 1.9, 0.3, 1.88, 0, 2.72, -0.2, P.plasterCream);
  addBox(group, 1.28, 0.3, 1.88, 0, 3.02, -0.2, P.plasterCream);
  addBox(group, 0.64, 0.28, 1.88, 0, 3.31, -0.2, P.plasterCream);

  const roofLayers: readonly { w: number; h: number; y: number; color: number }[] = [
    { w: 2.68, h: 0.28, y: 2.66, color: P.timberRoofLight },
    { w: 2.2, h: 0.28, y: 2.94, color: P.timberRoofMid },
    { w: 1.68, h: 0.28, y: 3.22, color: P.timberRoofLight },
    { w: 1.14, h: 0.28, y: 3.5, color: P.timberRoofDark },
    { w: 0.6, h: 0.24, y: 3.76, color: P.timberRoofDark },
  ];
  for (const layer of roofLayers) {
    addBox(group, layer.w, layer.h, 2.34, 0, layer.y, -0.18, layer.color, { roughness: 0.88 });
  }

  return finalizeBuilding(group, 3.88);
}

/**
 * 3. Stepped-Gable Townhouse (`stepped_townhouse`) — Building C in reference.
 * Cream facade, twin stepped Dutch-style gables, clean taller vertical emphasis,
 * simple dark-framed windows and wooden door.
 */
export function buildSteppedTownhouse(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_stepped_townhouse';
  addSharedPlinth(group, P.plinthStone);

  // Main two-story cream facade
  addBox(group, 2.36, 2.26, 2.16, 0, PLINTH_HEIGHT + 1.13, -0.02, P.plasterIvory);
  // Subtle stone stringcourses between stories and at cornice
  addBox(group, 2.42, 0.08, 2.22, 0, PLINTH_HEIGHT + 1.14, -0.02, P.gableCoping);
  addBox(group, 2.42, 0.09, 2.22, 0, PLINTH_HEIGHT + 2.26, -0.02, P.gableCoping);

  // Twin stepped gables (left bay centered at x = -0.59, right bay centered at x = +0.59)
  const bayOffsets = [-0.59, 0.59];
  const gableSteps: readonly { w: number; h: number; y: number }[] = [
    { w: 1.14, h: 0.3, y: 2.66 },
    { w: 0.86, h: 0.3, y: 2.96 },
    { w: 0.58, h: 0.3, y: 3.26 },
    { w: 0.32, h: 0.28, y: 3.55 },
  ];

  for (const bx of bayOffsets) {
    for (let i = 0; i < gableSteps.length; i++) {
      const step = gableSteps[i]!;
      // Front stepped parapet wall
      addBox(group, step.w, step.h, 0.2, bx, step.y, 0.98, P.plasterIvory);
      // Light coping cap on each step
      addBox(group, step.w + 0.06, 0.06, 0.24, bx, step.y + step.h / 2 + 0.02, 0.98, P.gableCoping, {
        castShadow: false,
      });
      // Rear stepped parapet wall
      addBox(group, step.w, step.h, 0.2, bx, step.y, -1.02, P.plasterIvory);
      // Warm tan pitched roof mass behind the front stepped gable
      addBox(
        group,
        step.w - 0.08,
        step.h,
        1.84,
        bx,
        step.y - 0.03,
        -0.02,
        i % 2 === 0 ? P.gableRoofLight : P.gableRoofMid,
        { roughness: 0.88 },
      );
    }
  }

  // Front entrance door + stone steps aligned to front entrance anchor
  addBox(group, 0.66, 0.12, 0.28, 0, PLINTH_HEIGHT + 0.06, 1.2, P.gableCoping, {
    castShadow: false,
  });
  addBox(group, 0.52, 0.88, 0.1, 0, PLINTH_HEIGHT + 0.48, 1.07, P.doorWood, { castShadow: false });

  // Clean window grid: 2 flanking ground floor, 2 upper floor, 2 attic gable windows
  addFramedWindow(group, -0.74, PLINTH_HEIGHT + 0.6, 1.07, 0.32, 0.42, 'z', 1);
  addFramedWindow(group, 0.74, PLINTH_HEIGHT + 0.6, 1.07, 0.32, 0.42, 'z', 1);
  addFramedWindow(group, -0.59, PLINTH_HEIGHT + 1.66, 1.07, 0.34, 0.46, 'z', 1);
  addFramedWindow(group, 0.59, PLINTH_HEIGHT + 1.66, 1.07, 0.34, 0.46, 'z', 1);

  // Side windows
  addFramedWindow(group, -1.18, PLINTH_HEIGHT + 0.6, 0.42, 0.32, 0.4, 'x', -1);
  addFramedWindow(group, -1.18, PLINTH_HEIGHT + 1.66, 0.42, 0.32, 0.44, 'x', -1);
  addFramedWindow(group, 1.18, PLINTH_HEIGHT + 0.6, 0.42, 0.32, 0.4, 'x', 1);
  addFramedWindow(group, 1.18, PLINTH_HEIGHT + 1.66, 0.42, 0.32, 0.44, 'x', 1);

  return finalizeBuilding(group, 3.74);
}

/**
 * Tiny 3x5 voxel pixel-font glyph helper (pure BoxGeometry, zero image textures)
 * for the cosmetic storefront "BAKERY" sign on the bakery facade.
 */
const BAKERY_GLYPHS: Readonly<Record<string, readonly string[]>> = {
  B: ['110', '101', '110', '101', '110'],
  A: ['010', '101', '111', '101', '101'],
  K: ['101', '110', '100', '110', '101'],
  E: ['111', '100', '110', '100', '111'],
  R: ['110', '101', '110', '101', '101'],
  Y: ['101', '101', '010', '010', '010'],
};

function addProceduralBakerySign(parent: THREE.Group, y: number, z: number): void {
  const signGroup = new THREE.Group();
  signGroup.name = 'cosmetic_bakery_sign';
  parent.add(signGroup);

  // Wooden signboard frame & warm cream backing mounted flush on facade
  addBox(signGroup, 1.84, 0.42, 0.1, 0, y, z, P.bakerySignWood, { castShadow: false });
  addBox(signGroup, 1.7, 0.3, 0.08, 0, y, z + 0.03, P.bakerySignFace, { castShadow: false });

  // Procedural voxel letters "BAKERY" (pure BoxGeometry)
  const word = 'BAKERY';
  const pixel = 0.044;
  const letterCols = 3;
  const letterGap = 1.5;
  const totalUnits = word.length * letterCols + (word.length - 1) * letterGap;
  const startX = -((totalUnits - 1) * pixel) / 2;
  const topY = y + 2 * pixel;

  for (let li = 0; li < word.length; li++) {
    const ch = word[li]!;
    const rows = BAKERY_GLYPHS[ch];
    if (!rows) continue;
    const baseCol = li * (letterCols + letterGap);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]!;
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '1') {
          addBox(
            signGroup,
            pixel * 0.96,
            pixel * 0.96,
            0.04,
            startX + (baseCol + c) * pixel,
            topY - r * pixel,
            z + 0.075,
            P.bakerySignText,
            { castShadow: false },
          );
        }
      }
    }
  }
}

/**
 * 4. Bakery Storefront (`bakery_shop`) — Building D in reference.
 * Warm tan walls, low flat roof with parapet, red-and-white striped awning,
 * separate cosmetic procedural "BAKERY" facade sign, shop windows, distinct from vertex badge.
 */
export function buildBakeryShop(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_bakery_shop';
  addSharedPlinth(group, P.plinthStone);

  // Warm tan storefront block
  addBox(group, 2.38, 1.88, 2.18, 0, PLINTH_HEIGHT + 0.94, -0.04, P.plasterTan);
  // Subtle lower dado trim
  addBox(group, 2.42, 0.14, 2.22, 0, PLINTH_HEIGHT + 0.07, -0.04, P.plasterTanDark);

  // Flat roof parapet walls (4 sides around recessed roof deck)
  const parapetY = PLINTH_HEIGHT + 1.98;
  addBox(group, 2.48, 0.22, 0.16, 0, parapetY, 1.0, P.plasterTanDark);
  addBox(group, 2.48, 0.22, 0.16, 0, parapetY, -1.08, P.plasterTanDark);
  addBox(group, 0.16, 0.22, 2.08, -1.16, parapetY, -0.04, P.plasterTanDark);
  addBox(group, 0.16, 0.22, 2.08, 1.16, parapetY, -0.04, P.plasterTanDark);
  // Recessed flat roof deck
  addBox(group, 2.18, 0.08, 1.94, 0, PLINTH_HEIGHT + 1.89, -0.04, P.brickRoofDeck);

  // Striped red-and-white awning across the front (+Z)
  const stripeCount = 9;
  const awningWidth = 2.16;
  const stripeW = awningWidth / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -awningWidth / 2 + stripeW * (i + 0.5);
    const color = i % 2 === 0 ? P.bakeryAwningRed : P.bakeryAwningWhite;
    // Upper awning tier
    addBox(group, stripeW, 0.14, 0.24, sx, PLINTH_HEIGHT + 1.24, 1.13, color);
    // Lower sloped awning tier (stays strictly inside shared 1.4 half-footprint)
    addBox(group, stripeW, 0.16, 0.24, sx, PLINTH_HEIGHT + 1.12, 1.26, color);
  }

  // Separate cosmetic "BAKERY" facade signboard above the awning
  addProceduralBakerySign(group, PLINTH_HEIGHT + 1.62, 1.06);

  // Storefront entrance door (centered on entrance anchor) + wide display windows
  addBox(group, 0.58, 0.96, 0.1, 0, PLINTH_HEIGHT + 0.48, 1.06, P.doorWood, { castShadow: false });
  addBox(group, 0.36, 0.42, 0.06, 0, PLINTH_HEIGHT + 0.66, 1.1, P.windowGlass, {
    castShadow: false,
  });
  addFramedWindow(group, -0.74, PLINTH_HEIGHT + 0.56, 1.06, 0.58, 0.52, 'z', 1, P.bakerySignWood);
  addFramedWindow(group, 0.74, PLINTH_HEIGHT + 0.56, 1.06, 0.58, 0.52, 'z', 1, P.bakerySignWood);

  // Side shop windows (no duplicated vertex label on sides!)
  addFramedWindow(group, -1.19, PLINTH_HEIGHT + 0.78, 0.18, 0.48, 0.46, 'x', -1);
  addFramedWindow(group, 1.19, PLINTH_HEIGHT + 0.78, 0.18, 0.48, 0.46, 'x', 1);

  return finalizeBuilding(group, parapetY + 0.12);
}

/**
 * 5. Red-Brick Apartment (`brick_apartment`) — Right-side multi-story building in reference.
 * Three-story rectangular warm red-brick facade, regular 3x3 window grid, flat roof with
 * stone parapet, rooftop water tank, and small stairwell/vent bulkhead.
 */
export function buildBrickApartment(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_brick_apartment';
  addSharedPlinth(group, P.plinthStoneCool);

  // Three-story rectangular brick mass
  const bodyH = 3.18;
  addBox(group, 2.38, bodyH, 2.18, 0, PLINTH_HEIGHT + bodyH / 2, -0.02, P.brickMain);

  // Subtle horizontal brick/stone floor bands
  addBox(group, 2.44, 0.1, 2.24, 0, PLINTH_HEIGHT + 1.08, -0.02, P.brickTrim);
  addBox(group, 2.44, 0.1, 2.24, 0, PLINTH_HEIGHT + 2.14, -0.02, P.brickTrim);

  // Crisp light-stone rooftop cornice & parapet
  const parapetY = PLINTH_HEIGHT + bodyH + 0.14;
  addBox(group, 2.52, 0.12, 2.32, 0, PLINTH_HEIGHT + bodyH + 0.04, -0.02, P.brickParapet);
  addBox(group, 2.46, 0.18, 0.16, 0, parapetY + 0.04, 1.02, P.brickParapet);
  addBox(group, 2.46, 0.18, 0.16, 0, parapetY + 0.04, -1.06, P.brickParapet);
  addBox(group, 0.16, 0.18, 2.08, -1.15, parapetY + 0.04, -0.02, P.brickParapet);
  addBox(group, 0.16, 0.18, 2.08, 1.15, parapetY + 0.04, -0.02, P.brickParapet);
  // Recessed flat roof surface
  addBox(group, 2.16, 0.08, 1.94, 0, PLINTH_HEIGHT + bodyH + 0.02, -0.02, P.brickRoofDeck);

  // Rooftop water tank (back-left) built from stacked voxel boxes
  const roofDeckY = PLINTH_HEIGHT + bodyH + 0.06;
  for (const [lx, lz] of [
    [-0.72, -0.48],
    [-0.44, -0.48],
    [-0.72, -0.2],
    [-0.44, -0.2],
  ] as const) {
    addBox(group, 0.08, 0.24, 0.08, lx, roofDeckY + 0.12, lz, P.waterTankBand);
  }
  addBox(group, 0.48, 0.52, 0.48, -0.58, roofDeckY + 0.5, -0.34, P.waterTankBody);
  addBox(group, 0.52, 0.07, 0.52, -0.58, roofDeckY + 0.36, -0.34, P.waterTankBand);
  addBox(group, 0.52, 0.07, 0.52, -0.58, roofDeckY + 0.62, -0.34, P.waterTankBand);
  addBox(group, 0.36, 0.12, 0.36, -0.58, roofDeckY + 0.82, -0.34, P.waterTankBand);

  // Rooftop bulkhead / stairwell structure (back-right)
  addBox(group, 0.46, 0.48, 0.44, 0.62, roofDeckY + 0.24, -0.36, P.waterTankBody);
  addBox(group, 0.5, 0.08, 0.48, 0.62, roofDeckY + 0.51, -0.36, P.brickParapet);
  addBox(group, 0.28, 0.22, 0.06, 0.62, roofDeckY + 0.28, -0.13, P.rooftopVent, {
    castShadow: false,
  });

  // Stone-framed front entrance doorway + steps aligned to entrance anchor
  addBox(group, 0.72, 0.12, 0.28, 0, PLINTH_HEIGHT + 0.06, 1.2, P.brickParapet, {
    castShadow: false,
  });
  addBox(group, 0.68, 0.92, 0.12, 0, PLINTH_HEIGHT + 0.48, 1.09, P.brickParapet, {
    castShadow: false,
  });
  addBox(group, 0.48, 0.8, 0.12, 0, PLINTH_HEIGHT + 0.42, 1.12, P.doorWoodDark, {
    castShadow: false,
  });

  // Regular 3x3 window grid on front facade (skipping bottom-center door)
  const floorYs = [PLINTH_HEIGHT + 0.56, PLINTH_HEIGHT + 1.62, PLINTH_HEIGHT + 2.66];
  const colXs = [-0.74, 0, 0.74];
  for (let f = 0; f < floorYs.length; f++) {
    for (const cx of colXs) {
      if (f === 0 && cx === 0) continue;
      addFramedWindow(group, cx, floorYs[f]!, 1.08, 0.34, 0.44, 'z', 1, P.brickParapet);
    }
  }

  // Regular 2x3 window grid on left and right side facades
  const sideZs = [-0.46, 0.42];
  for (const fy of floorYs) {
    for (const sz of sideZs) {
      addFramedWindow(group, -1.19, fy, sz, 0.34, 0.44, 'x', -1, P.brickParapet);
      addFramedWindow(group, 1.19, fy, sz, 0.34, 0.44, 'x', 1, P.brickParapet);
    }
  }

  return finalizeBuilding(group, roofDeckY + 0.9);
}

/**
 * 6. Civic Clock Hall (`clock_hall`) — Building F in reference.
 * Compact public building with warm cream & orange walls, symmetrical wings,
 * columned entrance portico with steps, and central clock tower/gable with voxel clock face.
 */
export function buildClockHall(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_clock_hall';
  addSharedPlinth(group, P.plinthStone);

  // Main symmetrical civic hall wings
  addBox(group, 2.4, 1.46, 1.9, 0, PLINTH_HEIGHT + 0.73, -0.1, P.civicWall);
  // Crisp cream/stone cornice & parapet around wings
  addBox(group, 2.5, 0.14, 2.02, 0, PLINTH_HEIGHT + 1.5, -0.1, P.civicStone);
  addBox(group, 2.42, 0.12, 1.94, 0, PLINTH_HEIGHT + 1.62, -0.1, P.civicWallShade);
  addBox(group, 2.48, 0.08, 2.0, 0, PLINTH_HEIGHT + 1.71, -0.1, P.civicStone);

  // Front civic entrance portico (+Z center)
  addBox(group, 1.06, 0.14, 0.46, 0, PLINTH_HEIGHT + 0.07, 1.04, P.civicStone);
  addBox(group, 0.86, 0.08, 0.22, 0, PLINTH_HEIGHT + 0.04, 1.3, P.plinthStoneCool, {
    castShadow: false,
  });
  // Two front stone columns
  addBox(group, 0.16, 1.12, 0.16, -0.4, PLINTH_HEIGHT + 0.7, 1.14, P.civicStone);
  addBox(group, 0.16, 1.12, 0.16, 0.4, PLINTH_HEIGHT + 0.7, 1.14, P.civicStone);
  // Portico entablature & stepped pediment
  addBox(group, 1.18, 0.2, 0.56, 0, PLINTH_HEIGHT + 1.36, 1.02, P.civicStone);
  addBox(group, 0.88, 0.14, 0.44, 0, PLINTH_HEIGHT + 1.53, 1.02, P.civicStone);

  // Double civic wooden doors inside portico
  addBox(group, 0.54, 0.94, 0.1, 0, PLINTH_HEIGHT + 0.56, 0.86, P.doorWoodDark, {
    castShadow: false,
  });

  // Flanking wing windows (front & sides)
  addFramedWindow(group, -0.84, PLINTH_HEIGHT + 0.76, 0.86, 0.36, 0.52, 'z', 1, P.civicStone);
  addFramedWindow(group, 0.84, PLINTH_HEIGHT + 0.76, 0.86, 0.36, 0.52, 'z', 1, P.civicStone);
  addFramedWindow(group, -1.2, PLINTH_HEIGHT + 0.76, -0.1, 0.42, 0.52, 'x', -1, P.civicStone);
  addFramedWindow(group, 1.2, PLINTH_HEIGHT + 0.76, -0.1, 0.42, 0.52, 'x', 1, P.civicStone);

  // Central clock tower rising above the civic roofline
  const towerBaseY = PLINTH_HEIGHT + 1.72;
  addBox(group, 1.04, 1.02, 1.04, 0, towerBaseY + 0.51, -0.02, P.civicWall);
  addBox(group, 1.16, 0.14, 1.16, 0, towerBaseY + 1.06, -0.02, P.civicStone);
  addBox(group, 0.82, 0.16, 0.82, 0, towerBaseY + 1.21, -0.02, P.civicWallShade);

  // Procedural voxel clock face on the front (+Z) of the clock tower
  const clockY = towerBaseY + 0.54;
  const clockZ = 0.52;
  addBox(group, 0.62, 0.62, 0.08, 0, clockY, clockZ, P.civicClockRim, { castShadow: false });
  addBox(group, 0.5, 0.5, 0.08, 0, clockY, clockZ + 0.02, P.civicClockFace, { castShadow: false });
  // Clock hands (12 o'clock minute hand + 3 o'clock hour hand)
  addBox(group, 0.05, 0.2, 0.04, 0, clockY + 0.08, clockZ + 0.06, P.civicClockRim, {
    castShadow: false,
  });
  addBox(group, 0.15, 0.05, 0.04, 0.06, clockY, clockZ + 0.06, P.civicClockRim, {
    castShadow: false,
  });

  // Neutral architectural rooftop finial / mast (not teal, so never confused with Completed state)
  addBox(group, 0.08, 0.34, 0.08, 0, towerBaseY + 1.46, -0.02, P.civicFinial);
  addBox(group, 0.16, 0.1, 0.16, 0, towerBaseY + 1.32, -0.02, P.civicStone);

  return finalizeBuilding(group, towerBaseY + 1.65);
}
