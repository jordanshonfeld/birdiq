import challengeCatalogJson from "../data/challenge/catalog.json";
import type {
  ChallengeCatalog,
  ChallengeMediaSet,
  ChallengeSpecies,
  DailyChallengeEnvelope,
  DailyChallengeManifest,
  DailyChallengeQuestion,
} from "../app/domain/challenge-types";
import type { MediaAsset } from "../app/domain/types";
import {
  rankObservationPhotos,
  rankObservationSounds,
  type INatObservation,
  type INatResponse,
} from "../app/domain/inaturalist-media";
import {
  insertDailyChallenge,
  readDailyChallenge,
  readRecentDailyChallenges,
} from "../db/daily-challenges";

const API_ROOT = "https://api.inaturalist.org/v1";
const GENERATOR_VERSION = 3;
const GRADING_VERSION = 1;
const CHALLENGE_EPOCH = "2026-07-27";
const QUESTION_COUNT = 10;
const NORTH_AMERICA_QUESTION_COUNT = 7;
const MEDIA_BACKUP_COUNT = 2;
const MAX_CANDIDATE_ATTEMPTS = 24;
const DAILY_MEDIA_HISTORY_LIMIT = 90;
const RECENT_BACKUP_COOLDOWN = 30;
const MILLISECONDS_PER_DAY = 86_400_000;
const catalog = challengeCatalogJson as ChallengeCatalog;
const inFlightChallenges = new WeakMap<
  D1Database,
  Map<string, Promise<DailyChallengeManifest>>
>();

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

interface ChallengeMediaHistory {
  primaryIds: Set<string>;
  recentIds: Set<string>;
  exposureCounts: Map<string, number>;
}

function xmur3(value: string) {
  let hash = 1779033703 ^ value.length;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  return () => {
    hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
    return (hash ^= hash >>> 16) >>> 0;
  };
}

