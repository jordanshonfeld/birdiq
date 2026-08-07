import { describe, expect, it } from "vitest";

import challengeCatalog from "../data/challenge/catalog.json";
import regionalCatalog from "../data/regions/all-regions.json";
import { ebirdSpeciesUrl } from "../app/domain/ebird";

describe("eBird species links", () => {
  it("links Golden-winged Warbler to its eBird species page", () => {
    expect(ebirdSpeciesUrl("Vermivora chrysoptera")).toBe(
      "https://ebird.org/species/gowwar?continue",
    );
  });

  it("covers every species available to challenge and custom practice", () => {
    const birds = [
      ...regionalCatalog.species,
      ...challengeCatalog.pools.northAmerica,
      ...challengeCatalog.pools.outsideNorthAmerica,
    ];
    const missing = birds.filter(
      (bird) => !ebirdSpeciesUrl(bird.scientificName),
    );

    expect(missing).toEqual([]);
  });
});
