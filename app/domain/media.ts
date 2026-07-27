import type { BirdCatalog, BirdSpecies, MediaAsset, MediaKind } from "./types";

const API_ROOT = "https://api.inaturalist.org/v1";
const ALLOWED_LICENSES = new Set([
  "cc0",
  "cc-by",
  "cc-by-sa",
  "cc-by-nc",
  "cc-by-nc-sa",
]);

const LICENSE_URLS: Record<string, string> = {
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
  "cc-by": "https://creativecommons.org/licenses/by/4.0/",
  "cc-by-sa": "https://creativecommons.org/licenses/by-sa/4.0/",
  "cc-by-nc": "https://creativecommons.org/licenses/by-nc/4.0/",
  "cc-by-nc-sa": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
};

interface INatPhoto {
  id: number;
  url: string;
  attribution?: string;
  license_code?: string | null;
}

interface INatSound {
  id: number;
  file_url: string;
  attribution?: string;
  license_code?: string | null;
  subtype?: string | null;
}

interface INatObservation {
  id: number;
  uri?: string;
  observation_photos?: { photo: INatPhoto }[];
  sounds?: INatSound[];
}

interface INatResponse {
  results: INatObservation[];
}

const cache = new Map<string, Promise<MediaAsset[]>>();

function licenseIsAllowed(code?: string | null): code is string {
  return Boolean(code && ALLOWED_LICENSES.has(code));
}

function largePhotoUrl(url: string) {
  return url.replace(/\/(square|small|thumb)\./, "/large.");
}

function sourceUrl(observation: INatObservation) {
  return observation.uri ?? `https://www.inaturalist.org/observations/${observation.id}`;
}

function photoAssets(
  species: BirdSpecies,
  payload: INatResponse,
  scope: MediaAsset["scope"],
): MediaAsset[] {
  const assets: MediaAsset[] = [];
  for (const observation of payload.results) {
    for (const { photo } of observation.observation_photos ?? []) {
      if (licenseIsAllowed(photo.license_code)) {
        assets.push({
          id: `inat-photo-${photo.id}`,
          speciesId: species.id,
          kind: "image",
          url: largePhotoUrl(photo.url),
          sourceUrl: sourceUrl(observation),
          attribution: photo.attribution ?? "iNaturalist contributor",
          licenseCode: photo.license_code.toUpperCase(),
          licenseUrl: LICENSE_URLS[photo.license_code],
          scope,
        });
      }
    }
  }
  return assets;
}

function soundAssets(
  species: BirdSpecies,
  payload: INatResponse,
  scope: MediaAsset["scope"],
): MediaAsset[] {
  const assets: MediaAsset[] = [];
  for (const observation of payload.results) {
    for (const sound of observation.sounds ?? []) {
      if (licenseIsAllowed(sound.license_code)) {
        assets.push({
          id: `inat-sound-${sound.id}`,
          speciesId: species.id,
          kind: "audio",
          url: sound.file_url,
          sourceUrl: sourceUrl(observation),
          attribution: sound.attribution ?? "iNaturalist contributor",
          licenseCode: sound.license_code.toUpperCase(),
          licenseUrl: LICENSE_URLS[sound.license_code],
          vocalizationType: sound.subtype ?? "song or call",
          scope,
        });
      }
    }
  }
  return assets;
}

async function fetchFromINaturalist(
  species: BirdSpecies,
  kind: MediaKind,
  placeIds?: number[],
) {
  const params = new URLSearchParams({
    taxon_id: String(species.sourceTaxonId),
    quality_grade: "research",
    order_by: "votes",
    order: "desc",
    per_page: "30",
  });

  if (kind === "image") {
    params.set("photos", "true");
    params.set("photo_license", [...ALLOWED_LICENSES].join(","));
  } else {
    params.set("sounds", "true");
    params.set("sound_license", [...ALLOWED_LICENSES].join(","));
  }
  if (placeIds?.length) params.set("place_id", placeIds.join(","));

  const response = await fetch(`${API_ROOT}/observations?${params}`);
  if (!response.ok) {
    throw new Error(`Media provider returned ${response.status}`);
  }
  const payload = (await response.json()) as INatResponse;
  const scope = placeIds?.length ? "regional" : "fallback";
  const assets =
    kind === "image"
      ? photoAssets(species, payload, scope)
      : soundAssets(species, payload, scope);
  return [...new Map(assets.map((asset) => [asset.id, asset])).values()];
}

export function getMedia(
  species: BirdSpecies,
  kind: MediaKind,
  region: Pick<BirdCatalog, "id" | "geographicUnits">,
) {
  const key = `${region.id}:${species.id}:${kind}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const placeIds = region.geographicUnits.map((unit) => unit.providerPlaceId);
  const request = fetchFromINaturalist(species, kind, placeIds)
    .then((regionalAssets) =>
      regionalAssets.length
        ? regionalAssets
        : fetchFromINaturalist(species, kind),
    )
    .catch((error) => {
      cache.delete(key);
      throw error;
    });
  cache.set(key, request);
  return request;
}

export function clearMediaCache() {
  cache.clear();
}
