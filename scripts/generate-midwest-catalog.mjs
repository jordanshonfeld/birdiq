import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const API_ROOT = "https://api.inaturalist.org/v1";
const STATES = [
  "Illinois",
  "Indiana",
  "Iowa",
  "Kansas",
  "Michigan",
  "Minnesota",
  "Missouri",
  "Nebraska",
  "North Dakota",
  "Ohio",
  "South Dakota",
  "Wisconsin",
];

const OUTPUT = path.resolve("data/midwest-birds.json");
const MIN_TOTAL_OBSERVATIONS = 50;
const MIN_SINGLE_STATE_OBSERVATIONS = 25;
const EXCLUDED_ACCIDENTALS = new Set([
  "American Dipper",
  "American Flamingo",
  "Ancient Murrelet",
  "Black-headed Gull",
  "Black-chinned Hummingbird",
  "Broad-tailed Hummingbird",
  "Brown Booby",
  "Brown Pelican",
  "European Goldfinch",
  "Glossy Ibis",
  "Helmeted Guineafowl",
  "Indian Peafowl",
  "Kelp Gull",
  "King Eider",
  "Limpkin",
  "Northern Wheatear",
  "Pacific Loon",
  "Painted Bunting",
  "Purple Gallinule",
  "Purple Sandpiper",
  "Roseate Spoonbill",
  "Ross's Gull",
  "Ruff",
  "Rufous Hummingbird",
  "Sage Thrasher",
  "Swallow-tailed Kite",
  "Tricolored Heron",
  "Tufted Duck",
  "Varied Thrush",
  "Western Tanager",
  "Wood Stork",
]);

async function getJson(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "BirdIQ bird study catalog generator" },
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${url}`);
  }
  return response.json();
}

async function resolveStatePlace(state) {
  const url = `${API_ROOT}/places/autocomplete?q=${encodeURIComponent(state)}&per_page=20`;
  const payload = await getJson(url);
  const place = payload.results.find(
    (candidate) =>
      candidate.name === state &&
      candidate.display_name === `${state}, US` &&
      candidate.place_type === 8,
  );
  if (!place) throw new Error(`Could not resolve iNaturalist place for ${state}`);
  return place;
}

async function fetchSpeciesCounts(place) {
  const query = new URLSearchParams({
    place_id: String(place.id),
    taxon_id: "3",
    quality_grade: "research",
    rank: "species",
    per_page: "500",
    page: "1",
  });
  return getJson(`${API_ROOT}/observations/species_counts?${query}`);
}

function createSpeciesRecord(result, state) {
  const { taxon } = result;
  const ancestry = taxon.ancestry?.split("/").filter(Boolean) ?? [];
  return {
    id: `inat-${taxon.id}`,
    commonName: taxon.preferred_common_name,
    scientificName: taxon.name,
    familyId: ancestry.at(-2) ?? String(taxon.parent_id ?? "unknown"),
    orderId: ancestry.at(-3) ?? "unknown",
    sourceTaxonId: taxon.id,
    observations: result.count,
    maxStateObservations: result.count,
    states: [state],
  };
}

async function main() {
  const byTaxon = new Map();

  for (const state of STATES) {
    const place = await resolveStatePlace(state);
    const payload = await fetchSpeciesCounts(place);
    for (const result of payload.results) {
      if (
        result.taxon.rank !== "species" ||
        !result.taxon.preferred_common_name ||
        result.taxon.iconic_taxon_name !== "Aves"
      ) {
        continue;
      }

      const existing = byTaxon.get(result.taxon.id);
      if (!existing) {
        byTaxon.set(result.taxon.id, createSpeciesRecord(result, state));
        continue;
      }

      existing.observations += result.count;
      existing.maxStateObservations = Math.max(
        existing.maxStateObservations,
        result.count,
      );
      existing.states.push(state);
    }
    process.stdout.write(`Collected ${payload.results.length} species for ${state}\n`);
  }

  const species = [...byTaxon.values()]
    .filter(
      (bird) =>
        bird.observations >= MIN_TOTAL_OBSERVATIONS &&
        bird.maxStateObservations >= MIN_SINGLE_STATE_OBSERVATIONS &&
        !EXCLUDED_ACCIDENTALS.has(bird.commonName),
    )
    .sort((a, b) => a.commonName.localeCompare(b.commonName));

  const catalog = {
    version: 1,
    id: "midwest",
    name: "Midwest",
    generatedAt: new Date().toISOString(),
    source: "iNaturalist research-grade observation frequency snapshot",
    methodology: {
      states: STATES,
      minimumTotalObservations: MIN_TOTAL_OBSERVATIONS,
      minimumSingleStateObservations: MIN_SINGLE_STATE_OBSERVATIONS,
      notes:
        "A broad regular-occurrence screen with a curated accidental-species exclusion list for the first local version. Review against eBird/Clements before publication.",
    },
    species,
  };

  await mkdir(path.dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, `${JSON.stringify(catalog, null, 2)}\n`);
  process.stdout.write(`Wrote ${species.length} species to ${OUTPUT}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
