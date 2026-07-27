import { describe, expect, it } from "vitest";
import allRegions from "../data/regions/all-regions.json";
import manifest from "../data/regions/index.json";
import alaska from "../data/regions/us-alaska.json";
import hawaii from "../data/regions/us-hawaii.json";
import midwest from "../data/regions/us-midwest.json";
import northeast from "../data/regions/us-northeast.json";
import south from "../data/regions/us-south.json";
import west from "../data/regions/us-west.json";

const geographicCatalogs = [northeast, midwest, south, west, alaska, hawaii];
const catalogs = [allRegions, ...geographicCatalogs];

describe("regional catalog manifest", () => {
  it("offers six broad US regions plus a combined study pack", () => {
    expect(manifest.defaultRegionId).toBe("us-midwest");
    expect(manifest.regions).toHaveLength(7);
    expect(new Set(manifest.regions.map((region) => region.id)).size).toBe(7);
    expect(manifest.regions[0].id).toBe("all-regions");
  });

  it("keeps catalog counts synchronized with the manifest", () => {
    for (const catalog of catalogs) {
      const definition = manifest.regions.find((region) => region.id === catalog.id);
      expect(definition?.expandedSpeciesCount).toBe(catalog.species.length);
      expect(definition?.coreSpeciesCount).toBe(
        catalog.species.filter((bird) => bird.tier === "core").length,
      );
    }
  });
});

describe("regional bird catalogs", () => {
  it("contains a viable core and expanded pool in every region", () => {
    for (const catalog of catalogs) {
      const coreCount = catalog.species.filter((bird) => bird.tier === "core").length;
      expect(coreCount).toBeGreaterThan(50);
      expect(catalog.species.length).toBeGreaterThanOrEqual(coreCount);
    }
  });

  it("uses stable, unique identifiers within every catalog", () => {
    for (const catalog of catalogs) {
      expect(new Set(catalog.species.map((bird) => bird.id)).size).toBe(
        catalog.species.length,
      );
      expect(new Set(catalog.species.map((bird) => bird.commonName)).size).toBe(
        catalog.species.length,
      );
    }
  });

  it("preserves the existing twelve-state Midwest definition and curation", () => {
    expect(midwest.geographicUnits).toHaveLength(12);
    const names = new Set(midwest.species.map((bird) => bird.commonName));
    expect(names.has("American Robin")).toBe(true);
    expect(names.has("Blackpoll Warbler")).toBe(true);
    expect(names.has("Sandhill Crane")).toBe(true);
    expect(names.has("American Flamingo")).toBe(false);
    expect(names.has("Brown Booby")).toBe(false);
  });

  it("deduplicates species across every geographic region", () => {
    const geographicIds = new Set(
      geographicCatalogs.flatMap((catalog) => catalog.species.map((bird) => bird.id)),
    );
    expect(allRegions.species).toHaveLength(geographicIds.size);
    expect(new Set(allRegions.species.map((bird) => bird.id))).toEqual(geographicIds);
    expect(allRegions.geographicUnits).toHaveLength(51);
  });
});
