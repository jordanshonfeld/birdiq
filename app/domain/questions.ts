import { getMedia } from "./media";
import {
  chooseDistractors,
  pickRotatingAsset,
  type MediaExposure,
} from "./quiz-engine";
import type {
  Attempt,
  BirdCatalog,
  BirdSpecies,
  MediaKind,
  QuestionOption,
  QuizMode,
  QuizQuestion,
} from "./types";

export class MediaUnavailableError extends Error {}

function shuffled<T>(values: T[], random: () => number) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function stimulusKind(mode: QuizMode): MediaKind | undefined {
  if (mode === "image-choice" || mode === "image-text") return "image";
  if (mode === "audio-choice" || mode === "audio-text") return "audio";
  return undefined;
}

function promptFor(mode: QuizMode, answer: BirdSpecies) {
  const prompts: Record<QuizMode, string> = {
    "image-choice": "Which species is pictured?",
    "image-text": "Identify the bird in this photograph.",
    "audio-choice": "Which species made this sound?",
    "audio-text": "Identify the bird by its song or call.",
    "name-to-image": `Choose the ${answer.commonName}.`,
    "name-to-audio": `Choose the ${answer.commonName} recording.`,
  };
  return prompts[mode];
}

function selectMediaAsset<T extends { id: string }>(
  assets: T[],
  kind: MediaKind,
  usedMediaIds: Set<string>,
  mediaHistory: MediaExposure[],
  random: () => number,
) {
  return kind === "audio"
    ? assets[0]
    : pickRotatingAsset(assets, usedMediaIds, mediaHistory, random);
}

export async function createQuestion({
  mode,
  answer,
  catalog,
  region,
  attempts,
  mediaHistory = attempts,
  usedMediaIds,
  random = Math.random,
}: {
  mode: QuizMode;
  answer: BirdSpecies;
  catalog: BirdSpecies[];
  region: Pick<BirdCatalog, "id" | "geographicUnits">;
  attempts: Attempt[];
  mediaHistory?: MediaExposure[];
  usedMediaIds: Set<string>;
  random?: () => number;
}): Promise<QuizQuestion> {
  const distractors = chooseDistractors(answer, catalog, attempts, 3, random);
  const kind = stimulusKind(mode);

  if (kind) {
    const media = selectMediaAsset(
      await getMedia(answer, kind, region),
      kind,
      usedMediaIds,
      mediaHistory,
      random,
    );
    if (!media) throw new MediaUnavailableError(`No licensed ${kind} found`);
    const options: QuestionOption[] = mode.endsWith("choice")
      ? shuffled(
          [answer, ...distractors].map((bird) => ({
            id: bird.id,
            speciesId: bird.id,
            label: bird.commonName,
          })),
          random,
        )
      : [];
    return {
      id: crypto.randomUUID(),
      mode,
      speciesId: answer.id,
      prompt: promptFor(mode, answer),
      media,
      options,
    };
  }

  const mediaKind: MediaKind = mode === "name-to-image" ? "image" : "audio";
  const birds = [answer, ...distractors];
  const assets = await Promise.all(
    birds.map(async (bird) => {
      const media = selectMediaAsset(
        await getMedia(bird, mediaKind, region),
        mediaKind,
        usedMediaIds,
        mediaHistory,
        random,
      );
      if (!media) throw new MediaUnavailableError(`No licensed ${mediaKind} found`);
      return { bird, media };
    }),
  );
  return {
    id: crypto.randomUUID(),
    mode,
    speciesId: answer.id,
    prompt: promptFor(mode, answer),
    options: shuffled(
      assets.map(({ bird, media }) => ({
        id: media.id,
        speciesId: bird.id,
        media,
      })),
      random,
    ),
  };
}
