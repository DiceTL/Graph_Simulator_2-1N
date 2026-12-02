import * as THREE from 'three';
import { RENDERER_PALETTE } from '../config.ts';
import {
  SHARED_BUILDING_FOOTPRINT,
  SHARED_ENTRANCE_ANCHOR,
  type BuildingBuildResult,
} from './types.ts';
import {
  addBox,
  addFramedWindow,
  addRecessedDoor,
  createBatchedOutlineSegments,
  createOutlineCollector,
} from './voxelPrimitives.ts';

const P = RENDERER_PALETTE;
const PLINTH_HEIGHT = 0.22;

function addSharedPlinth(
  group: THREE.Group,
  outlines: number[],
  color: number = P.plinthStone,
): void {
  addBox(
    group,
    SHARED_BUILDING_FOOTPRINT.width,
    PLINTH_HEIGHT,
    SHARED_BUILDING_FOOTPRINT.depth,
    0,
    PLINTH_HEIGHT / 2,
    0,
    color,
    { name: 'foundation_plinth', roughness: 0.9, outline: true, outlineCollector: outlines },
  );
}

function finalizeBuilding(
  group: THREE.Group,
  roofTopY: number,
  outlines: number[],
): BuildingBuildResult {
  const outlineSegments = createBatchedOutlineSegments(outlines, 'building_outlines');
  if (outlineSegments) {
    group.add(outlineSegments);
  }
  return {
    group,
    roofTopY,
    footprint: SHARED_BUILDING_FOOTPRINT,
    entranceAnchor: SHARED_ENTRANCE_ANCHOR,
  };
}

/** Add four vertical corner pilasters/quoins around a rectangular building core. */
function addCornerPilasters(
  group: THREE.Group,
  halfX: number,
  halfZ: number,
  centerZ: number,
  bottomY: number,
  height: number,
  thickness: number,
  color: number,
): void {
  const cy = bottomY + height / 2;
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      addBox(
        group,
        thickness,
        height,
        thickness,
        sx * halfX,
        cy,
        centerZ + sz * halfZ,
        color,
        { castShadow: false },
      );
    }
  }
}

/**
 * 1. Terracotta Cottage (`cottage_terracotta`) — Building A in reference.
 * Multi-box warm plaster walls with corner quoins, 6-layer stepped voxel terracotta roof,
 * right-slope dormer, left-rear stone chimney, and full 360° framed windows & doors.
 */