function seededRandom(seed: string) {
  let value = xmur3(seed)();
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(values: T[], random: () => number) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function sourceUrl(observation: INatObservation) {
  return (
    observation.uri ??
    `https://www.inaturalist.org/observations/${observation.id}`
  );
}

function largePhotoUrl(url: string) {
  return url.replace(/\/(square|small|thumb)\./, "/large.");
}

function allowedLicense(code?: string | null): code is string {
  return Boolean(code && ALLOWED_LICENSES.has(code));
}

function photoAssets(
  species: ChallengeSpecies,
  payload: INatResponse,
) {
  return rankObservationPhotos(payload, (photo) =>
    allowedLicense(photo.license_code),
  ).map(({ observation, photo }) => ({
    id: `inat-photo-${photo.id}`,
    speciesId: species.id,
    kind: "image" as const,
    url: largePhotoUrl(photo.url),
    sourceUrl: sourceUrl(observation),
    attribution: photo.attribution ?? "iNaturalist contributor",
    licenseCode: photo.license_code!.toUpperCase(),
    licenseUrl: LICENSE_URLS[photo.license_code!],
    scope: "challenge" as const,
  }));
}

function soundAssets(species: ChallengeSpecies, payload: INatResponse) {
  return rankObservationSounds(payload, (sound) =>
    allowedLicense(sound.license_code),
  ).map(({ observation, sound }) => ({
    id: `inat-sound-${sound.id}`,
    speciesId: species.id,
    kind: "audio" as const,
    url: sound.file_url,
    sourceUrl: sourceUrl(observation),
    attribution: sound.attribution ?? "iNaturalist contributor",
    licenseCode: sound.license_code!.toUpperCase(),
    licenseUrl: LICENSE_URLS[sound.license_code!],
    vocalizationType: sound.subtype ?? "song or call",
    scope: "challenge" as const,
  }));
}

function buildMediaHistory(manifests: DailyChallengeManifest[]) {
  const ordered = [...manifests].sort((left, right) =>
    right.challengeDate.localeCompare(left.challengeDate),
  );
  const history: ChallengeMediaHistory = {
    primaryIds: new Set(),
    recentIds: new Set(),
    exposureCounts: new Map(),
  };
  ordered.forEach((manifest, manifestIndex) => {
    for (const question of manifest.questions) {
      for (const set of [question.image, question.audio]) {
        history.primaryIds.add(set.primary.id);
        const assets = [set.primary, ...set.backups];
        for (const asset of assets) {
          history.exposureCounts.set(
            asset.id,
            (history.exposureCounts.get(asset.id) ?? 0) + 1,
          );
          if (manifestIndex < RECENT_BACKUP_COOLDOWN) {
            history.recentIds.add(asset.id);
          }
        }
      }
    }
  });
  return history;
}

function qualityWeightedPick(
  assets: MediaAsset[],
  fullPool: MediaAsset[],
  history: ChallengeMediaHistory,
  random: () => number,
) {
  if (!assets.length) return undefined;
  const minimumExposure = Math.min(
    ...assets.map((asset) => history.exposureCounts.get(asset.id) ?? 0),
  );
  const balanced = assets.filter(
    (asset) => (history.exposureCounts.get(asset.id) ?? 0) === minimumExposure,
  );
  const ranks = new Map(fullPool.map((asset, index) => [asset.id, index]));
  const weighted = balanced.map((asset) => {
    const rank = ranks.get(asset.id) ?? fullPool.length - 1;
    return {
      asset,
      weight: 1 + 2 * (1 - rank / Math.max(fullPool.length, 1)),
    };
  });
  let cursor = random() * weighted.reduce((sum, item) => sum + item.weight, 0);
  for (const item of weighted) {
    cursor -= item.weight;
    if (cursor <= 0) return item.asset;
  }
  return weighted.at(-1)?.asset;
}

function selectMediaSet(
  assets: MediaAsset[],
  history: ChallengeMediaHistory,
  random: () => number,
) {
  const deduped = [
    ...new Map(assets.map((asset) => [asset.id, asset])).values(),
  ];
  if (!deduped.length) return undefined;

  const unusedPrimary = deduped.filter(
    (asset) =>
      !history.primaryIds.has(asset.id) && !history.recentIds.has(asset.id),
  );
  const cooledPrimary = deduped.filter(
    (asset) => !history.primaryIds.has(asset.id),
  );
  const primary = qualityWeightedPick(
    unusedPrimary.length
      ? unusedPrimary
      : cooledPrimary.length
        ? cooledPrimary
        : deduped,
    deduped,
    history,
    random,
  );
  if (!primary) return undefined;

  const backups: MediaAsset[] = [];
  while (backups.length < MEDIA_BACKUP_COUNT) {
    const selectedIds = new Set([primary.id, ...backups.map((asset) => asset.id)]);
    const remaining = deduped.filter((asset) => !selectedIds.has(asset.id));
    if (!remaining.length) break;
    const cooled = remaining.filter((asset) => !history.recentIds.has(asset.id));
    const backup = qualityWeightedPick(
      cooled.length ? cooled : remaining,
      deduped,
      history,
      random,
    );
    if (!backup) break;
    backups.push(backup);
  }
  return { primary, backups } satisfies ChallengeMediaSet;
}

function selectBestMediaSet(assets: MediaAsset[]) {
  const deduped = [
    ...new Map(assets.map((asset) => [asset.id, asset])).values(),
  ];
  const [primary, ...remaining] = deduped;
  if (!primary) return undefined;
  return {
    primary,
    backups: remaining.slice(0, MEDIA_BACKUP_COUNT),
  } satisfies ChallengeMediaSet;
}

function mediaSets(
  species: ChallengeSpecies,
  photoPayload: INatResponse,
  audioPayload: INatResponse,
  history: ChallengeMediaHistory,
  random: () => number,
) {
  const imagePool = photoAssets(species, photoPayload);
  const audioPool = soundAssets(species, audioPayload);
  const image = selectMediaSet(imagePool, history, random);
  const audio = selectBestMediaSet(audioPool);
  if (!image || !audio) return undefined;
  return { image, audio };
}

async function fetchMediaPayload(
  species: ChallengeSpecies,
  kind: "image" | "audio",
  fetcher: typeof fetch,
) {
  const query = new URLSearchParams({
    taxon_id: String(species.sourceTaxonId),
    place_id: String(species.scopePlaceId),
    quality_grade: "research",
    order_by: "votes",
    order: "desc",
    per_page: kind === "image" ? "60" : "30",
  });
  if (kind === "image") {
    query.set("photos", "true");
    query.set("photo_license", [...ALLOWED_LICENSES].join(","));
  } else {
    query.set("sounds", "true");
    query.set("sound_license", [...ALLOWED_LICENSES].join(","));
  }
  const response = await fetcher(`${API_ROOT}/observations?${query}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": "BirdIQ Daily Challenge",
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`iNaturalist media request returned ${response.status}`);
  }
  return (await response.json()) as INatResponse;
}

async function fetchPairedMedia(
  species: ChallengeSpecies,
  history: ChallengeMediaHistory,
  random: () => number,
  fetcher: typeof fetch,
) {
  const [photoPayload, audioPayload] = await Promise.all([
    fetchMediaPayload(species, "image", fetcher),
    fetchMediaPayload(species, "audio", fetcher),
  ]);
  return mediaSets(
    species,
    photoPayload,
    audioPayload,
    history,
    random,
  );
}

function challengeNumber(challengeDate: string) {
  const milliseconds =
    Date.parse(`${challengeDate}T00:00:00.000Z`) -
    Date.parse(`${CHALLENGE_EPOCH}T00:00:00.000Z`);
  return Math.floor(milliseconds / 86_400_000) + 1;
}

async function collectQuestions(
  candidates: ChallengeSpecies[],
  count: number,
  selected: DailyChallengeQuestion[],
  history: ChallengeMediaHistory,
  random: () => number,
  fetcher: typeof fetch,
) {
  const usedSpecies = new Set(selected.map((question) => question.speciesId));
  const familyCounts = new Map<string, number>();
  selected.forEach((question) => {
    const bird = [...catalog.pools.northAmerica, ...catalog.pools.outsideNorthAmerica]
      .find((candidate) => candidate.id === question.speciesId);
    if (bird) familyCounts.set(bird.familyId, (familyCounts.get(bird.familyId) ?? 0) + 1);
  });

  let attempts = 0;
  for (const species of candidates) {
    if (selected.length >= count || attempts >= MAX_CANDIDATE_ATTEMPTS) break;
    if (
      usedSpecies.has(species.id) ||
      (familyCounts.get(species.familyId) ?? 0) >= 2
    ) {
      continue;
    }
    attempts += 1;
    try {
      const media = await fetchPairedMedia(species, history, random, fetcher);
      if (!media) continue;
      selected.push({
        id: `${species.id}-${selected.length + 1}`,
        speciesId: species.id,
        commonName: species.commonName,
        scientificName: species.scientificName,
        acceptedAnswers: species.acceptedAnswers,
        continent: species.continent,
        image: media.image,
        audio: media.audio,
      });
      usedSpecies.add(species.id);
      familyCounts.set(
        species.familyId,
        (familyCounts.get(species.familyId) ?? 0) + 1,
      );
    } catch (error) {
      console.warn("Daily challenge media candidate failed", {
        speciesId: species.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

export async function generateDailyChallenge(
  challengeDate: string,
  fetcher: typeof fetch = fetch,
  recentManifests: DailyChallengeManifest[] = [],
) {
  const random = seededRandom(
    `${challengeDate}:${GENERATOR_VERSION}:${catalog.revision}`,
  );
  const mediaHistory = buildMediaHistory(recentManifests);
  const northAmerican: DailyChallengeQuestion[] = [];
  await collectQuestions(
    shuffle(catalog.pools.northAmerica, random),
    NORTH_AMERICA_QUESTION_COUNT,
    northAmerican,
    mediaHistory,
    random,
    fetcher,
  );
  if (northAmerican.length !== NORTH_AMERICA_QUESTION_COUNT) {
    throw new Error("Could not generate seven North American questions");
  }

  const outside: DailyChallengeQuestion[] = [];
  const outsideCandidates = shuffle(catalog.pools.outsideNorthAmerica, random);
  const preferredContinents = new Set<string>();
  const variedCandidates = [
    ...outsideCandidates.filter((candidate) => {
      if (preferredContinents.has(candidate.continent)) return false;
      preferredContinents.add(candidate.continent);
      return true;
    }),
    ...outsideCandidates,
  ];
  await collectQuestions(
    variedCandidates,
    QUESTION_COUNT - NORTH_AMERICA_QUESTION_COUNT,
    outside,
    mediaHistory,
    random,
    fetcher,
  );
  if (outside.length !== QUESTION_COUNT - NORTH_AMERICA_QUESTION_COUNT) {
    throw new Error("Could not generate three worldwide questions");
  }
  if (new Set(outside.map((question) => question.continent)).size < 2) {
    throw new Error("Worldwide questions did not span at least two continents");
  }

  const number = challengeNumber(challengeDate);
  if (number < 1) throw new Error("Challenge date predates the launch epoch");
  const questions = shuffle([...northAmerican, ...outside], random).map(
    (question, index) => ({
      ...question,
      id: `daily-${challengeDate}-q${index + 1}`,
    }),
  );

  return {
    version: 1,
    id: `daily-${challengeDate}`,
    challengeDate,
    challengeNumber: number,
    generatorVersion: GENERATOR_VERSION,
    gradingVersion: GRADING_VERSION,
    catalogRevision: catalog.revision,
    questions,
  } satisfies DailyChallengeManifest;
}

function localDateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

export function dateKeyForTimeZone(date: Date, timeZone: string) {
  const parts = localDateParts(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function addCalendarDay(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1))
    .toISOString()
    .slice(0, 10);
}

export function nextMidnightForTimeZone(date: Date, timeZone: string) {
  const nextDate = addCalendarDay(dateKeyForTimeZone(date, timeZone));
  const [year, month, day] = nextDate.split("-").map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day);
  let candidate = targetAsUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const local = localDateParts(new Date(candidate), timeZone);
    const localAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    const adjustment = targetAsUtc - localAsUtc;
    candidate += adjustment;
    if (adjustment === 0) break;
  }

  return new Date(candidate);
}

export function validTimeZone(value: string | null) {
  if (!value) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return value;
  } catch {
    return "UTC";
  }
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function getOrCreateDailyChallenge(
  database: D1Database,
  challengeDate: string,
  fetcher: typeof fetch = fetch,
) {
  let databaseOperations = inFlightChallenges.get(database);
  if (!databaseOperations) {
    databaseOperations = new Map();
    inFlightChallenges.set(database, databaseOperations);
  }

  const pending = databaseOperations.get(challengeDate);
  if (pending) return pending;

  const operation = (async () => {
    const existing = await readDailyChallenge(database, challengeDate);
    if (existing) return existing;

    const recentManifests = await readRecentDailyChallenges(
      database,
      challengeDate,
      DAILY_MEDIA_HISTORY_LIMIT,
    );
    const manifest = await generateDailyChallenge(
      challengeDate,
      fetcher,
      recentManifests,
    );
    const manifestJson = JSON.stringify(manifest);
    await insertDailyChallenge(database, {
      challengeDate,
      challengeNumber: manifest.challengeNumber,
      generatorVersion: manifest.generatorVersion,
      catalogRevision: manifest.catalogRevision,
      gradingVersion: manifest.gradingVersion,
      manifestJson,
      manifestHash: await sha256(manifestJson),
      createdAt: new Date().toISOString(),
    });

    const authoritative = await readDailyChallenge(database, challengeDate);
    if (!authoritative) {
      throw new Error("Daily challenge insert did not produce a stored manifest");
    }
    return authoritative;
  })();

  databaseOperations.set(challengeDate, operation);
  try {
    return await operation;
  } finally {
    if (databaseOperations.get(challengeDate) === operation) {
      databaseOperations.delete(challengeDate);
    }
  }
}

function utcDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function challengeDatesToWarm(now: Date) {
  const timestamp = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return [
    utcDateKey(new Date(timestamp)),
    utcDateKey(new Date(timestamp + MILLISECONDS_PER_DAY)),
    utcDateKey(new Date(timestamp - MILLISECONDS_PER_DAY)),
  ];
}

export async function warmDailyChallenges(
  database: D1Database,
  now = new Date(),
  fetcher: typeof fetch = fetch,
) {
  const failures: { challengeDate: string; error: unknown }[] = [];

  for (const challengeDate of challengeDatesToWarm(now)) {
    try {
      await getOrCreateDailyChallenge(database, challengeDate, fetcher);
    } catch (error) {
      failures.push({ challengeDate, error });
      console.error("Daily challenge pre-generation failed", {
        challengeDate,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (failures.length) {
    throw new AggregateError(
      failures.map(({ error }) => error),
      `Could not pre-generate ${failures.length} daily challenge date${failures.length === 1 ? "" : "s"}`,
    );
  }
}

export async function handleDailyChallengeRequest(
  request: Request,
  env: Pick<CloudflareBindings, "DB">,
  now = new Date(),
) {
  if (request.method !== "GET") {
    return Response.json(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "GET" } },
    );
  }
  const url = new URL(request.url);
  const timeZone = validTimeZone(url.searchParams.get("timeZone"));
  const challengeDate = dateKeyForTimeZone(now, timeZone);

  try {
    const manifest = await getOrCreateDailyChallenge(env.DB, challengeDate);
    const envelope: DailyChallengeEnvelope = {
      manifest,
      serverNow: now.toISOString(),
      timeZone,
      resetAt: nextMidnightForTimeZone(now, timeZone).toISOString(),
    };
    return Response.json(envelope, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
      },
    });
  } catch (error) {
    console.error("Daily challenge request failed", {
      challengeDate,
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json(
      {
        error:
          "Today’s challenge is temporarily unavailable. Custom practice is still available.",
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
