import type {
  Attempt,
  BirdSpecies,
  QuizMode,
  QuizModeSelection,
  SpeciesStats,
} from "./types";

export function normalizeCommonName(value: string) {
  return value.trim().toLocaleLowerCase("en-US");
}

export function typedAnswerIsCorrect(response: string, commonName: string) {
  return normalizeCommonName(response) === normalizeCommonName(commonName);
}

export function buildStats(attempts: Attempt[]) {
  const stats = new Map<string, SpeciesStats>();
  for (const attempt of attempts) {
    const current = stats.get(attempt.speciesId) ?? {
      speciesId: attempt.speciesId,
      reviews: 0,
      correct: 0,
      accuracy: 0,
    };
    current.reviews += 1;
    current.correct += attempt.correct ? 1 : 0;
    current.accuracy = current.correct / current.reviews;
    stats.set(attempt.speciesId, current);
  }
  return stats;
}

export function planModes(
  selection: QuizModeSelection,
  length: number,
  random: () => number = Math.random,
) {
  if (selection !== "mixed") {
    return Array.from({ length }, () => selection as QuizMode);
  }

  const groups: QuizMode[][] = [
    ["image-choice"],
    ["image-text"],
    ["audio-choice"],
    ["audio-text"],
    ["name-to-image", "name-to-audio"],
  ];
  const counters = [0, 0, 0, 0, 0];
  const modes: QuizMode[] = [];
  for (let index = 0; index < length; index += 1) {
    const groupIndex = index % groups.length;
    const group = groups[groupIndex];
    const variant = group[counters[groupIndex] % group.length];
    counters[groupIndex] += 1;
    modes.push(variant);
  }

  for (let index = modes.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [modes[index], modes[target]] = [modes[target], modes[index]];
  }
  return modes;
}

function weightedPick<T>(items: { item: T; weight: number }[], random: () => number) {
  const total = items.reduce((sum, candidate) => sum + candidate.weight, 0);
  let cursor = random() * total;
  for (const candidate of items) {
    cursor -= candidate.weight;
    if (cursor <= 0) return candidate.item;
  }
  return items.at(-1)?.item;
}

export function chooseSpecies(
  catalog: BirdSpecies[],
  attempts: Attempt[],
  recentSpeciesIds: string[],
  regionId?: string,
  random: () => number = Math.random,
) {
  const globalStats = buildStats(attempts);
  const regionalStats = buildStats(
    regionId ? attempts.filter((attempt) => attempt.regionId === regionId) : attempts,
  );
  const recent = new Set(recentSpeciesIds.slice(-4));
  const candidates = catalog.filter((bird) => !recent.has(bird.id));
  const pool = candidates.length ? candidates : catalog;
  return weightedPick(
    pool.map((bird) => {
      const globalRecord = globalStats.get(bird.id);
      const regionalRecord = regionalStats.get(bird.id);
      const weight =
        1 +
        (regionalRecord ? (1 - regionalRecord.accuracy) * 2 : 4) +
        (globalRecord ? (1 - globalRecord.accuracy) * 3 : 2) +
        1 / Math.sqrt((regionalRecord?.reviews ?? 0) + 1);
      return { item: bird, weight };
    }),
    random,
  );
}

function shuffle<T>(values: T[], random: () => number) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

export function chooseDistractors(
  answer: BirdSpecies,
  catalog: BirdSpecies[],
  attempts: Attempt[],
  count = 3,
  random: () => number = Math.random,
) {
  const confusedIds = attempts
    .filter(
      (attempt) =>
        attempt.speciesId === answer.id &&
        !attempt.correct &&
        attempt.response.startsWith("inat-"),
    )
    .map((attempt) => attempt.response);
  const byId = new Map(catalog.map((bird) => [bird.id, bird]));
  const selected: BirdSpecies[] = [];
  const seen = new Set([answer.id]);

  const add = (bird?: BirdSpecies) => {
    if (!bird || seen.has(bird.id) || selected.length >= count) return;
    selected.push(bird);
    seen.add(bird.id);
  };

  confusedIds.forEach((id) => add(byId.get(id)));
  shuffle(
    catalog.filter((bird) => bird.familyId === answer.familyId),
    random,
  ).forEach(add);
  shuffle(
    catalog.filter((bird) => bird.orderId === answer.orderId),
    random,
  ).forEach(add);
  shuffle(catalog, random).forEach(add);
  return selected;
}

export interface MediaExposure {
  mediaIds: string[];
  timestamp: string;
}

function orderedMediaHistory(history: MediaExposure[]) {
  return [...history]
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
    .flatMap((entry) => entry.mediaIds);
}

export function pickRotatingAsset<T extends { id: string }>(
  assets: T[],
  usedIds: Set<string>,
  history: MediaExposure[],
  random: () => number = Math.random,
) {
  if (!assets.length) return undefined;
  const fresh = assets.filter((asset) => !usedIds.has(asset.id));
  const sessionPool = fresh.length ? fresh : assets;
  const mediaHistory = orderedMediaHistory(history);
  const exposureCounts = new Map<string, number>();
  mediaHistory.forEach((id) =>
    exposureCounts.set(id, (exposureCounts.get(id) ?? 0) + 1),
  );

  let cooldownPool = sessionPool;
  for (const cooldownSize of [50, 20]) {
    const recent = new Set(mediaHistory.slice(-cooldownSize));
    const cooled = sessionPool.filter((asset) => !recent.has(asset.id));
    if (cooled.length) {
      cooldownPool = cooled;
      break;
    }
  }

  const minimumExposure = Math.min(
    ...cooldownPool.map((asset) => exposureCounts.get(asset.id) ?? 0),
  );
  const balancedPool = cooldownPool.filter(
    (asset) => (exposureCounts.get(asset.id) ?? 0) === minimumExposure,
  );
  const qualityRank = new Map(
    assets.map((asset, index) => [asset.id, index]),
  );
  return weightedPick(
    balancedPool.map((asset) => {
      const rank = qualityRank.get(asset.id) ?? assets.length - 1;
      const quality = 1 + 2 * (1 - rank / Math.max(assets.length, 1));
      return { item: asset, weight: quality };
    }),
    random,
  );
}

export function quizModeLabel(mode: QuizMode | QuizModeSelection) {
  const labels: Record<QuizMode | QuizModeSelection, string> = {
    mixed: "Mixed practice",
    "image-choice": "Image · multiple choice",
    "image-text": "Image · typed answer",
    "audio-choice": "Audio · multiple choice",
    "audio-text": "Audio · typed answer",
    "name-to-image": "Name · choose image",
    "name-to-audio": "Name · choose recording",
  };
  return labels[mode];
}