export function buildTerracottaCottage(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_cottage_terracotta';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Main cottage plaster body (x: [-1.28, 1.28], z: [-1.22, 1.18])
  const bodyW = 2.56;
  const bodyH = 1.22;
  const bodyD = 2.4;
  const bodyZ = -0.02;
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.plasterWarm, {
    outline: true,
    outlineCollector: outlines,
  });

  // Base stone molding, corner timber pilasters, and eaves trim
  addBox(group, bodyW + 0.08, 0.1, bodyD + 0.08, 0, PLINTH_HEIGHT + 0.05, bodyZ, P.timberBeam);
  addBox(group, bodyW + 0.1, 0.1, bodyD + 0.1, 0, PLINTH_HEIGHT + bodyH + 0.02, bodyZ, P.timberBeam);
  addCornerPilasters(group, bodyW / 2 - 0.02, bodyD / 2 - 0.02, bodyZ, PLINTH_HEIGHT + 0.1, bodyH - 0.1, 0.12, P.plasterTanDark);

  // Stepped gable wall infill on front (+Z) & back (-Z) (unoutlined internal infill)
  addBox(group, 2.22, 0.32, bodyD - 0.04, 0, PLINTH_HEIGHT + 1.38, bodyZ, P.plasterCream);
  addBox(group, 1.66, 0.32, bodyD - 0.04, 0, PLINTH_HEIGHT + 1.7, bodyZ, P.plasterCream);
  addBox(group, 1.1, 0.32, bodyD - 0.04, 0, PLINTH_HEIGHT + 2.02, bodyZ, P.plasterCream);
  addBox(group, 0.56, 0.28, bodyD - 0.04, 0, PLINTH_HEIGHT + 2.32, bodyZ, P.plasterCream);

  // 6-layer stepped terracotta pitched roof with eaves overhang (z: [-1.39, 1.35])
  const roofLayers: readonly { w: number; h: number; y: number; color: number; outline: boolean }[] = [
    { w: 2.92, h: 0.26, y: PLINTH_HEIGHT + 1.36, color: P.terracottaLight, outline: true },
    { w: 2.48, h: 0.26, y: PLINTH_HEIGHT + 1.62, color: P.terracottaMid, outline: true },
    { w: 2.02, h: 0.26, y: PLINTH_HEIGHT + 1.88, color: P.terracottaLight, outline: true },
    { w: 1.54, h: 0.26, y: PLINTH_HEIGHT + 2.14, color: P.terracottaDark, outline: true },
    { w: 1.06, h: 0.26, y: PLINTH_HEIGHT + 2.4, color: P.terracottaMid, outline: true },
    { w: 0.58, h: 0.24, y: PLINTH_HEIGHT + 2.64, color: P.terracottaDeep, outline: true },
  ];
  for (const layer of roofLayers) {
    addBox(group, layer.w, layer.h, 2.74, 0, layer.y, bodyZ, layer.color, {
      roughness: 0.88,
      outline: layer.outline,
      outlineCollector: outlines,
    });
  }
  // Roof ridge cap beam
  addBox(group, 0.24, 0.14, 2.8, 0, PLINTH_HEIGHT + 2.82, bodyZ, P.terracottaDeep, {
    outline: true,
    outlineCollector: outlines,
  });

  // Right-slope pitched dormer matching reference silhouette
  const dormerX = 0.78;
  const dormerZ = 0.16;
  addBox(group, 0.58, 0.48, 0.62, dormerX, PLINTH_HEIGHT + 1.92, dormerZ, P.plasterWarm, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.7, 0.16, 0.74, dormerX, PLINTH_HEIGHT + 2.24, dormerZ, P.terracottaDark, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.44, 0.14, 0.7, dormerX, PLINTH_HEIGHT + 2.38, dormerZ, P.terracottaDeep, {
    outline: true,
    outlineCollector: outlines,
  });
  addFramedWindow(group, dormerX + 0.29, PLINTH_HEIGHT + 1.9, dormerZ, 0.26, 0.26, 'x', 1, {
    mullion: false,
    sillColor: P.timberBeam,
  });

  // Stone chimney shaft + stepped collar + cap on left-rear roof slope
  const chimX = -0.68;
  const chimZ = -0.56;
  addBox(group, 0.44, 1.18, 0.44, chimX, PLINTH_HEIGHT + 2.46, chimZ, P.chimneyStone, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.52, 0.12, 0.52, chimX, PLINTH_HEIGHT + 3.08, chimZ, P.chimneyCap, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.34, 0.1, 0.34, chimX, PLINTH_HEIGHT + 3.18, chimZ, P.chimneyStone);

  // Front (+Z) entrance steps, recessed teal cottage door, flanking windows + flower boxes, attic window
  addBox(group, 0.76, 0.12, 0.32, 0, PLINTH_HEIGHT + 0.06, 1.32, P.plinthStoneCool, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.1, 1.18, 0.54, 0.88, 1, {
    doorColor: P.cottageDoorTeal,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, -0.82, PLINTH_HEIGHT + 0.66, 1.18, 0.38, 0.38, 'z', 1, {
    sillColor: P.timberBeam,
    flowerBox: true,
  });
  addFramedWindow(group, 0.82, PLINTH_HEIGHT + 0.66, 1.18, 0.38, 0.38, 'z', 1, {
    sillColor: P.timberBeam,
    flowerBox: true,
  });
  addFramedWindow(group, 0, PLINTH_HEIGHT + 1.68, 1.16, 0.34, 0.34, 'z', 1, {
    sillColor: P.timberBeam,
  });

  // Back (-Z) facade: rear stoop, cottage windows, and attic gable window for 360° coherence
  addBox(group, 0.64, 0.1, 0.24, -0.58, PLINTH_HEIGHT + 0.05, -1.34, P.plinthStoneCool, {
    castShadow: false,
  });
  addRecessedDoor(group, -0.58, PLINTH_HEIGHT + 0.08, -1.22, 0.46, 0.82, -1, {
    doorColor: P.doorWood,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, 0.58, PLINTH_HEIGHT + 0.66, -1.22, 0.42, 0.38, 'z', -1, {
    sillColor: P.timberBeam,
    flowerBox: true,
  });
  addFramedWindow(group, 0, PLINTH_HEIGHT + 1.68, -1.2, 0.34, 0.34, 'z', -1, {
    sillColor: P.timberBeam,
  });

  // Left (-X) & Right (+X) side facades: 2 framed windows per side
  for (const sz of [-0.54, 0.48]) {
    addFramedWindow(group, -1.28, PLINTH_HEIGHT + 0.66, sz, 0.38, 0.38, 'x', -1, {
      sillColor: P.timberBeam,
    });
    addFramedWindow(group, 1.28, PLINTH_HEIGHT + 0.66, sz, 0.38, 0.38, 'x', 1, {
      sillColor: P.timberBeam,
    });
  }

  return finalizeBuilding(group, PLINTH_HEIGHT + 3.24, outlines);
}

/**
 * 2. Timber-Framed House (`timber_house`) — Building B in reference.
 * Two-story cream plaster with 4-sided dark timber framing beams, covered front porch with
 * posts & balusters, steep 6-layer dark-brown gable roof, and full 360° windows.
 */
export function buildTimberHouse(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_timber_house';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStoneCool);

  // Ground floor body recessed back to leave room for the covered front porch (z: [-1.26, 0.78])
  const gW = 2.52;
  const gH = 1.08;
  const gD = 2.04;
  const gZ = -0.24;
  addBox(group, gW, gH, gD, 0, PLINTH_HEIGHT + gH / 2, gZ, P.plasterCream, {
    outline: true,
    outlineCollector: outlines,
  });

  // Heavy overhanging timber belt course between 1st and 2nd stories
  const beltY = PLINTH_HEIGHT + gH + 0.08;
  addBox(group, gW + 0.16, 0.16, gD + 0.16, 0, beltY, gZ, P.timberBeam, {
    outline: true,
    outlineCollector: outlines,
  });

  // Slightly jetted upper story (z: [-1.3, 0.82])
  const uW = 2.58;
  const uH = 1.08;
  const uD = 2.12;
  const uBaseY = beltY + 0.08;
  addBox(group, uW, uH, uD, 0, uBaseY + uH / 2, gZ, P.plasterWarm, {
    outline: true,
    outlineCollector: outlines,
  });
  // Upper eaves timber beam
  const eavesY = uBaseY + uH + 0.07;
  addBox(group, uW + 0.14, 0.14, uD + 0.14, 0, eavesY, gZ, P.timberBeam, {
    outline: true,
    outlineCollector: outlines,
  });

  // Timber framing posts & horizontal rails on ALL 4 facades (front, back, left, right)
  const frontUpperZ = gZ + uD / 2 + 0.01;
  const backUpperZ = gZ - uD / 2 - 0.01;
  for (const px of [-1.26, -0.44, 0.44, 1.26]) {
    // Upper front & back vertical studs
    addBox(group, 0.11, uH, 0.09, px, uBaseY + uH / 2, frontUpperZ, P.timberBeam, { castShadow: false });
    addBox(group, 0.11, uH, 0.09, px, uBaseY + uH / 2, backUpperZ, P.timberBeam, { castShadow: false });
  }
  // Upper front & back horizontal mid-rails
  addBox(group, uW + 0.04, 0.09, 0.08, 0, uBaseY + uH * 0.48, frontUpperZ, P.timberBeam, { castShadow: false });
  addBox(group, uW + 0.04, 0.09, 0.08, 0, uBaseY + uH * 0.48, backUpperZ, P.timberBeam, { castShadow: false });

  // Ground-floor corner posts & side timber studs
  for (const px of [-1.24, 1.24]) {
    addBox(group, 0.12, gH, 0.12, px, PLINTH_HEIGHT + gH / 2, gZ + gD / 2, P.timberBeam);
    addBox(group, 0.12, gH, 0.12, px, PLINTH_HEIGHT + gH / 2, gZ - gD / 2, P.timberBeam);
    // Side intermediate timber studs (ground + upper)
    for (const sz of [-0.62, 0.14]) {
      addBox(group, 0.09, gH, 0.1, px * 1.01, PLINTH_HEIGHT + gH / 2, sz, P.timberBeam, { castShadow: false });
      addBox(group, 0.09, uH, 0.1, px * 1.04, uBaseY + uH / 2, sz, P.timberBeam, { castShadow: false });
    }
    // Side mid-rail on upper floor
    addBox(group, 0.08, 0.09, uD + 0.02, px * 1.04, uBaseY + uH * 0.48, gZ, P.timberBeam, { castShadow: false });
  }

  // Covered front porch (+Z side, reaching to z = +1.48)
  addBox(group, 2.54, 0.14, 0.66, 0, PLINTH_HEIGHT + 0.07, 1.11, P.doorWoodDark, {
    outline: true,
    outlineCollector: outlines,
  });
  // Stone entrance step flush with entrance anchor
  addBox(group, 0.82, 0.1, 0.2, 0, PLINTH_HEIGHT + 0.05, 1.38, P.plinthStone, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  // 4 square porch posts
  for (const px of [-1.18, -0.46, 0.46, 1.18]) {
    addBox(group, 0.11, 0.96, 0.11, px, PLINTH_HEIGHT + 0.62, 1.36, P.timberBeam, {
      outline: true,
      outlineCollector: outlines,
    });
  }
  // Porch top/bottom railings & vertical balusters (left & right of entrance)
  for (const side of [-1, 1] as const) {
    const railX = side * 0.82;
    addBox(group, 0.66, 0.06, 0.08, railX, PLINTH_HEIGHT + 0.44, 1.36, P.doorWood, { castShadow: false });
    addBox(group, 0.66, 0.06, 0.08, railX, PLINTH_HEIGHT + 0.18, 1.36, P.doorWood, { castShadow: false });
    for (const bx of [-0.2, 0, 0.2]) {
      addBox(group, 0.05, 0.24, 0.05, railX + bx, PLINTH_HEIGHT + 0.31, 1.36, P.doorWood, { castShadow: false });
    }
    // Side porch railing return
    addBox(group, 0.07, 0.28, 0.52, side * 1.18, PLINTH_HEIGHT + 0.3, 1.06, P.doorWood, { castShadow: false });
  }
  // 2-tier sloped dark-timber porch roof
  addBox(group, 2.74, 0.14, 0.72, 0, PLINTH_HEIGHT + 1.12, 1.12, P.timberRoofLight, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 2.66, 0.12, 0.38, 0, PLINTH_HEIGHT + 1.24, 0.96, P.timberRoofMid, {
    outline: true,
    outlineCollector: outlines,
  });

  // Front (+Z) recessed door & windows (ground + upper)
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.12, 0.78, 0.54, 0.86, 1, {
    doorColor: P.doorWoodDark,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, -0.84, PLINTH_HEIGHT + 0.64, 0.78, 0.34, 0.36, 'z', 1, P.timberBeam);
  addFramedWindow(group, 0.84, PLINTH_HEIGHT + 0.64, 0.78, 0.34, 0.36, 'z', 1, P.timberBeam);
  addFramedWindow(group, -0.84, uBaseY + 0.56, frontUpperZ, 0.36, 0.4, 'z', 1, P.timberBeam);
  addFramedWindow(group, 0.84, uBaseY + 0.56, frontUpperZ, 0.36, 0.4, 'z', 1, P.timberBeam);

  // Back (-Z) facade: rear door, ground windows, and upper windows
  addBox(group, 0.64, 0.1, 0.22, 0, PLINTH_HEIGHT + 0.05, -1.36, P.plinthStone, { castShadow: false });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.08, -1.26, 0.48, 0.84, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, -0.82, PLINTH_HEIGHT + 0.64, -1.26, 0.34, 0.36, 'z', -1, P.timberBeam);
  addFramedWindow(group, 0.82, PLINTH_HEIGHT + 0.64, -1.26, 0.34, 0.36, 'z', -1, P.timberBeam);
  addFramedWindow(group, -0.84, uBaseY + 0.56, backUpperZ, 0.36, 0.4, 'z', -1, P.timberBeam);
  addFramedWindow(group, 0.84, uBaseY + 0.56, backUpperZ, 0.36, 0.4, 'z', -1, P.timberBeam);

  // Left (-X) & Right (+X) side windows (2 ground + 2 upper per side)
  for (const sz of [-0.72, 0.22]) {
    addFramedWindow(group, -gW / 2, PLINTH_HEIGHT + 0.64, sz, 0.32, 0.36, 'x', -1, P.timberBeam);
    addFramedWindow(group, gW / 2, PLINTH_HEIGHT + 0.64, sz, 0.32, 0.36, 'x', 1, P.timberBeam);
    addFramedWindow(group, -uW / 2, uBaseY + 0.56, sz, 0.34, 0.38, 'x', -1, P.timberBeam);
    addFramedWindow(group, uW / 2, uBaseY + 0.56, sz, 0.34, 0.38, 'x', 1, P.timberBeam);
  }

  // Stepped plaster gable walls (front & back) + gable attic windows
  const roofStartY = eavesY + 0.07;
  addBox(group, 2.2, 0.3, uD - 0.06, 0, roofStartY + 0.15, gZ, P.plasterCream);
  addBox(group, 1.62, 0.3, uD - 0.06, 0, roofStartY + 0.45, gZ, P.plasterCream);
  addBox(group, 1.04, 0.3, uD - 0.06, 0, roofStartY + 0.75, gZ, P.plasterCream);
  addBox(group, 0.48, 0.24, uD - 0.06, 0, roofStartY + 1.02, gZ, P.plasterCream);
  addFramedWindow(group, 0, roofStartY + 0.36, gZ + uD / 2 - 0.02, 0.34, 0.34, 'z', 1, {
    sillColor: P.timberBeam,
    mullion: false,
  });
  addFramedWindow(group, 0, roofStartY + 0.36, gZ - uD / 2 + 0.02, 0.34, 0.34, 'z', -1, {
    sillColor: P.timberBeam,
    mullion: false,
  });

  // 6-layer steep dark-brown voxel gable roof with overhang (z: [-1.48, 1.02])
  const roofLayers: readonly { w: number; h: number; y: number; color: number }[] = [
    { w: 2.94, h: 0.25, y: roofStartY + 0.12, color: P.timberRoofLight },
    { w: 2.48, h: 0.25, y: roofStartY + 0.37, color: P.timberRoofMid },
    { w: 2.0, h: 0.25, y: roofStartY + 0.62, color: P.timberRoofLight },
    { w: 1.5, h: 0.25, y: roofStartY + 0.87, color: P.timberRoofDark },
    { w: 1.0, h: 0.24, y: roofStartY + 1.11, color: P.timberRoofMid },
    { w: 0.52, h: 0.22, y: roofStartY + 1.34, color: P.timberRoofDark },
  ];
  for (const layer of roofLayers) {
    addBox(group, layer.w, layer.h, 2.5, 0, layer.y, gZ, layer.color, {
      roughness: 0.88,
      outline: true,
      outlineCollector: outlines,
    });
  }
  // Ridge cap
  addBox(group, 0.22, 0.12, 2.5, 0, roofStartY + 1.5, gZ, P.timberRoofDark, {
    outline: true,
    outlineCollector: outlines,
  });

  return finalizeBuilding(group, roofStartY + 1.58, outlines);
}

/**
 * 3. Stepped-Gable Townhouse (`stepped_townhouse`) — Building C in reference.
 * Tall two-story cream facade split into twin bays, crisp stepped multi-box Dutch gables on
 * both front and back with stone coping, pitched tan roofs, and tall recessed windows on all 4 sides.
 */
export function buildSteppedTownhouse(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_stepped_townhouse';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Two-story ivory facade mass (x: [-1.29, 1.29], z: [-1.18, 1.14])
  const bodyW = 2.58;
  const bodyH = 2.38;
  const bodyD = 2.32;
  const bodyZ = -0.02;
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.plasterIvory, {
    outline: true,
    outlineCollector: outlines,
  });

  // Stone base plinth molding, mid-floor stringcourse, cornice, and bay pilasters
  addBox(group, bodyW + 0.08, 0.09, bodyD + 0.08, 0, PLINTH_HEIGHT + 1.2, bodyZ, P.gableCoping, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, bodyW + 0.1, 0.1, bodyD + 0.1, 0, PLINTH_HEIGHT + bodyH, bodyZ, P.gableCoping, {
    outline: true,
    outlineCollector: outlines,
  });
  addCornerPilasters(group, bodyW / 2 - 0.02, bodyD / 2 - 0.02, bodyZ, PLINTH_HEIGHT, bodyH, 0.12, P.gableCoping);
  // Central bay divider pilaster (front & back)
  addBox(group, 0.12, bodyH, 0.08, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ + bodyD / 2 + 0.01, P.gableCoping, { castShadow: false });
  addBox(group, 0.12, bodyH, 0.08, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ - bodyD / 2 - 0.01, P.gableCoping, { castShadow: false });

  // Twin stepped gables on BOTH front (+Z) and back (-Z) with coping caps + pitched tan roofs
  const bayOffsets = [-0.64, 0.64];
  const gableStartY = PLINTH_HEIGHT + bodyH + 0.05;
  const gableSteps: readonly { w: number; h: number; y: number }[] = [
    { w: 1.24, h: 0.3, y: gableStartY + 0.15 },
    { w: 0.94, h: 0.3, y: gableStartY + 0.45 },
    { w: 0.64, h: 0.3, y: gableStartY + 0.75 },
    { w: 0.34, h: 0.28, y: gableStartY + 1.04 },
  ];

  const frontParapetZ = bodyZ + bodyD / 2 - 0.1;
  const backParapetZ = bodyZ - bodyD / 2 + 0.1;

  for (const bx of bayOffsets) {
    for (let i = 0; i < gableSteps.length; i++) {
      const step = gableSteps[i]!;
      // Front stepped parapet wall + overhanging stone coping
      addBox(group, step.w, step.h, 0.22, bx, step.y, frontParapetZ, P.plasterIvory, {
        outline: true,
        outlineCollector: outlines,
      });
      addBox(group, step.w + 0.06, 0.06, 0.26, bx, step.y + step.h / 2 + 0.03, frontParapetZ, P.gableCoping, {
        castShadow: false,
      });
      // Back stepped parapet wall + overhanging stone coping
      addBox(group, step.w, step.h, 0.22, bx, step.y, backParapetZ, P.plasterIvory, {
        outline: true,
        outlineCollector: outlines,
      });
      addBox(group, step.w + 0.06, 0.06, 0.26, bx, step.y + step.h / 2 + 0.03, backParapetZ, P.gableCoping, {
        castShadow: false,
      });
      // Stepped warm-tan pitched roof between the front and back gables
      addBox(
        group,
        step.w - 0.08,
        step.h,
        bodyD - 0.44,
        bx,
        step.y - 0.03,
        bodyZ,
        i % 2 === 0 ? P.gableRoofLight : P.gableRoofMid,
        { roughness: 0.88, outline: true, outlineCollector: outlines },
      );
    }
    // Small attic gable windows on front & back
    addFramedWindow(group, bx, gableStartY + 0.32, frontParapetZ + 0.11, 0.26, 0.3, 'z', 1, {
      mullion: false,
      sillColor: P.gableCoping,
    });
    addFramedWindow(group, bx, gableStartY + 0.32, backParapetZ - 0.11, 0.26, 0.3, 'z', -1, {
      mullion: false,
      sillColor: P.gableCoping,
    });
  }

  // Front (+Z) entrance steps, recessed door, and tall framed windows
  addBox(group, 0.78, 0.14, 0.34, 0, PLINTH_HEIGHT + 0.07, 1.29, P.gableCoping, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.12, bodyZ + bodyD / 2, 0.54, 0.9, 1, {
    doorColor: P.doorWood,
    frameColor: P.gableCoping,
  });
  addFramedWindow(group, -0.78, PLINTH_HEIGHT + 0.64, bodyZ + bodyD / 2, 0.36, 0.48, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.78, PLINTH_HEIGHT + 0.64, bodyZ + bodyD / 2, 0.36, 0.48, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, -0.64, PLINTH_HEIGHT + 1.76, bodyZ + bodyD / 2, 0.4, 0.52, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.64, PLINTH_HEIGHT + 1.76, bodyZ + bodyD / 2, 0.4, 0.52, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });

  // Back (-Z) facade: rear stoop, door, and symmetrical 2-story windows
  addBox(group, 0.66, 0.1, 0.24, 0, PLINTH_HEIGHT + 0.05, bodyZ - bodyD / 2 - 0.12, P.gableCoping, {
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.08, bodyZ - bodyD / 2, 0.48, 0.86, -1, {
    doorColor: P.doorWood,
    frameColor: P.gableCoping,
  });
  addFramedWindow(group, -0.78, PLINTH_HEIGHT + 0.64, bodyZ - bodyD / 2, 0.36, 0.48, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.78, PLINTH_HEIGHT + 0.64, bodyZ - bodyD / 2, 0.36, 0.48, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, -0.64, PLINTH_HEIGHT + 1.76, bodyZ - bodyD / 2, 0.4, 0.52, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.64, PLINTH_HEIGHT + 1.76, bodyZ - bodyD / 2, 0.4, 0.52, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });

  // Left (-X) & Right (+X) side facades: 2x2 tall windows per side
  for (const sz of [-0.54, 0.48]) {
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 0.64, sz, 0.34, 0.46, 'x', -1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 1.76, sz, 0.34, 0.5, 'x', -1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 0.64, sz, 0.34, 0.46, 'x', 1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 1.76, sz, 0.34, 0.5, 'x', 1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
  }

  return finalizeBuilding(group, gableStartY + 1.24, outlines);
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

