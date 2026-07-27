import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { EXCLUDED_BY_REGION, REGION_CONFIG } from "./regions.config.mjs";

const API_ROOT = "https://api.inaturalist.org/v1";
const OUTPUT_DIR = path.resolve("data/regions");
const CACHE_DIR = path.resolve(".catalog-cache");
const MIN_TOTAL_OBSERVATIONS = 50;
const MIN_SINGLE_UNIT_OBSERVATIONS = 25;
const CORE_MIN_TOTAL_OBSERVATIONS = 250;
const REQUEST_INTERVAL_MS = 1050;
const REFRESH = process.argv.includes("--refresh");
let lastRequestAt = 0;

function cachePath(url) {
  return path.join(CACHE_DIR, `${createHash("sha256").update(url).digest("hex")}.json`);
}

async function getJson(url) {
  const target = cachePath(url);
  if (!REFRESH) {
    try {
      return JSON.parse(await readFile(target, "utf8"));
    } catch {
      // A missing cache entry is fetched below.
    }
  }

  const wait = Math.max(0, REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt));
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  const response = await fetch(url, {
    headers: { "User-Agent": "BirdIQ regional catalog generator" },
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

async function resolveUnit([code, name]) {
  const url = `${API_ROOT}/places/autocomplete?q=${encodeURIComponent(name)}&per_page=20`;
  const payload = await getJson(url);
  const place = payload.results.find(
    (candidate) =>
      candidate.name === name &&
      (candidate.display_name === `${name}, US` || candidate.display_name === `${name}, United States`) &&
      (candidate.place_type === 8 || candidate.place_type === 9),
  );
  if (!place) throw new Error(`Could not resolve iNaturalist place for ${name}`);
  return { code, name, providerPlaceId: place.id };
}

async function fetchSpeciesCounts(unit) {
  const results = [];
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({
      place_id: String(unit.providerPlaceId),
      taxon_id: "3",
      quality_grade: "research",
      rank: "species",
      per_page: "500",
      page: String(page),
    });
    const payload = await getJson(`${API_ROOT}/observations/species_counts?${query}`);
    results.push(...payload.results);
    if (!payload.results.length || results.length >= payload.total_results) break;
  }
  return results;
}

function createSpeciesRecord(result, unitCode) {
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
    maxUnitObservations: result.count,
    units: [unitCode],
    tier: "expanded",
  };
}

function coreMinimumUnitCoverage(unitCount) {
  return Math.min(3, unitCount);
}

async function generateRegion(region, generatedAt, revision) {
  const geographicUnits = [];
  const byTaxon = new Map();

  for (const unitConfig of region.units) {
    const unit = await resolveUnit(unitConfig);
    geographicUnits.push(unit);
    const results = await fetchSpeciesCounts(unit);
    for (const result of results) {
      if (
        result.taxon.rank !== "species" ||
        !result.taxon.preferred_common_name ||
        result.taxon.iconic_taxon_name !== "Aves"
      ) {
        continue;
      }
      const existing = byTaxon.get(result.taxon.id);
      if (!existing) {
        byTaxon.set(result.taxon.id, createSpeciesRecord(result, unit.code));
      } else {
        existing.observations += result.count;
        existing.maxUnitObservations = Math.max(existing.maxUnitObservations, result.count);
        existing.units.push(unit.code);
      }
    }
    process.stdout.write(`Collected ${results.length} species for ${unit.name}\n`);
  }

  const excluded = new Set(EXCLUDED_BY_REGION[region.id] ?? []);
  const requiredCoverage = coreMinimumUnitCoverage(geographicUnits.length);
  const species = [...byTaxon.values()]
    .filter(
      (bird) =>
        bird.observations >= MIN_TOTAL_OBSERVATIONS &&
        bird.maxUnitObservations >= MIN_SINGLE_UNIT_OBSERVATIONS &&
        !excluded.has(bird.commonName),
    )
    .map((bird) => ({
      ...bird,
      tier:
        bird.observations >= CORE_MIN_TOTAL_OBSERVATIONS &&
        (bird.units.length >= requiredCoverage || bird.maxUnitObservations >= 500)
          ? "core"
          : "expanded",
    }))
    .sort((a, b) => a.commonName.localeCompare(b.commonName));

  const catalog = {
    version: 2,
    id: region.id,
    name: region.name,
    description: region.description,
    revision,
    generatedAt,
    source: "iNaturalist research-grade observation frequency snapshot",
    geographicUnits,
    methodology: {
      minimumTotalObservations: MIN_TOTAL_OBSERVATIONS,
      minimumSingleUnitObservations: MIN_SINGLE_UNIT_OBSERVATIONS,
      coreMinimumTotalObservations: CORE_MIN_TOTAL_OBSERVATIONS,
      coreMinimumUnitCoverage: requiredCoverage,
      notes:
        "A broad all-season regular-occurrence screen. Counts reflect observer activity rather than abundance; regional overrides exclude known accidentals where curated.",
    },
    species,
  };

  await writeFile(
    path.join(OUTPUT_DIR, `${region.id}.json`),
    `${JSON.stringify(catalog, null, 2)}\n`,
  );
  process.stdout.write(`Wrote ${species.length} species to ${region.id}\n`);

  return {
    catalog,
    definition: {
      id: region.id,
      name: region.name,
      shortName: region.shortName,
      description: region.description,
      parentId: region.parentId,
      scheme: region.scheme,
      catalogRevision: revision,
      catalogPath: `./${region.id}.json`,
      geographicUnits,
      coreSpeciesCount: species.filter((bird) => bird.tier === "core").length,
      expandedSpeciesCount: species.length,
    },
  };
}

