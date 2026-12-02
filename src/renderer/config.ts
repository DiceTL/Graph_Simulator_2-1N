import { DEFAULT_BUILDABLE_AREA } from '../core/routing/index.ts';

/**
 * Centralized warm miniature-town palette, terrain geometry, and lighting tokens
 * aligned with `docs/design-system.md` and ADR-007.
 */
export const RENDERER_PALETTE = {
  bgCanvas: 0xe8dfc5,
  terrainGround: 0xc7cc8a,
  terrainBorder: 0x8fa654,
  terrainRim: 0xa87b4c,
  terrainGrid: 0x868f52,

  // Shared building materials
  plinthStone: 0xc8bfb0,
  plinthStoneCool: 0xc3b9a8,
  plasterCream: 0xefe3cd,
  plasterWarm: 0xe8d6b8,
  plasterIvory: 0xede5d2,
  plasterTan: 0xdfb67f,
  plasterTanDark: 0xd1a266,
  windowGlass: 0x485b66,
  windowFrame: 0xf4eee2,
  windowSill: 0xd8d0c2,
  doorWood: 0x6f472b,
  doorWoodDark: 0x5b3922,

  // Building-specific accents
  terracottaLight: 0xc96640,
  terracottaMid: 0xb95734,
  terracottaDark: 0xa6492a,
  terracottaDeep: 0x943f23,
  cottageDoorTeal: 0x3b7a75,
  chimneyStone: 0x9c8f81,
  chimneyCap: 0x73695f,

  timberBeam: 0x5c3e29,
  timberRoofLight: 0x634632,
  timberRoofMid: 0x543b2a,
  timberRoofDark: 0x473123,

  gableRoofLight: 0xcab692,
  gableRoofMid: 0xbba47d,
  gableCoping: 0xf4efe3,

  bakeryAwningRed: 0xc94a3c,
  bakeryAwningWhite: 0xf6f0e4,
  bakerySignWood: 0x7c4f2b,
  bakerySignFace: 0xf5e8cf,
  bakerySignText: 0x4f321c,

  brickMain: 0xa95641,
  brickTrim: 0x8f4533,
  brickParapet: 0xd9d1c3,
  brickRoofDeck: 0xb7afa2,
  waterTankBody: 0x9c968c,
  waterTankBand: 0x726d65,
  rooftopVent: 0x5c6e7b,

  civicWall: 0xdb9e6b,
  civicWallShade: 0xcc8e5b,
  civicStone: 0xefe8da,
  civicClockFace: 0xfaf6ee,
  civicClockRim: 0x3b3630,
  civicFinial: 0x7a6955,

  // Perimeter foliage & props
  foliageLight: 0x7aaa55,
  foliageMid: 0x6b9a4a,
  foliageDark: 0x5a8a3c,
  hedgeBase: 0x4d7836,
  hedgeTop: 0x5d8b42,
  trunkWood: 0x6c4a2e,
  trunkWoodDark: 0x5c3e26,
  planterWood: 0x8d6542,
  planterSoil: 0x5c442e,
  flowerPink: 0xe67da0,
  flowerPurple: 0xa67ac6,
  flowerWhite: 0xfaf5e8,
  flowerYellow: 0xf1c74a,
  rockLight: 0x939087,
  rockDark: 0x7d7a72,
} as const;

export const VOXEL_MATERIAL_DEFAULTS = {
  roughness: 0.86,
  foliageRoughness: 0.9,
  metalness: 0.03,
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
