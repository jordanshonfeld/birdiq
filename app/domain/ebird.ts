import speciesCodeData from "../../data/ebird-species-codes.json";

interface EbirdSpeciesCodeData {
  version: 1;
  generatedAt: string;
  source: string;
  speciesCount: number;
  codes: Record<string, string>;
}

const speciesCodes = (speciesCodeData as EbirdSpeciesCodeData).codes;

export function ebirdSpeciesUrl(scientificName: string) {
  const speciesCode = speciesCodes[scientificName];
  return speciesCode
    ? `https://ebird.org/species/${encodeURIComponent(speciesCode)}?continue`
    : undefined;
}
