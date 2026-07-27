import manifestData from "../../data/regions/index.json";
import type {
  BirdCatalog,
  BirdSpecies,
  RegionDefinition,
  RegionManifest,
  StudyTier,
} from "./types";

export const regionManifest = manifestData as RegionManifest;
export const DEFAULT_REGION_ID = regionManifest.defaultRegionId;
export const regions = regionManifest.regions;

const catalogLoaders: Record<string, () => Promise<{ default: unknown }>> = {
  "all-regions": () => import("../../data/regions/all-regions.json"),
  "us-northeast": () => import("../../data/regions/us-northeast.json"),
  "us-midwest": () => import("../../data/regions/us-midwest.json"),
  "us-south": () => import("../../data/regions/us-south.json"),
  "us-west": () => import("../../data/regions/us-west.json"),
  "us-alaska": () => import("../../data/regions/us-alaska.json"),
  "us-hawaii": () => import("../../data/regions/us-hawaii.json"),
};

const catalogCache = new Map<string, Promise<BirdCatalog>>();

export function getRegion(regionId: string): RegionDefinition | undefined {
  return regions.find((region) => region.id === regionId);
}

export function loadRegionCatalog(regionId: string): Promise<BirdCatalog> {
  const existing = catalogCache.get(regionId);
  if (existing) return existing;
  const loader = catalogLoaders[regionId];
  if (!loader) return Promise.reject(new Error(`Unknown region: ${regionId}`));
  const request = loader()
    .then((module) => module.default as BirdCatalog)
    .catch((error) => {
      catalogCache.delete(regionId);
      throw error;
    });
  catalogCache.set(regionId, request);
  return request;
}

export function birdsForTier(catalog: BirdCatalog, tier: StudyTier): BirdSpecies[] {
  return tier === "core"
    ? catalog.species.filter((bird) => bird.tier === "core")
    : catalog.species;
}

export function getBird(catalog: BirdCatalog | undefined, speciesId: string) {
  return catalog?.species.find((bird) => bird.id === speciesId);
}
