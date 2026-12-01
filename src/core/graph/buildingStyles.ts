/**
 * Locked v1 starter building style IDs (persisted in `Vertex.buildingStyleId`).
 * Pure graph-domain constant — zero renderer/Three.js dependencies.
 */
export const STARTER_BUILDING_STYLE_IDS = [
  'cottage_terracotta',
  'timber_house',
  'stepped_townhouse',
  'bakery_shop',
  'brick_apartment',
  'clock_hall',
] as const;

export type BuildingStyleId = (typeof STARTER_BUILDING_STYLE_IDS)[number];

export function isStarterBuildingStyleId(value: string): value is BuildingStyleId {
  return (STARTER_BUILDING_STYLE_IDS as readonly string[]).includes(value);
}

/**
 * Deterministically choose the next building style without immediately repeating
 * `previousStyleId` whenever at least two styles are available.
 */
export function pickNextBuildingStyleId(
  previousStyleId?: string | null,
  availableStyles: readonly string[] = STARTER_BUILDING_STYLE_IDS,
): string {
  if (availableStyles.length === 0) {
    return STARTER_BUILDING_STYLE_IDS[0];
  }
  if (availableStyles.length === 1) {
    return availableStyles[0]!;
  }

  if (!previousStyleId) {
    return availableStyles[0]!;
  }

  const prevIndex = availableStyles.indexOf(previousStyleId);
  if (prevIndex === -1) {
    return availableStyles[0]!;
  }

  return availableStyles[(prevIndex + 1) % availableStyles.length]!;
}