function addProceduralBakerySign(
  parent: THREE.Group,
  outlines: number[],
  y: number,
  z: number,
): void {
  const signGroup = new THREE.Group();
  signGroup.name = 'cosmetic_bakery_sign';
  parent.add(signGroup);

  // Wooden signboard frame (outlined) & warm cream backing mounted flush on facade
  addBox(signGroup, 2.04, 0.44, 0.11, 0, y, z, P.bakerySignWood, {
    castShadow: false,
    outline: true,
    outlineCollector: outlines,
  });
  addBox(signGroup, 1.88, 0.32, 0.08, 0, y, z + 0.03, P.bakerySignFace, { castShadow: false });

  // Procedural voxel letters "BAKERY" (pure BoxGeometry, unoutlined)
  const word = 'BAKERY';
  const pixel = 0.048;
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
            z + 0.08,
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
 * Warm tan walls with corner pilasters, flat roof with 4-sided parapet & coping,
 * multi-box red-and-white striped sloped awning, separate cosmetic "BAKERY" sign,
 * and full 360° shopfront windows & rear service door.
 */
export function buildBakeryShop(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_bakery_shop';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Main warm-tan storefront block (x: [-1.28, 1.28], z: [-1.24, 1.1])
  const bodyW = 2.56;
  const bodyH = 1.98;
  const bodyD = 2.34;
  const bodyZ = -0.07;
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.plasterTan, {
    outline: true,
    outlineCollector: outlines,
  });

  // Lower dado base trim, corner pilasters, and upper cornice molding
  addBox(group, bodyW + 0.08, 0.16, bodyD + 0.08, 0, PLINTH_HEIGHT + 0.08, bodyZ, P.plasterTanDark);
  addCornerPilasters(group, bodyW / 2 - 0.01, bodyD / 2 - 0.01, bodyZ, PLINTH_HEIGHT + 0.16, bodyH - 0.16, 0.14, P.plasterTanDark);
  addBox(group, bodyW + 0.14, 0.1, bodyD + 0.14, 0, PLINTH_HEIGHT + bodyH + 0.03, bodyZ, P.plasterTanDark, {
    outline: true,
    outlineCollector: outlines,
  });

  // 4-sided flat roof parapet walls + light stone coping + recessed roof deck
  const parapetY = PLINTH_HEIGHT + bodyH + 0.18;
  addBox(group, bodyW + 0.08, 0.22, 0.18, 0, parapetY, bodyZ + bodyD / 2 - 0.06, P.plasterTanDark, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, bodyW + 0.08, 0.22, 0.18, 0, parapetY, bodyZ - bodyD / 2 + 0.06, P.plasterTanDark, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.18, 0.22, bodyD - 0.12, -bodyW / 2 + 0.04, parapetY, bodyZ, P.plasterTanDark, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.18, 0.22, bodyD - 0.12, bodyW / 2 - 0.04, parapetY, bodyZ, P.plasterTanDark, {
    outline: true,
    outlineCollector: outlines,
  });
  // Recessed roof deck + rooftop vent/skylight box
  addBox(group, bodyW - 0.26, 0.08, bodyD - 0.26, 0, PLINTH_HEIGHT + bodyH + 0.02, bodyZ, P.brickRoofDeck);
  addBox(group, 0.56, 0.22, 0.52, -0.46, PLINTH_HEIGHT + bodyH + 0.17, -0.42, P.waterTankBody, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.62, 0.06, 0.58, -0.46, PLINTH_HEIGHT + bodyH + 0.3, -0.42, P.brickParapet);

  // Multi-box red-and-white striped sloped awning across front (+Z, reaching z = +1.44)
  const stripeCount = 11;
  const awningWidth = 2.36;
  const stripeW = awningWidth / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -awningWidth / 2 + stripeW * (i + 0.5);
    const color = i % 2 === 0 ? P.bakeryAwningRed : P.bakeryAwningWhite;
    addBox(group, stripeW, 0.14, 0.24, sx, PLINTH_HEIGHT + 1.32, 1.19, color);
    addBox(group, stripeW, 0.15, 0.24, sx, PLINTH_HEIGHT + 1.2, 1.32, color);
    // Scalloped front valance drop
    addBox(group, stripeW, 0.1, 0.06, sx, PLINTH_HEIGHT + 1.1, 1.42, color, { castShadow: false });
  }
  // Awning top header beam & side brackets (outlined so awning silhouette pops cleanly)
  addBox(group, awningWidth + 0.06, 0.07, 0.1, 0, PLINTH_HEIGHT + 1.41, 1.13, P.bakerySignWood, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  for (const bx of [-awningWidth / 2 - 0.02, awningWidth / 2 + 0.02]) {
    addBox(group, 0.06, 0.22, 0.34, bx, PLINTH_HEIGHT + 1.18, 1.26, P.bakerySignWood, { castShadow: false });
  }

  // Separate cosmetic "BAKERY" facade signboard above the awning (strictly below roofTopY)
  addProceduralBakerySign(group, outlines, PLINTH_HEIGHT + 1.72, 1.12);

  // Front (+Z) shopfront entrance door + step + wide display windows
  addBox(group, 0.72, 0.1, 0.34, 0, PLINTH_HEIGHT + 0.05, 1.28, P.plinthStoneCool, {
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.08, 1.1, 0.56, 0.96, 1, {
    doorColor: P.doorWood,
    frameColor: P.bakerySignWood,
    glassWindow: true,
  });
  addFramedWindow(group, -0.78, PLINTH_HEIGHT + 0.6, 1.1, 0.62, 0.56, 'z', 1, {
    sillColor: P.bakerySignWood,
    frameColor: P.windowFrame,
  });
  addFramedWindow(group, 0.78, PLINTH_HEIGHT + 0.6, 1.1, 0.62, 0.56, 'z', 1, {
    sillColor: P.bakerySignWood,
    frameColor: P.windowFrame,
  });

  // Back (-Z) service door with small awning hood + rear bakery windows
  addBox(group, 0.66, 0.1, 0.22, -0.58, PLINTH_HEIGHT + 0.05, bodyZ - bodyD / 2 - 0.11, P.plinthStoneCool, {
    castShadow: false,
  });
  addRecessedDoor(group, -0.58, PLINTH_HEIGHT + 0.08, bodyZ - bodyD / 2, 0.5, 0.9, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.bakerySignWood,
  });
  addBox(group, 0.72, 0.09, 0.24, -0.58, PLINTH_HEIGHT + 1.12, bodyZ - bodyD / 2 - 0.12, P.bakerySignWood, {
    outline: true,
    outlineCollector: outlines,
  });
  addFramedWindow(group, 0.58, PLINTH_HEIGHT + 0.72, bodyZ - bodyD / 2, 0.56, 0.48, 'z', -1, {
    sillColor: P.bakerySignWood,
  });

  // Left (-X) & Right (+X) side shop windows (zero duplicated vertex labels!)
  for (const sz of [-0.56, 0.42]) {
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 0.76, sz, 0.48, 0.5, 'x', -1, {
      sillColor: P.bakerySignWood,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 0.76, sz, 0.48, 0.5, 'x', 1, {
      sillColor: P.bakerySignWood,
    });
  }

  return finalizeBuilding(group, parapetY + 0.16, outlines);
}

