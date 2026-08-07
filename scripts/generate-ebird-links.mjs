import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const TAXONOMY_URL =
  "https://api.ebird.org/v2/ref/taxonomy/ebird?fmt=json&locale=en";
const OUTPUT_PATH = path.resolve("data/ebird-species-codes.json");

async function readJson(filePath) {
  return JSON.parse(await readFile(path.resolve(filePath), "utf8"));
}

async function main() {
  const [regionalCatalog, challengeCatalog, response] = await Promise.all([
    readJson("data/regions/all-regions.json"),
    readJson("data/challenge/catalog.json"),
    fetch(TAXONOMY_URL, {
      headers: {
        Accept: "application/json",
        "User-Agent": "BirdIQ eBird species link generator",
      },
    }),
  ]);

  if (!response.ok) {
    throw new Error(`eBird taxonomy request returned ${response.status}`);
  }

  const taxonomy = await response.json();
  const speciesCodes = new Map(
    taxonomy
      .filter((entry) => entry.category === "species")
      .map((entry) => [entry.sciName, entry.speciesCode]),
  );
  const birds = new Map();

  for (const bird of [
    ...regionalCatalog.species,
    ...challengeCatalog.pools.northAmerica,
    ...challengeCatalog.pools.outsideNorthAmerica,
  ]) {
    birds.set(bird.scientificName, bird);
  }

  const missing = [...birds.values()].filter(
    (bird) => !speciesCodes.has(bird.scientificName),
  );
  if (missing.length) {
    throw new Error(
      `Could not match ${missing.length} BirdIQ species to eBird: ${missing
        .map((bird) => `${bird.commonName} (${bird.scientificName})`)
        .join(", ")}`,
    );
  }

  const codes = Object.fromEntries(
    [...birds.keys()]
      .sort((left, right) => left.localeCompare(right))
      .map((scientificName) => [
        scientificName,
        speciesCodes.get(scientificName),
      ]),
  );
  const output = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: TAXONOMY_URL,
    speciesCount: Object.keys(codes).length,
    codes,
  };

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`);
  process.stdout.write(
    `Wrote ${output.speciesCount} eBird species links to ${OUTPUT_PATH}\n`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
