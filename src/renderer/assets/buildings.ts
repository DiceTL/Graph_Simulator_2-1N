import * as THREE from 'three';
import { RENDERER_PALETTE } from '../config.ts';
import {
  SHARED_BUILDING_FOOTPRINT,
  SHARED_ENTRANCE_ANCHOR,
  SHARED_ENTRANCE_NORMAL,
  type BuildingBuildResult,
} from './types.ts';
import {
  addBox,
  addFramedWindow,
  addRecessedDoor,
  appendMergedBoxAssemblyOutlines,
  appendPitchedRoofOutlines,
  createBatchedOutlineSegments,
  createOutlineAssembly,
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
    entranceNormal: SHARED_ENTRANCE_NORMAL,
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
 * Warm ochre-plaster cottage with timber corner beams, prominent bright terracotta pitched roof,
 * charming pitched dormer, stone chimney with pot, vibrant teal door, and shuttered flower-box windows.
 */
export function buildTerracottaCottage(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_cottage_terracotta';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Main warm-ochre cottage body (x: [-1.29, 1.29], z: [-1.22, 1.18])
  const bodyW = 2.58;
  const bodyH = 1.24;
  const bodyD = 2.4;
  const bodyZ = -0.02;
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.cottageWall, {
    outline: true,
    outlineCollector: outlines,
  });

  // Contrasting timber base trim, eaves beam, and warm corner pilasters
  addBox(group, bodyW + 0.08, 0.11, bodyD + 0.08, 0, PLINTH_HEIGHT + 0.055, bodyZ, P.timberBeam);
  addBox(group, bodyW + 0.1, 0.1, bodyD + 0.1, 0, PLINTH_HEIGHT + bodyH + 0.02, bodyZ, P.timberBeam);
  addCornerPilasters(
    group,
    bodyW / 2 - 0.01,
    bodyD / 2 - 0.01,
    bodyZ,
    PLINTH_HEIGHT + 0.11,
    bodyH - 0.11,
    0.13,
    P.cottageWallTrim,
  );

  // Stepped plaster gable wall infill on front (+Z) & back (-Z)
  addBox(group, 2.24, 0.34, bodyD - 0.04, 0, PLINTH_HEIGHT + 1.41, bodyZ, P.plasterWarm);
  addBox(group, 1.68, 0.34, bodyD - 0.04, 0, PLINTH_HEIGHT + 1.75, bodyZ, P.plasterWarm);
  addBox(group, 1.12, 0.34, bodyD - 0.04, 0, PLINTH_HEIGHT + 2.09, bodyZ, P.plasterWarm);
  addBox(group, 0.56, 0.3, bodyD - 0.04, 0, PLINTH_HEIGHT + 2.41, bodyZ, P.plasterWarm);

  // Prominent 6-layer bright terracotta pitched roof with clean gable/eave/ridge outlines
  const roofAssembly = createOutlineAssembly();
  const roofLayers: readonly { w: number; h: number; y: number; color: number }[] = [
    { w: 2.96, h: 0.27, y: PLINTH_HEIGHT + 1.38, color: P.terracottaLight },
    { w: 2.5, h: 0.27, y: PLINTH_HEIGHT + 1.65, color: P.terracottaMid },
    { w: 2.04, h: 0.27, y: PLINTH_HEIGHT + 1.92, color: P.terracottaLight },
    { w: 1.56, h: 0.27, y: PLINTH_HEIGHT + 2.19, color: P.terracottaDark },
    { w: 1.08, h: 0.27, y: PLINTH_HEIGHT + 2.46, color: P.terracottaMid },
    { w: 0.6, h: 0.25, y: PLINTH_HEIGHT + 2.72, color: P.terracottaDeep },
  ];
  for (const layer of roofLayers) {
    addBox(group, layer.w, layer.h, 2.78, 0, layer.y, bodyZ, layer.color, {
      roughness: 0.85,
      outlineAssembly: roofAssembly,
    });
  }
  // Roof ridge cap beam merged into roof assembly
  addBox(group, 0.24, 0.14, 2.78, 0, PLINTH_HEIGHT + 2.91, bodyZ, P.terracottaDeep, {
    outlineAssembly: roofAssembly,
  });
  appendPitchedRoofOutlines(outlines, roofAssembly);

  // Charming right-slope pitched dormer (merged assembly so wall + gable roof read cleanly)
  const dormerX = 0.78;
  const dormerZ = 0.14;
  const dormerAssembly = createOutlineAssembly();
  addBox(group, 0.68, 0.56, 0.72, dormerX, PLINTH_HEIGHT + 1.98, dormerZ, P.plasterWarm, {
    outlineAssembly: dormerAssembly,
  });
  addBox(group, 0.8, 0.17, 0.84, dormerX, PLINTH_HEIGHT + 2.34, dormerZ, P.terracottaLight, {
    outlineAssembly: dormerAssembly,
  });
  addBox(group, 0.52, 0.15, 0.78, dormerX, PLINTH_HEIGHT + 2.5, dormerZ, P.terracottaDark, {
    outlineAssembly: dormerAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, dormerAssembly, { includeConcave: false });
  addFramedWindow(group, dormerX + 0.34, PLINTH_HEIGHT + 1.98, dormerZ, 0.3, 0.3, 'x', 1, {
    mullion: false,
    sillColor: P.timberBeam,
  });

  // Tall stone chimney shaft + collar + terracotta flue pot on left-rear slope (merged assembly)
  const chimX = -0.7;
  const chimZ = -0.58;
  const chimneyAssembly = createOutlineAssembly();
  addBox(group, 0.46, 1.24, 0.46, chimX, PLINTH_HEIGHT + 2.52, chimZ, P.chimneyStone, {
    outlineAssembly: chimneyAssembly,
  });
  addBox(group, 0.54, 0.13, 0.54, chimX, PLINTH_HEIGHT + 3.2, chimZ, P.chimneyCap, {
    outlineAssembly: chimneyAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, chimneyAssembly);
  addBox(group, 0.28, 0.14, 0.28, chimX, PLINTH_HEIGHT + 3.33, chimZ, P.terracottaMid);

  // Front (+Z) stone step, vibrant teal cottage door, larger windows + shutters + flower boxes
  addBox(group, 0.8, 0.13, 0.32, 0, PLINTH_HEIGHT + 0.065, 1.32, P.plinthStoneCool, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.11, 1.18, 0.56, 0.92, 1, {
    doorColor: P.cottageDoorTeal,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, -0.82, PLINTH_HEIGHT + 0.68, 1.18, 0.4, 0.42, 'z', 1, {
    sillColor: P.timberBeam,
    shutterColor: P.cottageDoorTeal,
    flowerBox: true,
  });
  addFramedWindow(group, 0.82, PLINTH_HEIGHT + 0.68, 1.18, 0.4, 0.42, 'z', 1, {
    sillColor: P.timberBeam,
    shutterColor: P.cottageDoorTeal,
    flowerBox: true,
  });
  addFramedWindow(group, 0, PLINTH_HEIGHT + 1.72, 1.16, 0.38, 0.38, 'z', 1, {
    sillColor: P.timberBeam,
  });

  // Back (-Z) facade: rear stoop, door, flower-box window, and attic gable window
  addBox(group, 0.66, 0.1, 0.24, -0.58, PLINTH_HEIGHT + 0.05, -1.34, P.plinthStoneCool, {
    castShadow: false,
  });
  addRecessedDoor(group, -0.58, PLINTH_HEIGHT + 0.09, -1.22, 0.48, 0.86, -1, {
    doorColor: P.doorWood,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, 0.58, PLINTH_HEIGHT + 0.68, -1.22, 0.44, 0.42, 'z', -1, {
    sillColor: P.timberBeam,
    shutterColor: P.cottageDoorTeal,
    flowerBox: true,
  });
  addFramedWindow(group, 0, PLINTH_HEIGHT + 1.72, -1.2, 0.38, 0.38, 'z', -1, {
    sillColor: P.timberBeam,
  });

  // Left (-X) & Right (+X) side facades: 2 framed windows per side with flower boxes
  for (const sz of [-0.54, 0.48]) {
    addFramedWindow(group, -1.29, PLINTH_HEIGHT + 0.68, sz, 0.42, 0.42, 'x', -1, {
      sillColor: P.timberBeam,
    });
    addFramedWindow(group, 1.29, PLINTH_HEIGHT + 0.68, sz, 0.42, 0.42, 'x', 1, {
      sillColor: P.timberBeam,
    });
  }

  return finalizeBuilding(group, PLINTH_HEIGHT + 3.42, outlines);
}

/**
 * 2. Timber-Framed House (`timber_house`) — Building B in reference.
 * Two-story warm cream plaster with expressive dark-oak timber framing on all 4 facades,
 * inviting covered front porch with posts & balusters, and steep chestnut-brown gable roof.
 */
export function buildTimberHouse(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_timber_house';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStoneCool);

  // Ground floor body recessed back to frame the deep covered front porch (z: [-1.26, 0.78])
  const gW = 2.52;
  const gH = 1.1;
  const gD = 2.04;
  const gZ = -0.24;
  const beltY = PLINTH_HEIGHT + gH + 0.08;
  const uW = 2.6;
  const uH = 1.12;
  const uD = 2.14;
  const uBaseY = beltY + 0.08;
  const eavesY = uBaseY + uH + 0.07;

  // Merge ground floor + belt beam + jetted upper floor + eaves beam into one clean body assembly
  const bodyAssembly = createOutlineAssembly();
  addBox(group, gW, gH, gD, 0, PLINTH_HEIGHT + gH / 2, gZ, P.plasterCream, {
    outlineAssembly: bodyAssembly,
  });
  addBox(group, gW + 0.16, 0.16, gD + 0.16, 0, beltY, gZ, P.timberBeam, {
    outlineAssembly: bodyAssembly,
  });
  addBox(group, uW, uH, uD, 0, uBaseY + uH / 2, gZ, P.plasterWarm, {
    outlineAssembly: bodyAssembly,
  });
  addBox(group, uW + 0.14, 0.14, uD + 0.14, 0, eavesY, gZ, P.timberBeam, {
    outlineAssembly: bodyAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, bodyAssembly);

  // Expressive timber framing posts, mid-rails, and stepped corner braces on ALL 4 facades
  const frontUpperZ = gZ + uD / 2 + 0.015;
  const backUpperZ = gZ - uD / 2 - 0.015;
  for (const px of [-1.27, -0.44, 0.44, 1.27]) {
    addBox(group, 0.12, uH, 0.09, px, uBaseY + uH / 2, frontUpperZ, P.timberBeam, { castShadow: false });
    addBox(group, 0.12, uH, 0.09, px, uBaseY + uH / 2, backUpperZ, P.timberBeam, { castShadow: false });
  }
  addBox(group, uW + 0.04, 0.1, 0.08, 0, uBaseY + uH * 0.48, frontUpperZ, P.timberBeam, { castShadow: false });
  addBox(group, uW + 0.04, 0.1, 0.08, 0, uBaseY + uH * 0.48, backUpperZ, P.timberBeam, { castShadow: false });
  // Stepped diagonal-feel corner timber braces on upper front & back
  for (const sx of [-1, 1] as const) {
    addBox(group, 0.16, 0.14, 0.08, sx * 1.12, uBaseY + uH * 0.82, frontUpperZ, P.timberBeam, { castShadow: false });
    addBox(group, 0.16, 0.14, 0.08, sx * 0.96, uBaseY + uH * 0.68, frontUpperZ, P.timberBeam, { castShadow: false });
    addBox(group, 0.16, 0.14, 0.08, sx * 1.12, uBaseY + uH * 0.82, backUpperZ, P.timberBeam, { castShadow: false });
    addBox(group, 0.16, 0.14, 0.08, sx * 0.96, uBaseY + uH * 0.68, backUpperZ, P.timberBeam, { castShadow: false });
  }

  // Ground-floor corner posts & side timber framing
  for (const px of [-1.24, 1.24]) {
    addBox(group, 0.13, gH, 0.13, px, PLINTH_HEIGHT + gH / 2, gZ + gD / 2, P.timberBeam);
    addBox(group, 0.13, gH, 0.13, px, PLINTH_HEIGHT + gH / 2, gZ - gD / 2, P.timberBeam);
    for (const sz of [-0.62, 0.14]) {
      addBox(group, 0.1, gH, 0.11, px * 1.01, PLINTH_HEIGHT + gH / 2, sz, P.timberBeam, { castShadow: false });
      addBox(group, 0.1, uH, 0.11, px * 1.05, uBaseY + uH / 2, sz, P.timberBeam, { castShadow: false });
    }
    addBox(group, 0.09, 0.1, uD + 0.02, px * 1.05, uBaseY + uH * 0.48, gZ, P.timberBeam, { castShadow: false });
  }

  // Covered front porch (+Z side, reaching to z = +1.48)
  const porchDeckAssembly = createOutlineAssembly();
  addBox(group, 2.56, 0.15, 0.68, 0, PLINTH_HEIGHT + 0.075, 1.12, P.doorWood, {
    outlineAssembly: porchDeckAssembly,
  });
  addBox(group, 0.86, 0.11, 0.22, 0, PLINTH_HEIGHT + 0.055, 1.39, P.plinthStone, {
    outlineAssembly: porchDeckAssembly,
    castShadow: false,
  });
  appendMergedBoxAssemblyOutlines(outlines, porchDeckAssembly);

  // 4 square timber porch posts
  for (const px of [-1.18, -0.46, 0.46, 1.18]) {
    addBox(group, 0.12, 0.98, 0.12, px, PLINTH_HEIGHT + 0.64, 1.36, P.timberBeam, {
      outline: true,
      outlineCollector: outlines,
    });
  }
  // Porch top/bottom railings & vertical balusters
  for (const side of [-1, 1] as const) {
    const railX = side * 0.82;
    addBox(group, 0.66, 0.065, 0.08, railX, PLINTH_HEIGHT + 0.46, 1.36, P.doorWood, { castShadow: false });
    addBox(group, 0.66, 0.065, 0.08, railX, PLINTH_HEIGHT + 0.2, 1.36, P.doorWood, { castShadow: false });
    for (const bx of [-0.2, 0, 0.2]) {
      addBox(group, 0.055, 0.24, 0.055, railX + bx, PLINTH_HEIGHT + 0.33, 1.36, P.doorWood, { castShadow: false });
    }
    addBox(group, 0.075, 0.3, 0.52, side * 1.18, PLINTH_HEIGHT + 0.32, 1.06, P.doorWood, { castShadow: false });
  }
  // 2-tier sloped porch roof merged into ONE clean assembly
  const porchRoofAssembly = createOutlineAssembly();
  addBox(group, 2.76, 0.14, 0.74, 0, PLINTH_HEIGHT + 1.15, 1.13, P.timberRoofLight, {
    outlineAssembly: porchRoofAssembly,
  });
  addBox(group, 2.68, 0.12, 0.38, 0, PLINTH_HEIGHT + 1.27, 0.96, P.timberRoofMid, {
    outlineAssembly: porchRoofAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, porchRoofAssembly, { includeConcave: false });

  // Front (+Z) recessed door & larger framed windows (ground + upper)
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.13, 0.78, 0.56, 0.88, 1, {
    doorColor: P.doorWoodDark,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, -0.84, PLINTH_HEIGHT + 0.66, 0.78, 0.38, 0.4, 'z', 1, P.timberBeam);
  addFramedWindow(group, 0.84, PLINTH_HEIGHT + 0.66, 0.78, 0.38, 0.4, 'z', 1, P.timberBeam);
  addFramedWindow(group, -0.84, uBaseY + 0.58, frontUpperZ, 0.4, 0.44, 'z', 1, {
    sillColor: P.timberBeam,
    shutterColor: P.timberRoofLight,
  });
  addFramedWindow(group, 0.84, uBaseY + 0.58, frontUpperZ, 0.4, 0.44, 'z', 1, {
    sillColor: P.timberBeam,
    shutterColor: P.timberRoofLight,
  });

  // Back (-Z) facade
  addBox(group, 0.66, 0.1, 0.22, 0, PLINTH_HEIGHT + 0.05, -1.36, P.plinthStone, { castShadow: false });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.09, -1.26, 0.5, 0.86, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.timberBeam,
  });
  addFramedWindow(group, -0.82, PLINTH_HEIGHT + 0.66, -1.26, 0.38, 0.4, 'z', -1, P.timberBeam);
  addFramedWindow(group, 0.82, PLINTH_HEIGHT + 0.66, -1.26, 0.38, 0.4, 'z', -1, P.timberBeam);
  addFramedWindow(group, -0.84, uBaseY + 0.58, backUpperZ, 0.4, 0.44, 'z', -1, P.timberBeam);
  addFramedWindow(group, 0.84, uBaseY + 0.58, backUpperZ, 0.4, 0.44, 'z', -1, P.timberBeam);

  // Left (-X) & Right (+X) side windows
  for (const sz of [-0.72, 0.22]) {
    addFramedWindow(group, -gW / 2, PLINTH_HEIGHT + 0.66, sz, 0.36, 0.4, 'x', -1, P.timberBeam);
    addFramedWindow(group, gW / 2, PLINTH_HEIGHT + 0.66, sz, 0.36, 0.4, 'x', 1, P.timberBeam);
    addFramedWindow(group, -uW / 2, uBaseY + 0.58, sz, 0.38, 0.42, 'x', -1, P.timberBeam);
    addFramedWindow(group, uW / 2, uBaseY + 0.58, sz, 0.38, 0.42, 'x', 1, P.timberBeam);
  }

  // Stepped plaster gable walls (front & back) + central timber king-post + gable attic windows
  const roofStartY = eavesY + 0.07;
  addBox(group, 2.22, 0.32, uD - 0.06, 0, roofStartY + 0.16, gZ, P.plasterCream);
  addBox(group, 1.64, 0.32, uD - 0.06, 0, roofStartY + 0.48, gZ, P.plasterCream);
  addBox(group, 1.06, 0.32, uD - 0.06, 0, roofStartY + 0.8, gZ, P.plasterCream);
  addBox(group, 0.5, 0.26, uD - 0.06, 0, roofStartY + 1.08, gZ, P.plasterCream);
  addFramedWindow(group, 0, roofStartY + 0.38, gZ + uD / 2 - 0.02, 0.38, 0.38, 'z', 1, {
    sillColor: P.timberBeam,
    mullion: false,
  });
  addFramedWindow(group, 0, roofStartY + 0.38, gZ - uD / 2 + 0.02, 0.38, 0.38, 'z', -1, {
    sillColor: P.timberBeam,
    mullion: false,
  });

  // Steep 6-layer rich chestnut-brown gable roof with clean pitched silhouette outlines
  const roofAssembly = createOutlineAssembly();
  const roofLayers: readonly { w: number; h: number; y: number; color: number }[] = [
    { w: 2.96, h: 0.26, y: roofStartY + 0.13, color: P.timberRoofLight },
    { w: 2.5, h: 0.26, y: roofStartY + 0.39, color: P.timberRoofMid },
    { w: 2.02, h: 0.26, y: roofStartY + 0.65, color: P.timberRoofLight },
    { w: 1.52, h: 0.26, y: roofStartY + 0.91, color: P.timberRoofDark },
    { w: 1.02, h: 0.25, y: roofStartY + 1.16, color: P.timberRoofMid },
    { w: 0.54, h: 0.23, y: roofStartY + 1.4, color: P.timberRoofDark },
  ];
  for (const layer of roofLayers) {
    addBox(group, layer.w, layer.h, 2.54, 0, layer.y, gZ, layer.color, {
      roughness: 0.86,
      outlineAssembly: roofAssembly,
    });
  }
  addBox(group, 0.22, 0.13, 2.54, 0, roofStartY + 1.57, gZ, P.timberRoofDark, {
    outlineAssembly: roofAssembly,
  });
  appendPitchedRoofOutlines(outlines, roofAssembly);

  return finalizeBuilding(group, roofStartY + 1.66, outlines);
}

/**
 * 3. Stepped-Gable Townhouse (`stepped_townhouse`) — Building C in reference.
 * Bright ivory two-story twin-bay townhouse with bold merged stepped Dutch gables on front & back,
 * warm honey-tan pitched roofs, crisp limestone coping, and tall multi-pane windows on all 4 sides.
 */
export function buildSteppedTownhouse(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_stepped_townhouse';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Two-story sunlit ivory facade mass (x: [-1.29, 1.29], z: [-1.18, 1.14])
  const bodyW = 2.58;
  const bodyH = 2.42;
  const bodyD = 2.32;
  const bodyZ = -0.02;
  const bodyAssembly = createOutlineAssembly();
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.plasterIvory, {
    outlineAssembly: bodyAssembly,
  });
  // Crisp stone mid-floor stringcourse & overhanging cornice merged with body
  addBox(group, bodyW + 0.1, 0.1, bodyD + 0.1, 0, PLINTH_HEIGHT + 1.22, bodyZ, P.gableCoping, {
    outlineAssembly: bodyAssembly,
  });
  addBox(group, bodyW + 0.12, 0.11, bodyD + 0.12, 0, PLINTH_HEIGHT + bodyH + 0.01, bodyZ, P.gableCoping, {
    outlineAssembly: bodyAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, bodyAssembly);

  addCornerPilasters(group, bodyW / 2 - 0.01, bodyD / 2 - 0.01, bodyZ, PLINTH_HEIGHT, bodyH, 0.13, P.gableCoping);
  // Central twin-bay divider pilaster (front & back)
  addBox(group, 0.14, bodyH, 0.08, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ + bodyD / 2 + 0.015, P.gableCoping, {
    castShadow: false,
  });
  addBox(group, 0.14, bodyH, 0.08, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ - bodyD / 2 - 0.015, P.gableCoping, {
    castShadow: false,
  });

  // Twin stepped Dutch gables on BOTH front (+Z) and back (-Z): each gable merged into ONE clean stepped contour!
  const bayOffsets = [-0.64, 0.64];
  const gableStartY = PLINTH_HEIGHT + bodyH + 0.065;
  const gableSteps: readonly { w: number; h: number; y: number }[] = [
    { w: 1.26, h: 0.32, y: gableStartY + 0.16 },
    { w: 0.96, h: 0.32, y: gableStartY + 0.48 },
    { w: 0.66, h: 0.32, y: gableStartY + 0.8 },
    { w: 0.36, h: 0.3, y: gableStartY + 1.11 },
  ];

  const frontParapetZ = bodyZ + bodyD / 2 - 0.1;
  const backParapetZ = bodyZ - bodyD / 2 + 0.1;

  for (const bx of bayOffsets) {
    const frontGableAssembly = createOutlineAssembly();
    const backGableAssembly = createOutlineAssembly();
    const bayRoofAssembly = createOutlineAssembly();

    for (let i = 0; i < gableSteps.length; i++) {
      const step = gableSteps[i]!;
      // Front stepped parapet wall + coping cap
      addBox(group, step.w, step.h, 0.22, bx, step.y, frontParapetZ, P.plasterIvory, {
        outlineAssembly: frontGableAssembly,
      });
      addBox(group, step.w + 0.06, 0.06, 0.26, bx, step.y + step.h / 2 + 0.03, frontParapetZ, P.gableCoping, {
        castShadow: false,
      });
      // Back stepped parapet wall + coping cap
      addBox(group, step.w, step.h, 0.22, bx, step.y, backParapetZ, P.plasterIvory, {
        outlineAssembly: backGableAssembly,
      });
      addBox(group, step.w + 0.06, 0.06, 0.26, bx, step.y + step.h / 2 + 0.03, backParapetZ, P.gableCoping, {
        castShadow: false,
      });
      // Pitched warm honey-tan roof between the front & back stepped gables
      addBox(
        group,
        step.w - 0.08,
        step.h,
        bodyD - 0.44,
        bx,
        step.y - 0.03,
        bodyZ,
        i % 2 === 0 ? P.gableRoofLight : P.gableRoofMid,
        { roughness: 0.85, outlineAssembly: bayRoofAssembly },
      );
    }

    appendMergedBoxAssemblyOutlines(outlines, frontGableAssembly);
    appendMergedBoxAssemblyOutlines(outlines, backGableAssembly);
    appendPitchedRoofOutlines(outlines, bayRoofAssembly);

    // Attic gable windows on front & back
    addFramedWindow(group, bx, gableStartY + 0.34, frontParapetZ + 0.11, 0.28, 0.34, 'z', 1, {
      mullion: false,
      sillColor: P.gableCoping,
    });
    addFramedWindow(group, bx, gableStartY + 0.34, backParapetZ - 0.11, 0.28, 0.34, 'z', -1, {
      mullion: false,
      sillColor: P.gableCoping,
    });
  }

  // Front (+Z) stone steps, recessed paneled entrance door, and tall dramatic windows
  addBox(group, 0.82, 0.14, 0.34, 0, PLINTH_HEIGHT + 0.07, 1.29, P.gableCoping, {
    outline: true,
    outlineCollector: outlines,
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.13, bodyZ + bodyD / 2, 0.56, 0.94, 1, {
    doorColor: P.doorWood,
    frameColor: P.gableCoping,
  });
  addFramedWindow(group, -0.8, PLINTH_HEIGHT + 0.66, bodyZ + bodyD / 2, 0.4, 0.54, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.8, PLINTH_HEIGHT + 0.66, bodyZ + bodyD / 2, 0.4, 0.54, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, -0.64, PLINTH_HEIGHT + 1.8, bodyZ + bodyD / 2, 0.44, 0.58, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.64, PLINTH_HEIGHT + 1.8, bodyZ + bodyD / 2, 0.44, 0.58, 'z', 1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });

  // Back (-Z) facade
  addBox(group, 0.68, 0.1, 0.24, 0, PLINTH_HEIGHT + 0.05, bodyZ - bodyD / 2 - 0.12, P.gableCoping, {
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.09, bodyZ - bodyD / 2, 0.5, 0.88, -1, {
    doorColor: P.doorWood,
    frameColor: P.gableCoping,
  });
  addFramedWindow(group, -0.8, PLINTH_HEIGHT + 0.66, bodyZ - bodyD / 2, 0.4, 0.54, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.8, PLINTH_HEIGHT + 0.66, bodyZ - bodyD / 2, 0.4, 0.54, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, -0.64, PLINTH_HEIGHT + 1.8, bodyZ - bodyD / 2, 0.44, 0.58, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });
  addFramedWindow(group, 0.64, PLINTH_HEIGHT + 1.8, bodyZ - bodyD / 2, 0.44, 0.58, 'z', -1, {
    sillColor: P.gableCoping,
    lintelColor: P.gableCoping,
  });

  // Left (-X) & Right (+X) side facades: 2x2 tall windows per side
  for (const sz of [-0.54, 0.48]) {
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 0.66, sz, 0.38, 0.5, 'x', -1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 1.8, sz, 0.38, 0.54, 'x', -1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 0.66, sz, 0.38, 0.5, 'x', 1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 1.8, sz, 0.38, 0.54, 'x', 1, {
      sillColor: P.gableCoping,
      lintelColor: P.gableCoping,
    });
  }

  return finalizeBuilding(group, gableStartY + 1.32, outlines);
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

  // Distinct wooden signboard frame (single clean outline) & warm cream backing
  addBox(signGroup, 2.18, 0.48, 0.12, 0, y, z, P.bakerySignWood, {
    castShadow: false,
    outline: true,
    outlineCollector: outlines,
  });
  addBox(signGroup, 2.0, 0.35, 0.08, 0, y, z + 0.035, P.bakerySignFace, { castShadow: false });

  // Procedural voxel letters "BAKERY" (pure BoxGeometry, unoutlined)
  const word = 'BAKERY';
  const pixel = 0.052;
  const letterCols = 3;
  const letterGap = 1.45;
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
            0.045,
            startX + (baseCol + c) * pixel,
            topY - r * pixel,
            z + 0.085,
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
 * Warm golden-tan corner shop with ONE clean unified body + parapet contour (zero overlapping
 * corner or fascia box seams), ONE clean exterior awning contour over red-and-cream stripes,
 * expressive BAKERY signage, and wide inviting display windows on all 4 facades.
 */
export function buildBakeryShop(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_bakery_shop';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Main warm golden-tan storefront block + flush 4-sided parapet merged into ONE outline assembly!
  const bodyW = 2.58;
  const bodyH = 2.04;
  const bodyD = 2.34;
  const bodyZ = -0.07;
  const parapetH = 0.24;
  const parapetWallT = 0.2;
  const parapetY = PLINTH_HEIGHT + bodyH + parapetH / 2;

  const shellAssembly = createOutlineAssembly();
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.plasterTan, {
    outlineAssembly: shellAssembly,
  });

  // Flush 4-sided parapet walls sitting cleanly atop the main wall plane (zero overlapping corner seams)
  addBox(group, bodyW, parapetH, parapetWallT, 0, parapetY, bodyZ + bodyD / 2 - parapetWallT / 2, P.plasterTanDark, {
    outlineAssembly: shellAssembly,
  });
  addBox(group, bodyW, parapetH, parapetWallT, 0, parapetY, bodyZ - bodyD / 2 + parapetWallT / 2, P.plasterTanDark, {
    outlineAssembly: shellAssembly,
  });
  addBox(
    group,
    parapetWallT,
    parapetH,
    bodyD - parapetWallT * 2,
    -bodyW / 2 + parapetWallT / 2,
    parapetY,
    bodyZ,
    P.plasterTanDark,
    { outlineAssembly: shellAssembly },
  );
  addBox(
    group,
    parapetWallT,
    parapetH,
    bodyD - parapetWallT * 2,
    bodyW / 2 - parapetWallT / 2,
    parapetY,
    bodyZ,
    P.plasterTanDark,
    { outlineAssembly: shellAssembly },
  );
  appendMergedBoxAssemblyOutlines(outlines, shellAssembly);

  // Subtle unoutlined architectural facade relief: dado base, corner pilasters, & cornice band
  addBox(group, bodyW + 0.06, 0.16, bodyD + 0.06, 0, PLINTH_HEIGHT + 0.08, bodyZ, P.plasterTanDark, {
    castShadow: false,
  });
  addCornerPilasters(
    group,
    bodyW / 2 - 0.01,
    bodyD / 2 - 0.01,
    bodyZ,
    PLINTH_HEIGHT + 0.16,
    bodyH - 0.22,
    0.13,
    P.plasterTanDark,
  );
  addBox(group, bodyW + 0.1, 0.08, bodyD + 0.1, 0, PLINTH_HEIGHT + bodyH - 0.02, bodyZ, P.plasterTanDark, {
    castShadow: false,
  });

  // Recessed warm roof deck + compact skylight/vent unit (single clean outline)
  addBox(group, bodyW - 0.4, 0.06, bodyD - 0.4, 0, PLINTH_HEIGHT + bodyH + 0.01, bodyZ, P.brickRoofDeck);
  const ventAssembly = createOutlineAssembly();
  addBox(group, 0.54, 0.2, 0.5, -0.46, PLINTH_HEIGHT + bodyH + 0.14, -0.42, P.waterTankBody, {
    outlineAssembly: ventAssembly,
  });
  addBox(group, 0.6, 0.06, 0.56, -0.46, PLINTH_HEIGHT + bodyH + 0.27, -0.42, P.brickParapet, {
    outlineAssembly: ventAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, ventAssembly, { includeConcave: false });

  // Red-and-cream striped sloped awning across front (+Z, reaching z = +1.46)
  // Stripes are unoutlined meshes; ONE unified outer awning assembly gives a single crisp silhouette!
  const stripeCount = 11;
  const awningWidth = 2.42;
  const stripeW = awningWidth / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -awningWidth / 2 + stripeW * (i + 0.5);
    const color = i % 2 === 0 ? P.bakeryAwningRed : P.bakeryAwningWhite;
    addBox(group, stripeW, 0.14, 0.24, sx, PLINTH_HEIGHT + 1.34, 1.2, color);
    addBox(group, stripeW, 0.14, 0.24, sx, PLINTH_HEIGHT + 1.22, 1.33, color);
    addBox(group, stripeW, 0.1, 0.06, sx, PLINTH_HEIGHT + 1.11, 1.43, color, { castShadow: false });
  }
  // Wooden awning header bar & side brackets (unoutlined so awning outline stays clean)
  addBox(group, awningWidth + 0.04, 0.06, 0.08, 0, PLINTH_HEIGHT + 1.43, 1.13, P.bakerySignWood, {
    castShadow: false,
  });
  for (const bx of [-awningWidth / 2 - 0.02, awningWidth / 2 + 0.02]) {
    addBox(group, 0.05, 0.2, 0.32, bx, PLINTH_HEIGHT + 1.19, 1.27, P.bakerySignWood, { castShadow: false });
  }
  // Single unified exterior outline contour for the entire awning assembly
  appendMergedBoxAssemblyOutlines(
    outlines,
    [
      { x: 0, y: PLINTH_HEIGHT + 1.34, z: 1.2, w: awningWidth, h: 0.14, d: 0.24 },
      { x: 0, y: PLINTH_HEIGHT + 1.22, z: 1.33, w: awningWidth, h: 0.14, d: 0.24 },
      { x: 0, y: PLINTH_HEIGHT + 1.11, z: 1.43, w: awningWidth, h: 0.1, d: 0.06 },
    ],
    { includeConcave: false },
  );

  // Separate cosmetic "BAKERY" facade signboard above the awning (strictly below roofTopY)
  addProceduralBakerySign(group, outlines, PLINTH_HEIGHT + 1.74, 1.12);

  // Front (+Z) shopfront entrance door + step + wide bright display windows
  addBox(group, 0.74, 0.1, 0.34, 0, PLINTH_HEIGHT + 0.05, 1.28, P.plinthStoneCool, {
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.09, 1.1, 0.56, 0.96, 1, {
    doorColor: P.doorWood,
    frameColor: P.bakerySignWood,
    glassWindow: true,
  });
  addFramedWindow(group, -0.78, PLINTH_HEIGHT + 0.6, 1.1, 0.66, 0.6, 'z', 1, {
    sillColor: P.bakerySignWood,
    frameColor: P.windowFrame,
    glassColor: P.windowGlassWarm,
  });
  addFramedWindow(group, 0.78, PLINTH_HEIGHT + 0.6, 1.1, 0.66, 0.6, 'z', 1, {
    sillColor: P.bakerySignWood,
    frameColor: P.windowFrame,
    glassColor: P.windowGlassWarm,
  });

  // Back (-Z) service door with small awning hood + rear bakery window
  addBox(group, 0.66, 0.1, 0.22, -0.58, PLINTH_HEIGHT + 0.05, bodyZ - bodyD / 2 - 0.11, P.plinthStoneCool, {
    castShadow: false,
  });
  addRecessedDoor(group, -0.58, PLINTH_HEIGHT + 0.08, bodyZ - bodyD / 2, 0.5, 0.9, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.bakerySignWood,
  });
  addBox(group, 0.74, 0.09, 0.24, -0.58, PLINTH_HEIGHT + 1.12, bodyZ - bodyD / 2 - 0.12, P.bakerySignWood, {
    outline: true,
    outlineCollector: outlines,
  });
  addFramedWindow(group, 0.58, PLINTH_HEIGHT + 0.74, bodyZ - bodyD / 2, 0.58, 0.5, 'z', -1, {
    sillColor: P.bakerySignWood,
  });

  // Left (-X) & Right (+X) side shop windows
  for (const sz of [-0.56, 0.42]) {
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 0.78, sz, 0.5, 0.54, 'x', -1, {
      sillColor: P.bakerySignWood,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 0.78, sz, 0.5, 0.54, 'x', 1, {
      sillColor: P.bakerySignWood,
    });
  }

  return finalizeBuilding(group, parapetY + parapetH / 2 + 0.06, outlines);
}

/**
 * 5. Red-Brick Apartment (`brick_apartment`) — Right-side 3-story building in reference.
 * Rich warm red-brick 3-story mass with light limestone floor bands, merged overhanging cornice
 * & 4-sided parapet, distinctive rooftop water tank + bulkhead, and crisp window grids on all 4 faces.
 */
export function buildBrickApartment(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_brick_apartment';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStoneCool);

  // Three-story rich brick mass + overhanging limestone cornice + 4-sided parapet merged cleanly!
  const bodyW = 2.58;
  const bodyH = 3.46;
  const bodyD = 2.38;
  const bodyZ = -0.02;
  const corniceH = 0.14;
  const corniceY = PLINTH_HEIGHT + bodyH + corniceH / 2;
  const parapetH = 0.22;
  const parapetT = 0.2;
  const parapetY = corniceY + corniceH / 2 + parapetH / 2;

  const shellAssembly = createOutlineAssembly();
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.brickMain, {
    outlineAssembly: shellAssembly,
  });
  addBox(group, bodyW + 0.18, corniceH, bodyD + 0.18, 0, corniceY, bodyZ, P.brickParapet, {
    outlineAssembly: shellAssembly,
  });
  addBox(group, bodyW + 0.08, parapetH, parapetT, 0, parapetY, bodyZ + bodyD / 2 + 0.04 - parapetT / 2, P.brickParapet, {
    outlineAssembly: shellAssembly,
  });
  addBox(group, bodyW + 0.08, parapetH, parapetT, 0, parapetY, bodyZ - bodyD / 2 - 0.04 + parapetT / 2, P.brickParapet, {
    outlineAssembly: shellAssembly,
  });
  addBox(
    group,
    parapetT,
    parapetH,
    bodyD + 0.08 - parapetT * 2,
    -(bodyW + 0.08) / 2 + parapetT / 2,
    parapetY,
    bodyZ,
    P.brickParapet,
    { outlineAssembly: shellAssembly },
  );
  addBox(
    group,
    parapetT,
    parapetH,
    bodyD + 0.08 - parapetT * 2,
    (bodyW + 0.08) / 2 - parapetT / 2,
    parapetY,
    bodyZ,
    P.brickParapet,
    { outlineAssembly: shellAssembly },
  );
  appendMergedBoxAssemblyOutlines(outlines, shellAssembly);

  // Brick corner pilasters & crisp light-stone floor belt courses
  addCornerPilasters(group, bodyW / 2 - 0.01, bodyD / 2 - 0.01, bodyZ, PLINTH_HEIGHT, bodyH, 0.14, P.brickTrim);
  addBox(group, bodyW + 0.08, 0.09, bodyD + 0.08, 0, PLINTH_HEIGHT + 1.15, bodyZ, P.brickParapet, {
    castShadow: false,
  });
  addBox(group, bodyW + 0.08, 0.09, bodyD + 0.08, 0, PLINTH_HEIGHT + 2.31, bodyZ, P.brickParapet, {
    castShadow: false,
  });

  // Recessed flat roof deck
  const roofDeckY = PLINTH_HEIGHT + bodyH + 0.08;
  addBox(group, bodyW - 0.3, 0.08, bodyD - 0.3, 0, roofDeckY - 0.02, bodyZ, P.brickRoofDeck);

  // Rooftop water tank (back-left) on 4 support legs (merged tank + conical cap outline)
  const tankX = -0.62;
  const tankZ = -0.38;
  for (const [lx, lz] of [
    [-0.17, -0.17],
    [0.17, -0.17],
    [-0.17, 0.17],
    [0.17, 0.17],
  ] as const) {
    addBox(group, 0.08, 0.3, 0.08, tankX + lx, roofDeckY + 0.15, tankZ + lz, P.waterTankBand);
  }
  const tankAssembly = createOutlineAssembly();
  addBox(group, 0.56, 0.58, 0.56, tankX, roofDeckY + 0.57, tankZ, P.waterTankBody, {
    outlineAssembly: tankAssembly,
  });
  addBox(group, 0.44, 0.14, 0.44, tankX, roofDeckY + 0.93, tankZ, P.waterTankBand, {
    outlineAssembly: tankAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, tankAssembly, { includeConcave: false });
  addBox(group, 0.6, 0.065, 0.6, tankX, roofDeckY + 0.4, tankZ, P.waterTankBand, { castShadow: false });
  addBox(group, 0.6, 0.065, 0.6, tankX, roofDeckY + 0.69, tankZ, P.waterTankBand, { castShadow: false });
  addBox(group, 0.2, 0.09, 0.2, tankX, roofDeckY + 1.04, tankZ, P.waterTankBand);

  // Rooftop stairwell bulkhead (back-right, merged) + front-right HVAC unit
  const bulkheadAssembly = createOutlineAssembly();
  addBox(group, 0.54, 0.56, 0.52, 0.64, roofDeckY + 0.28, -0.4, P.waterTankBody, {
    outlineAssembly: bulkheadAssembly,
  });
  addBox(group, 0.6, 0.09, 0.58, 0.64, roofDeckY + 0.6, -0.4, P.brickParapet, {
    outlineAssembly: bulkheadAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, bulkheadAssembly, { includeConcave: false });
  addBox(group, 0.3, 0.28, 0.06, 0.64, roofDeckY + 0.28, -0.13, P.rooftopVent, { castShadow: false });
  addBox(group, 0.44, 0.22, 0.36, 0.56, roofDeckY + 0.11, 0.46, P.rooftopVent, {
    outline: true,
    outlineCollector: outlines,
  });

  // Stately stone-framed front (+Z) entrance portico + steps (merged)
  const entranceAssembly = createOutlineAssembly();
  addBox(group, 0.86, 0.12, 0.32, 0, PLINTH_HEIGHT + 0.06, 1.32, P.brickParapet, {
    outlineAssembly: entranceAssembly,
    castShadow: false,
  });
  addBox(group, 0.82, 1.04, 0.14, 0, PLINTH_HEIGHT + 0.54, bodyZ + bodyD / 2 + 0.04, P.brickParapet, {
    outlineAssembly: entranceAssembly,
    castShadow: false,
  });
  addBox(group, 0.92, 0.1, 0.2, 0, PLINTH_HEIGHT + 1.09, bodyZ + bodyD / 2 + 0.06, P.brickParapet, {
    outlineAssembly: entranceAssembly,
    castShadow: false,
  });
  appendMergedBoxAssemblyOutlines(outlines, entranceAssembly, { includeConcave: false });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.1, bodyZ + bodyD / 2 + 0.08, 0.52, 0.86, 1, {
    doorColor: P.doorWoodDark,
    frameColor: P.brickParapet,
  });

  // Regular 3x3 window grids on BOTH front (+Z) and back (-Z) facades
  const floorYs = [PLINTH_HEIGHT + 0.58, PLINTH_HEIGHT + 1.74, PLINTH_HEIGHT + 2.9];
  const colXs = [-0.82, 0, 0.82];
  for (let f = 0; f < floorYs.length; f++) {
    for (const cx of colXs) {
      if (!(f === 0 && cx === 0)) {
        addFramedWindow(group, cx, floorYs[f]!, bodyZ + bodyD / 2, 0.38, 0.52, 'z', 1, {
          sillColor: P.brickParapet,
          lintelColor: P.brickParapet,
        });
        addFramedWindow(group, cx, floorYs[f]!, bodyZ - bodyD / 2, 0.38, 0.52, 'z', -1, {
          sillColor: P.brickParapet,
          lintelColor: P.brickParapet,
        });
      }
    }
  }
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.08, bodyZ - bodyD / 2, 0.5, 0.86, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.brickParapet,
  });

  // Regular 2x3 window grids on left (-X) and right (+X) facades
  const sideZs = [-0.52, 0.46];
  for (const fy of floorYs) {
    for (const sz of sideZs) {
      addFramedWindow(group, -bodyW / 2, fy, sz, 0.38, 0.52, 'x', -1, {
        sillColor: P.brickParapet,
        lintelColor: P.brickParapet,
      });
      addFramedWindow(group, bodyW / 2, fy, sz, 0.38, 0.52, 'x', 1, {
        sillColor: P.brickParapet,
        lintelColor: P.brickParapet,
      });
    }
  }

  return finalizeBuilding(group, roofDeckY + 1.1, outlines);
}

/** Add a large, high-contrast clock face (dark rim, bright dial, bold 12 & 3 hands) on a tower Z face. */
function addClockFace(
  group: THREE.Group,
  outlines: number[],
  y: number,
  z: number,
  facingSign: 1 | -1,
): void {
  addBox(group, 0.78, 0.78, 0.1, 0, y, z, P.civicClockRim, {
    castShadow: false,
    outline: true,
    outlineCollector: outlines,
  });
  addBox(group, 0.64, 0.64, 0.08, 0, y, z + 0.03 * facingSign, P.civicClockFace, { castShadow: false });
  // Bold 12 o'clock minute hand + 3 o'clock hour hand + center pin
  addBox(group, 0.065, 0.25, 0.045, 0, y + 0.095, z + 0.072 * facingSign, P.civicClockRim, { castShadow: false });
  addBox(group, 0.19, 0.065, 0.045, 0.075 * facingSign, y, z + 0.072 * facingSign, P.civicClockRim, {
    castShadow: false,
  });
}

/**
 * 6. Civic Clock Hall (`clock_hall`) — Building F in reference.
 * Warm sunlit apricot-sandstone civic wings with crisp ivory-limestone pilasters & cornice,
 * grand columned portico with stepped pediment & flanking hedges, and proud central clock tower
 * with oversized high-contrast clock faces on front & back.
 */
export function buildClockHall(): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'model_clock_hall';
  const outlines = createOutlineCollector();
  addSharedPlinth(group, outlines, P.plinthStone);

  // Main symmetrical civic hall wings + cornice + parapet merged cleanly
  const bodyW = 2.64;
  const bodyH = 1.56;
  const bodyD = 2.06;
  const bodyZ = -0.11;

  const hallAssembly = createOutlineAssembly();
  addBox(group, bodyW, bodyH, bodyD, 0, PLINTH_HEIGHT + bodyH / 2, bodyZ, P.civicWall, {
    outlineAssembly: hallAssembly,
  });
  addBox(group, bodyW + 0.14, 0.14, bodyD + 0.14, 0, PLINTH_HEIGHT + bodyH + 0.07, bodyZ, P.civicStone, {
    outlineAssembly: hallAssembly,
  });
  addBox(group, bodyW + 0.04, 0.12, bodyD + 0.04, 0, PLINTH_HEIGHT + bodyH + 0.2, bodyZ, P.civicWallShade, {
    outlineAssembly: hallAssembly,
  });
  addBox(group, bodyW + 0.12, 0.09, bodyD + 0.12, 0, PLINTH_HEIGHT + bodyH + 0.305, bodyZ, P.civicStone, {
    outlineAssembly: hallAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, hallAssembly, { includeConcave: false });

  addCornerPilasters(group, bodyW / 2 - 0.01, bodyD / 2 - 0.01, bodyZ, PLINTH_HEIGHT, bodyH, 0.14, P.civicStone);

  // Front (+Z) grand classical entrance portico: wide 2-tier steps + columns + merged pediment
  const stepsAssembly = createOutlineAssembly();
  addBox(group, 1.24, 0.16, 0.48, 0, PLINTH_HEIGHT + 0.08, 1.14, P.civicStone, {
    outlineAssembly: stepsAssembly,
  });
  addBox(group, 0.98, 0.08, 0.22, 0, PLINTH_HEIGHT + 0.04, 1.39, P.plinthStoneCool, {
    outlineAssembly: stepsAssembly,
    castShadow: false,
  });
  appendMergedBoxAssemblyOutlines(outlines, stepsAssembly, { includeConcave: false });

  for (const cx of [-0.46, 0.46]) {
    addBox(group, 0.19, 1.18, 0.19, cx, PLINTH_HEIGHT + 0.75, 1.24, P.civicStone, {
      outline: true,
      outlineCollector: outlines,
    });
    addBox(group, 0.25, 0.09, 0.25, cx, PLINTH_HEIGHT + 0.2, 1.24, P.civicStone, { castShadow: false });
    addBox(group, 0.25, 0.09, 0.25, cx, PLINTH_HEIGHT + 1.3, 1.24, P.civicStone, { castShadow: false });
  }
  const pedimentAssembly = createOutlineAssembly();
  addBox(group, 1.34, 0.22, 0.56, 0, PLINTH_HEIGHT + 1.46, 1.12, P.civicStone, {
    outlineAssembly: pedimentAssembly,
  });
  addBox(group, 0.98, 0.17, 0.44, 0, PLINTH_HEIGHT + 1.655, 1.12, P.civicStone, {
    outlineAssembly: pedimentAssembly,
  });
  addBox(group, 0.56, 0.14, 0.36, 0, PLINTH_HEIGHT + 1.81, 1.12, P.civicStone, {
    outlineAssembly: pedimentAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, pedimentAssembly, { includeConcave: false });

  // Lush bright-green clipped-hedge planters flanking the front portico
  for (const hx of [-1.0, 1.0]) {
    const hedgeAssembly = createOutlineAssembly();
    addBox(group, 0.58, 0.28, 0.36, hx, PLINTH_HEIGHT + 0.14, 1.16, P.hedgeBase, {
      outlineAssembly: hedgeAssembly,
    });
    addBox(group, 0.52, 0.13, 0.3, hx, PLINTH_HEIGHT + 0.345, 1.16, P.hedgeTop, {
      outlineAssembly: hedgeAssembly,
      castShadow: false,
    });
    appendMergedBoxAssemblyOutlines(outlines, hedgeAssembly, { includeConcave: false });
  }

  // Front double civic doors + larger flanking wing windows
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.16, bodyZ + bodyD / 2, 0.6, 0.98, 1, {
    doorColor: P.doorWoodDark,
    frameColor: P.civicStone,
  });
  addFramedWindow(group, -0.94, PLINTH_HEIGHT + 0.84, bodyZ + bodyD / 2, 0.42, 0.6, 'z', 1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });
  addFramedWindow(group, 0.94, PLINTH_HEIGHT + 0.84, bodyZ + bodyD / 2, 0.42, 0.6, 'z', 1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });

  // Back (-Z) symmetrical civic rear bay
  addBox(group, 0.88, 0.1, 0.24, 0, PLINTH_HEIGHT + 0.05, bodyZ - bodyD / 2 - 0.12, P.civicStone, {
    castShadow: false,
  });
  addRecessedDoor(group, 0, PLINTH_HEIGHT + 0.1, bodyZ - bodyD / 2, 0.56, 0.94, -1, {
    doorColor: P.doorWoodDark,
    frameColor: P.civicStone,
  });
  addFramedWindow(group, -0.94, PLINTH_HEIGHT + 0.84, bodyZ - bodyD / 2, 0.42, 0.6, 'z', -1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });
  addFramedWindow(group, 0.94, PLINTH_HEIGHT + 0.84, bodyZ - bodyD / 2, 0.42, 0.6, 'z', -1, {
    sillColor: P.civicStone,
    lintelColor: P.civicStone,
  });

  // Left (-X) & Right (+X) side wings: 2 tall civic windows per side
  for (const sz of [-0.56, 0.34]) {
    addFramedWindow(group, -bodyW / 2, PLINTH_HEIGHT + 0.84, sz, 0.42, 0.6, 'x', -1, {
      sillColor: P.civicStone,
      lintelColor: P.civicStone,
    });
    addFramedWindow(group, bodyW / 2, PLINTH_HEIGHT + 0.84, sz, 0.42, 0.6, 'x', 1, {
      sillColor: P.civicStone,
      lintelColor: P.civicStone,
    });
  }

  // Prominent central clock tower rising above the civic roofline (merged tower + cornice + cupola)
  const towerBaseY = PLINTH_HEIGHT + bodyH + 0.35;
  const towerW = 1.24;
  const towerH = 1.22;
  const towerZ = -0.04;
  const towerAssembly = createOutlineAssembly();
  addBox(group, towerW, towerH, towerW, 0, towerBaseY + towerH / 2, towerZ, P.civicWall, {
    outlineAssembly: towerAssembly,
  });
  addBox(group, towerW + 0.18, 0.14, towerW + 0.18, 0, towerBaseY + towerH + 0.07, towerZ, P.civicStone, {
    outlineAssembly: towerAssembly,
  });
  addBox(group, 0.94, 0.18, 0.94, 0, towerBaseY + towerH + 0.23, towerZ, P.civicWallShade, {
    outlineAssembly: towerAssembly,
  });
  addBox(group, 0.52, 0.12, 0.52, 0, towerBaseY + towerH + 0.38, towerZ, P.civicStone, {
    outlineAssembly: towerAssembly,
  });
  appendMergedBoxAssemblyOutlines(outlines, towerAssembly, { includeConcave: false });

  addCornerPilasters(group, towerW / 2 - 0.01, towerW / 2 - 0.01, towerZ, towerBaseY, towerH, 0.11, P.civicStone);

  // Large high-contrast clock faces on BOTH front (+Z) and back (-Z) of the clock tower
  const clockY = towerBaseY + towerH * 0.52;
  addClockFace(group, outlines, clockY, towerZ + towerW / 2 + 0.02, 1);
  addClockFace(group, outlines, clockY, towerZ - towerW / 2 - 0.02, -1);

  // Side belfry louver openings on left (-X) and right (+X)
  addFramedWindow(group, -towerW / 2, clockY, towerZ, 0.38, 0.48, 'x', -1, {
    sillColor: P.civicStone,
    frameColor: P.civicStone,
  });
  addFramedWindow(group, towerW / 2, clockY, towerZ, 0.38, 0.48, 'x', 1, {
    sillColor: P.civicStone,
    frameColor: P.civicStone,
  });

  // Neutral architectural rooftop finial mast
  addBox(group, 0.09, 0.34, 0.09, 0, towerBaseY + towerH + 0.61, towerZ, P.civicFinial);

  return finalizeBuilding(group, towerBaseY + towerH + 0.8, outlines);
}