async function generateAllRegions(catalogs, generatedAt, revision) {
  const unitsByCode = new Map();
  const speciesById = new Map();

  for (const catalog of catalogs) {
    for (const unit of catalog.geographicUnits) unitsByCode.set(unit.code, unit);
    for (const bird of catalog.species) {
      const existing = speciesById.get(bird.id);
      if (!existing) {
        speciesById.set(bird.id, { ...bird, units: [...bird.units] });
        continue;
      }
      existing.observations += bird.observations;
      existing.maxUnitObservations = Math.max(
        existing.maxUnitObservations,
        bird.maxUnitObservations,
      );
      existing.units = [...new Set([...existing.units, ...bird.units])].sort();
      if (bird.tier === "core") existing.tier = "core";
    }
  }

  const geographicUnits = [...unitsByCode.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const species = [...speciesById.values()].sort((a, b) =>
    a.commonName.localeCompare(b.commonName),
  );
  const catalog = {
    version: 2,
    id: "all-regions",
    name: "All regions",
    description:
      "Every available BirdIQ US study pack combined into one deduplicated catalog.",
    revision,
    generatedAt,
    source: "Combined BirdIQ regional iNaturalist occurrence snapshots",
    geographicUnits,
    methodology: {
      minimumTotalObservations: MIN_TOTAL_OBSERVATIONS,
      minimumSingleUnitObservations: MIN_SINGLE_UNIT_OBSERVATIONS,
      coreMinimumTotalObservations: CORE_MIN_TOTAL_OBSERVATIONS,
      coreMinimumUnitCoverage: 1,
      notes:
        "A species is core when it qualifies as core in at least one available region. Repeated species are deduplicated by stable taxon ID and their non-overlapping regional observation counts are combined.",
    },
    species,
  };

  await writeFile(
    path.join(OUTPUT_DIR, "all-regions.json"),
    `${JSON.stringify(catalog, null, 2)}\n`,
  );
  process.stdout.write(`Wrote ${species.length} species to all-regions\n`);

  return {
    id: "all-regions",
    name: "All regions",
    shortName: "All regions",
    description: catalog.description,
    parentId: "us",
    scheme: "birdiq-composite",
    catalogRevision: revision,
    catalogPath: "./all-regions.json",
    geographicUnits,
    coreSpeciesCount: species.filter((bird) => bird.tier === "core").length,
    expandedSpeciesCount: species.length,
  };
}

async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const generatedAt = new Date().toISOString();
  const revision = `${generatedAt.slice(0, 10)}.1`;
  const definitions = [];
  const catalogs = [];
  for (const region of REGION_CONFIG) {
    const generated = await generateRegion(region, generatedAt, revision);
    definitions.push(generated.definition);
    catalogs.push(generated.catalog);
  }
  const allRegions = await generateAllRegions(catalogs, generatedAt, revision);
  const manifest = {
    version: 1,
    defaultRegionId: "us-midwest",
    generatedAt,
    regions: [allRegions, ...definitions],
  };
  await writeFile(
    path.join(OUTPUT_DIR, "index.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  process.stdout.write(`Wrote ${manifest.regions.length} study packs to index.json\n`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