/**
 * 5. Red-Brick Apartment (`brick_apartment`) — Right-side 3-story building in reference.
 * Three-story warm red-brick mass with corner quoins & floor bands, overhanging stone cornice
 * and parapet, rooftop water tank + stairwell bulkhead, and regular window grids on all 4 faces.
 */
export function buildBrickApartment(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_brick_apartment';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStoneCool);

  // Three-story rectangular brick mass (x: [-1.28, 1.28], z: [-1.21, 1.17])
  const bodyW = 2.56;
  const bodyH = 3.42;
  const bodyD = 2.38;
  const bodyZ = -0.02;
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.brickMain, {
    outline: true,
    outlineCollector: outlines,
  });

  // Brick corner pilasters & horizontal floor belt courses
  addCornerPilasters(group, bodyW / 2 - 0.01, bodyD / 2 - 0.01, bodyZ, PLINTH_HEIGHT, bodyH, 0.14, P.brickTrim);
  addBox(group, bodyW + 0.08, 0.1, bodyD + 0.08, 0, PLINTH_HEIGHT + 1.14, bodyZ, P.brickTrim);
  addBox(group, bodyW + 0.08, 0.1, bodyD + 0.08, 0, PLINTH_HEIGHT + 2.28, bodyZ, P.brickTrim);

  // Crisp overhanging light-stone cornice & 4-sided parapet
  const corniceY = PLINTH_HEIGHT + bodyH + 0.06;
  const parapetY = corniceY + 0.17;
  addBox(group, bodyW + 0.18, 0.14, bodyD + 0.18, 0, corniceY, bodyZ, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, bodyW + 0.08, 0.2, 0.18, 0, parapetY, bodyZ + bodyD / 2 - 0.05, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, bodyW + 0.08, 0.2, 0.18, 0, parapetY, bodyZ - bodyD / 2 + 0.05, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.18, 0.2, bodyD - 0.12, -bodyW / 2 + 0.04, parapetY, bodyZ, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.18, 0.2, bodyD - 0.12, bodyW / 2 - 0.04, parapetY, bodyZ, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
  });
  // Recessed flat roof deck
  const roofDeckY = PLINTH_HEIGHT + bodyH + 0.06;
  addBox(group, bodyW - 0.28, 0.08, bodyD - 0.28, 0, roofDeckY - 0.02, bodyZ, P.brickRoofDeck);

  // Multi-box rooftop water tank (back-left) on 4 support legs
  const tankX = -0.62;
  const tankZ = -0.38;
  for (const [lx, lz] of [
    [-0.16, -0.16],
    [0.16, -0.16],
    [-0.16, 0.16],
    [0.16, 0.16],
  ] as const) {
    addBox(group, 0.08, 0.28, 0.08, tankX + lx, roofDeckY + 0.14, tankZ + lz, P.waterTankBand);
  }
  addBox(group, 0.54, 0.56, 0.54, tankX, roofDeckY + 0.54, tankZ, P.waterTankBody, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.58, 0.07, 0.58, tankX, roofDeckY + 0.38, tankZ, P.waterTankBand);
  addBox(group, 0.58, 0.07, 0.58, tankX, roofDeckY + 0.66, tankZ, P.waterTankBand);
  addBox(group, 0.42, 0.12, 0.42, tankX, roofDeckY + 0.88, tankZ, P.waterTankBand, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.2, 0.08, 0.2, tankX, roofDeckY + 0.98, tankZ, P.waterTankBand);

  // Rooftop stairwell bulkhead (back-right) + small front-right HVAC unit
  addBox(group, 0.52, 0.54, 0.5, 0.64, roofDeckY + 0.27, -0.4, P.waterTankBody, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.58, 0.08, 0.56, 0.64, roofDeckY + 0.57, -0.4, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.3, 0.26, 0.06, 0.64, roofDeckY + 0.28, -0.14, P.rooftopVent, { castShadow: false });
  addBox(group, 0.42, 0.2, 0.34, 0.56, roofDeckY + 0.1, 0.46, P.rooftopVent, {
    outline: true,
    outlineCollector: outlines,
  });

  // Stone-framed front (+Z) entrance doorway + steps aligned to entrance anchor
  addBox(group, 0.82, 0.12, 0.32, 0, PLINTH_HEIGHT + 0.06, 1.32, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  addBox(group, 0.78, 1.0, 0.14, 0, PLINTH_HEIGHT + 0.52, bodyZ + bodyD / 2 + 0.03, P.brickParapet, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.1, bodyZ + bodyD / 2 + 0.07, 0.5, 0.84, 1, {
    doorColor: P.doorWoodDark,
    frameColor: P.brickParapet,
  });

  // Regular 3x3 window grids on BOTH front (+Z) and back (-Z) facades
  const floorYs = [PLINTH_HEIGHT + 0.58, PLINTH_HEIGHT + 1.72, PLINTH_HEIGHT + 2.86];
  const colXs = [-0.8, 0, 0.8];
  for (let f = 0; f < floorYs.length; f++) {
    for (const cx of colXs) {
      if (!(f === 0 && cx === 0)) {
        addFramedWindow(group, cx, floorYs[f]!, bodyZ + bodyD / 2, 0.36, 0.48, 'z', 1, {
          sillColor: P.brickParapet,
          lintelColor: P.brickParapet,
        });
      }
      if (!(f === 0 && cx === 0)) {
        addFramedWindow(group, cx, floorYs[f]!, bodyZ - bodyD / 2, 0.36, 0.48, 'z', -1, {
          sillColor: P.brickParapet,
          lintelColor: P.brickParapet,
        });
      }
    }
  }
  // Back (-Z) service entrance at bottom center
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.08, bodyZ - bodyD / 2, 0.48, 0.84, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.brickParapet,
  });

  // Regular 2x3 window grids on left (-X) and right (+X) facades
  const sideZs = [-0.52, 0.46];
  for (const fy of floorYs) {
    for (const sz of sideZs) {
      addFramedWindow(group, -bodyW / 2, fy, sz, 0.36, 0.48, 'x', -1, {
        sillColor: P.brickParapet,
        lintelColor: P.brickParapet,
      });
      addFramedWindow(group, bodyW / 2, fy, sz, 0.36, 0.48, 'x', 1, {
        sillColor: P.brickParapet,
        lintelColor: P.brickParapet,
      });
    }
  }

  return finalizeBuilding(group, roofDeckY + 1.04, outlines);
}

