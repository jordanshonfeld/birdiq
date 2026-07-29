import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const API_ROOT = "https://api.inaturalist.org/v1";
const OUTPUT_DIR = path.resolve("data/challenge");
const OUTPUT_PATH = path.join(OUTPUT_DIR, "catalog.json");
const CACHE_DIR = path.resolve(".catalog-cache");
const REQUEST_INTERVAL_MS = 1050;
const REFRESH = process.argv.includes("--refresh");
const NORTH_AMERICA_LIMIT = 240;
const OUTSIDE_LIMIT_PER_CONTINENT = 80;
const SPECIES_PAGE_SIZE = 500;

const CONTINENTS = [
  { name: "North America", placeId: 97394 },
  { name: "South America", placeId: 97389 },
  { name: "Europe", placeId: 97391 },
  { name: "Africa", placeId: 97392 },
  { name: "Asia", placeId: 97395 },
  { name: "Oceania", placeId: 97393 },
];

const EXCLUDED_NAME_PATTERNS = [
  /\bdomestic\b/i,
  /\bhybrid\b/i,
  /\bsp\.\b/i,
  /\bcomplex\b/i,
];

let lastRequestAt = 0;

function cachePath(url) {
  return path.join(
    CACHE_DIR,
    `${createHash("sha256").update(url).digest("hex")}.json`,
  );
}

async function getJson(url) {
  const target = cachePath(url);
  if (!REFRESH) {
    try {
      return JSON.parse(await readFile(target, "utf8"));
    } catch {
      // Fetch uncached requests below.
    }
  }

  const wait = Math.max(
    0,
    REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt),
  );
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  const response = await fetch(url, {
    headers: { "User-Agent": "BirdIQ daily challenge catalog generator" },
  });
  lastRequestAt = Date.now();
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${url}`);
  }
  const payload = await response.json();
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(target, JSON.stringify(payload));
  return payload;
}

function eligibleTaxon(result) {
  const { taxon } = result;
  return (
    taxon?.rank === "species" &&
    taxon.iconic_taxon_name === "Aves" &&
    Boolean(taxon.preferred_common_name) &&
    !EXCLUDED_NAME_PATTERNS.some((pattern) =>
      pattern.test(taxon.preferred_common_name),
    )
  );
}

async function fetchSpeciesCounts(continent, maxResults) {
  const results = [];
  for (let page = 1; results.length < maxResults; page += 1) {
    const query = new URLSearchParams({
      place_id: String(continent.placeId),
      taxon_id: "3",
      quality_grade: "research",
      rank: "species",
      per_page: String(SPECIES_PAGE_SIZE),
      page: String(page),
    });
    const payload = await getJson(
      `${API_ROOT}/observations/species_counts?${query}`,
    );
    results.push(...payload.results.filter(eligibleTaxon));
    if (!payload.results.length || page * SPECIES_PAGE_SIZE >= payload.total_results) {
      break;
    }
  }
  return results.slice(0, maxResults);
}

function speciesRecord(result, continent) {
  const { taxon } = result;
  const ancestry = taxon.ancestry?.split("/").filter(Boolean) ?? [];
  return {
    id: `inat-${taxon.id}`,
    sourceTaxonId: taxon.id,
    commonName: taxon.preferred_common_name,
    scientificName: taxon.name,
    familyId: ancestry.at(-2) ?? String(taxon.parent_id ?? "unknown"),
    orderId: ancestry.at(-3) ?? "unknown",
    continent: continent.name,
    scopePlaceId: continent.placeId,
    observations: result.count,
    acceptedAnswers: [],
  };
}

async function main() {
  const generatedAt = new Date().toISOString();
  const revision = `${generatedAt.slice(0, 10)}.1`;
  const northAmerica = await fetchSpeciesCounts(
    CONTINENTS[0],
    NORTH_AMERICA_LIMIT,
  );
  const outsideResults = [];
  for (const continent of CONTINENTS.slice(1)) {
    outsideResults.push(
      await fetchSpeciesCounts(
        continent,
        OUTSIDE_LIMIT_PER_CONTINENT * 2,
      ),
    );
  }

  const commonInNorthAmerica = new Set(
    northAmerica.map((result) => result.taxon.id),
  );
  const outsideByTaxon = new Map();

  outsideResults.forEach((results, index) => {
    const continent = CONTINENTS[index + 1];
    for (const result of results) {
      if (commonInNorthAmerica.has(result.taxon.id)) continue;
      const existing = outsideByTaxon.get(result.taxon.id);
      if (!existing || result.count > existing.result.count) {
        outsideByTaxon.set(result.taxon.id, { result, continent });
      }
    }
  });

  const outsideNorthAmerica = CONTINENTS.slice(1).flatMap((continent) =>
    [...outsideByTaxon.values()]
      .filter((entry) => entry.continent.name === continent.name)
      .sort((a, b) => b.result.count - a.result.count)
      .slice(0, OUTSIDE_LIMIT_PER_CONTINENT)
      .map((entry) => speciesRecord(entry.result, continent)),
  );

  const catalog = {
    version: 1,
    revision,
    generatedAt,
    source: "iNaturalist research-grade continental species counts",
    northAmericaDefinition:
      "Canada, the United States, Mexico, Central America, and the Caribbean, represented by the iNaturalist North America place boundary.",
    pools: {
      northAmerica: northAmerica.map((result) =>
        speciesRecord(result, CONTINENTS[0]),
      ),
      outsideNorthAmerica,
    },
  };

  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(catalog, null, 2)}\n`);
  process.stdout.write(
    `Wrote ${catalog.pools.northAmerica.length} North American and ${catalog.pools.outsideNorthAmerica.length} worldwide challenge candidates to ${OUTPUT_PATH}\n`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
