import { DEFAULT_BUILDABLE_AREA } from '../core/routing/index.ts';

/**
 * Centralized warm miniature-town palette, terrain geometry, and lighting tokens
 * aligned with `docs/design-system.md` and ADR-007.
 */
export const RENDERER_PALETTE = {
  bgCanvas: 0xe8dfc5,
  terrainGround: 0xc5cd82,
  terrainBorder: 0x8eab4a,
  terrainRim: 0xb6844d,
  terrainGrid: 0x85904e,

  // Roads & curbs
  roadAsphalt: 0x8d887f,
  roadCurb: 0xe6e0d2,
  roadMarking: 0xfaf7f0,

  // Shared building materials
  plinthStone: 0xd9d1c2,
  plinthStoneCool: 0xd0c7b6,
  plasterCream: 0xf7ecd6,
  plasterWarm: 0xf0dcba,
  plasterIvory: 0xf8f1e0,
  plasterTan: 0xebb873,
  plasterTanDark: 0xd69a4e,
  windowGlass: 0x3b596b,
  windowGlassWarm: 0x4c6878,
  windowFrame: 0xfaf5ea,
  windowSill: 0xe6dfd0,
  doorWood: 0x7c4c2a,
  doorWoodDark: 0x623b20,

  // Building-specific accents
  terracottaLight: 0xe06e3a,
  terracottaMid: 0xce5d2c,
  terracottaDark: 0xba4d22,
  terracottaDeep: 0xa23f1a,
  cottageWall: 0xe6bb82,
  cottageWallTrim: 0xc9965b,
  cottageDoorTeal: 0x2b8c7e,
  chimneyStone: 0xb3a594,
  chimneyCap: 0x85786b,

  timberBeam: 0x644026,
  timberRoofLight: 0x8c6242,
  timberRoofMid: 0x785236,
  timberRoofDark: 0x65432b,

  gableRoofLight: 0xd9c094,
  gableRoofMid: 0xc8ac7c,
  gableCoping: 0xfbf6ea,

  bakeryAwningRed: 0xdc4437,
  bakeryAwningWhite: 0xfcf7ed,
  bakerySignWood: 0x875329,
  bakerySignFace: 0xfbf0d9,
  bakerySignText: 0x523118,

  brickMain: 0xc2593e,
  brickTrim: 0xa1442d,
  brickParapet: 0xe8e1d3,
  brickRoofDeck: 0xc4bbb0,
  waterTankBody: 0xb2aba0,
  waterTankBand: 0x7e776e,
  rooftopVent: 0x5b7385,

  civicWall: 0xe39e66,
  civicWallShade: 0xd18a52,
  civicStone: 0xf8f3e8,
  civicClockFace: 0xfffcf5,
  civicClockRim: 0x342f2a,
  civicFinial: 0x7e6b54,

  // Perimeter foliage & props
  foliageLight: 0x84bb4c,
  foliageMid: 0x6ea43d,
  foliageDark: 0x588c2f,
  hedgeBase: 0x538632,
  hedgeTop: 0x689e3e,
  trunkWood: 0x7a5230,
  trunkWoodDark: 0x654225,
  planterWood: 0x9b6e45,
  planterSoil: 0x664930,
  flowerPink: 0xf078a0,
  flowerPurple: 0xb17cd6,
  flowerWhite: 0xfffaf0,
  flowerYellow: 0xf7cf43,
  rockLight: 0xa4a096,
  rockDark: 0x8a867c,
} as const;

export const VOXEL_MATERIAL_DEFAULTS = {
  roughness: 0.84,
  foliageRoughness: 0.88,
  metalness: 0.02,
} as const;

export interface TerrainDimensions {
  readonly buildableWidth: number;
  readonly buildableDepth: number;
  readonly borderWidth: number;
  readonly rimThickness: number;
}

/**
 * Diorama platform dimensions (derived from core `DEFAULT_BUILDABLE_AREA` for spatial consistency):
 * - Central buildable plot: 34 x 24 (x in [-17, 17], z in [-12, 12], area = 816 sq units)
 * - Perimeter grass strip: 1.9 units wide on every side (outer 37.8 x 27.8)
 * - Wood diorama rim: 0.45 units wider per side (outer 38.7 x 28.7)
 */
export const DEFAULT_TERRAIN_DIMENSIONS: TerrainDimensions = {
  buildableWidth: DEFAULT_BUILDABLE_AREA.width,
  buildableDepth: DEFAULT_BUILDABLE_AREA.depth,
  borderWidth: 1.9,
  rimThickness: 0.45,
} as const;