/** Add a multi-box clock face (rim, white dial, 12 & 3 o'clock hands) on a tower Z face. */
function addClockFace(
  group: THREE.Group,
  outlines: number[],
  y: number,
  z: number,
  facingSign: 1 | -1,
): void {
  addBox(group, 0.68, 0.68, 0.09, 0, y, z, P.civicClockRim, {
    castShadow: false,
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.54, 0.54, 0.08, 0, y, z + 0.025 * facingSign, P.civicClockFace, { castShadow: false });
  // 12 o'clock minute hand + 3 o'clock hour hand
  addBox(group, 0.055, 0.22, 0.04, 0, y + 0.085, z + 0.065 * facingSign, P.civicClockRim, { castShadow: false });
  addBox(group, 0.16, 0.055, 0.04, 0.065 * facingSign, y, z + 0.065 * facingSign, P.civicClockRim, { castShadow: false });
}

/**
 * 6. Civic Clock Hall (`clock_hall`) — Building F in reference.
 * Symmetrical warm civic hall wings with stone pilasters & parapet, columned entrance portico
 * with wide steps & flanking planter hedges, and central clock tower with front & back clock faces.
 */
export function buildClockHall(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_clock_hall';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Main symmetrical civic hall wings (x: [-1.31, 1.31], z: [-1.14, 0.92])
  const bodyW = 2.62;
  const bodyH = 1.54;
  const bodyD = 2.06;
  const bodyZ = -0.11;
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.civicWall, {
    outline: true,
    outlineCollector: outlines,
  });

  // Stone corner pilasters, cornice, parapet band, and stone coping
  addCornerPilasters(group, bodyW / 2 - 0.01, bodyD / 2 - 0.01, bodyZ, PLINTH_HEIGHT, bodyH, 0.14, P.civicStone);
  addBox(group, bodyW + 0.14, 0.14, bodyD + 0.14, 0, PLINTH_HEIGHT + bodyH + 0.05, bodyZ, P.civicStone, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, bodyW + 0.04, 0.12, bodyD + 0.04, 0, PLINTH_HEIGHT + bodyH + 0.18, bodyZ, P.civicWallShade);
  addBox(group, bodyW + 0.12, 0.09, bodyD + 0.12, 0, PLINTH_HEIGHT + bodyH + 0.28, bodyZ, P.civicStone, {
    outline: true,
    outlineCollector: outlines,
  });

  // Front (+Z) classical entrance portico + multi-tier wide stone stairs to entrance anchor
  addBox(group, 1.18, 0.16, 0.48, 0, PLINTH_HEIGHT + 0.08, 1.14, P.civicStone, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.94, 0.08, 0.22, 0, PLINTH_HEIGHT + 0.04, 1.39, P.plinthStoneCool, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  // Two front stone columns + stepped bases & capitals
  for (const cx of [-0.44, 0.44]) {
    addBox(group, 0.18, 1.16, 0.18, cx, PLINTH_HEIGHT + 0.74, 1.24, P.civicStone, {
      outline: true,
      outlineCollector: outlines,
    });
    addBox(group, 0.24, 0.09, 0.24, cx, PLINTH_HEIGHT + 0.2, 1.24, P.civicStone, { castShadow: false });
    addBox(group, 0.24, 0.09, 0.24, cx, PLINTH_HEIGHT + 1.28, 1.24, P.civicStone, { castShadow: false });
  }
  // Portico entablature & stepped pediment
  addBox(group, 1.28, 0.22, 0.56, 0, PLINTH_HEIGHT + 1.44, 1.12, P.civicStone, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.96, 0.16, 0.44, 0, PLINTH_HEIGHT + 1.63, 1.12, P.civicStone, {
    outline: true,
    outlineCollector: outlines,
  });

  // Low clipped-hedge planters flanking the front portico (matching reference Building F)
  for (const hx of [-0.98, 0.98]) {
    addBox(group, 0.56, 0.28, 0.34, hx, PLINTH_HEIGHT + 0.14, 1.16, P.hedgeBase, {
      outline: true,
      outlineCollector: outlines,
    });
    addBox(group, 0.5, 0.12, 0.28, hx, PLINTH_HEIGHT + 0.32, 1.16, P.hedgeTop, { castShadow: false });
  }

  // Front double civic doors + flanking wing windows
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.16, bodyZ + bodyD / 2, 0.58, 0.96, 1, {
    doorColor: P.doorWoodDark,
    frameColor: P.civicStone,
  });
  addFramedWindow(group, -0.92, PLINTH_HEIGHT + 0.82, bodyZ + bodyD / 2, 0.38, 0.56, 'z', 1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });
  addFramedWindow(group, 0.92, PLINTH_HEIGHT + 0.82, bodyZ + bodyD / 2, 0.38, 0.56, 'z', 1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });

  // Back (-Z) symmetrical civic rear bay: stone pilasters, rear door & steps, flanking windows
  addBox(group, 0.86, 0.1, 0.24, 0, PLINTH_HEIGHT + 0.05, bodyZ - bodyD / 2 - 0.12, P.civicStone, {
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.1, bodyZ - bodyD / 2, 0.54, 0.92, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.civicStone,
  });
  addFramedWindow(group, -0.92, PLINTH_HEIGHT + 0.82, bodyZ - bodyD / 2, 0.38, 0.56, 'z', -1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });
  addFramedWindow(group, 0.92, PLINTH_HEIGHT + 0.82, bodyZ - bodyD / 2, 0.38, 0.56, 'z', -1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });

  // Left (-X) & Right (+X) side wings: 2 tall civic windows per side
  for (const sz of [-0.56, 0.34]) {
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 0.82, sz, 0.4, 0.56, 'x', -1, {
      sillColor: P.civicStone,
      lintelColor: P.civicStone,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 0.82, sz, 0.4, 0.56, 'x', 1, {
      sillColor: P.civicStone,
      lintelColor: P.civicStone,
    });
  }

  // Central clock tower rising above the civic roofline
  const towerBaseY = PLINTH_HEIGHT + bodyH + 0.32;
  const towerW = 1.14;
  const towerH = 1.12;
  const towerZ = -0.04;
  addBox(group, towerW, towerH, towerW, 0, towerBaseY + towerH / 2, towerZ, P.civicWall, {
    outline: true,
    outlineCollector: outlines,
  });
  addCornerPilasters(group, towerW / 2 - 0.01, towerW / 2 - 0.01, towerZ, towerBaseY, towerH, 0.1, P.civicStone);
  addBox(group, towerW + 0.16, 0.14, towerW + 0.16, 0, towerBaseY + towerH + 0.06, towerZ, P.civicStone, {
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.86, 0.16, 0.86, 0, towerBaseY + towerH + 0.21, towerZ, P.civicWallShade, {
    outline: true,
    outlineCollector: outlines,
  });

  // Clock faces on BOTH front (+Z) and back (-Z) of the clock tower
  const clockY = towerBaseY + towerH * 0.52;
  addClockFace(group, outlines, clockY, towerZ + towerW / 2 + 0.02, 1);
  addClockFace(group, outlines, clockY, towerZ - towerW / 2 - 0.02, -1);

  // Side belfry louver openings on left (-X) and right (+X) of clock tower
  addFramedWindow(group, -towerW / 2, clockY, towerZ, 0.34, 0.44, 'x', -1, {
    sillColor: P.civicStone,
    frameColor: P.civicStone,
  });
  addFramedWindow(group, towerW / 2, clockY, towerZ, 0.34, 0.44, 'x', 1, {
    sillColor: P.civicStone,
    frameColor: P.civicStone,
  });

  // Neutral architectural rooftop finial / mast (not teal, so never confused with Completed state)
  addBox(group, 0.2, 0.1, 0.2, 0, towerBaseY + towerH + 0.34, towerZ, P.civicStone);
  addBox(group, 0.08, 0.32, 0.08, 0, towerBaseY + towerH + 0.52, towerZ, P.civicFinial);

  return finalizeBuilding(group, towerBaseY + towerH + 0.7, outlines);
}
