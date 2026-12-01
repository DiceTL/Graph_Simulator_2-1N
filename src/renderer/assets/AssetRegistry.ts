import {
  DEFAULT_BUILDING_STYLE_ID,
  STARTER_BUILDING_STYLE_IDS,
} from '../../core/graph/index.ts';
import {
  buildBakeryShop,
  buildBrickApartment,
  buildClockHall,
  buildSteppedTownhouse,
  buildTerracottaCottage,
  buildTimberHouse,
} from './buildings.ts';
import {
  SHARED_BUILDING_FOOTPRINT,
  SHARED_ENTRANCE_ANCHOR,
  type BuildingAssetDefinition,
  type BuildingBuildResult,
} from './types.ts';

/**
 * Swappable `AssetRegistry` keyed by `buildingStyleId` (ADR-008).
 * Enables procedural v1 builders today and drop-in `.glb` overrides later
 * without changing the pure graph model, road router, or scene manager.
 */
export class AssetRegistry {
  private readonly buildings = new Map<string, BuildingAssetDefinition>();

  public registerBuilding(definition: BuildingAssetDefinition): void {
    this.buildings.set(definition.id, definition);
  }

  public getBuilding(styleId: string): BuildingAssetDefinition | undefined {
    return this.buildings.get(styleId);
  }

  public hasBuilding(styleId: string): boolean {
    return this.buildings.has(styleId);
  }

  public listBuildingStyleIds(): readonly string[] {
    return Array.from(this.buildings.keys());
  }

  public buildBuilding(styleId: string): BuildingBuildResult {
    const entry =
      this.buildings.get(styleId) ??
      this.buildings.get(DEFAULT_BUILDING_STYLE_ID) ??
      this.buildings.values().next().value;

    if (!entry) {
      throw new Error(`AssetRegistry has no registered building styles (requested "${styleId}").`);
    }
    return entry.build();
  }
}

/** Create a registry pre-populated with the 6 locked starter voxel building styles. */
export function createDefaultAssetRegistry(): AssetRegistry {
  const registry = new AssetRegistry();

  const definitions: readonly BuildingAssetDefinition[] = [
    {
      id: STARTER_BUILDING_STYLE_IDS[0],
      displayName: 'Terracotta Cottage',
      footprint: SHARED_BUILDING_FOOTPRINT,
      entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      build: buildTerracottaCottage,
    },
    {
      id: STARTER_BUILDING_STYLE_IDS[1],
      displayName: 'Timber-Framed House',
      footprint: SHARED_BUILDING_FOOTPRINT,
      entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      build: buildTimberHouse,
    },
    {
      id: STARTER_BUILDING_STYLE_IDS[2],
      displayName: 'Stepped-Gable Townhouse',
      footprint: SHARED_BUILDING_FOOTPRINT,
      entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      build: buildSteppedTownhouse,
    },
    {
      id: STARTER_BUILDING_STYLE_IDS[3],
      displayName: 'Bakery Storefront',
      footprint: SHARED_BUILDING_FOOTPRINT,
      entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      build: buildBakeryShop,
    },
    {
      id: STARTER_BUILDING_STYLE_IDS[4],
      displayName: 'Red-Brick Apartment',
      footprint: SHARED_BUILDING_FOOTPRINT,
      entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      build: buildBrickApartment,
    },
    {
      id: STARTER_BUILDING_STYLE_IDS[5],
      displayName: 'Civic Clock Hall',
      footprint: SHARED_BUILDING_FOOTPRINT,
      entranceAnchor: SHARED_ENTRANCE_ANCHOR,
      build: buildClockHall,
    },
  ];

  for (const def of definitions) {
    registry.registerBuilding(def);
  }

  return registry;
}

export const defaultAssetRegistry = createDefaultAssetRegistry();
