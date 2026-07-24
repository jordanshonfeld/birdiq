import catalogData from "../../data/midwest-birds.json";
import type { BirdCatalog, BirdSpecies } from "./types";

export const catalog = catalogData as BirdCatalog;
export const birds = catalog.species;

export const birdsById = new Map<string, BirdSpecies>(
  birds.map((bird) => [bird.id, bird]),
);

export function getBird(speciesId: string) {
  return birdsById.get(speciesId);
}
