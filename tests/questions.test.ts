import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BirdSpecies, MediaAsset } from "../app/domain/types";

const getMediaMock = vi.hoisted(() => vi.fn());

vi.mock("../app/domain/media", () => ({
  getMedia: getMediaMock,
}));

import { createQuestion } from "../app/domain/questions";

const birds: BirdSpecies[] = Array.from({ length: 4 }, (_, index) => ({
  id: `inat-${index + 1}`,
  commonName: `Test Bird ${index + 1}`,
  scientificName: `Avis testus ${index + 1}`,
  familyId: `family-${index + 1}`,
  orderId: "order",
  sourceTaxonId: index + 1,
  observations: 100,
  maxUnitObservations: 100,
  units: ["IL"],
  tier: "core",
}));

function sound(id: string): MediaAsset {
  return {
    id,
    speciesId: birds[0].id,
    kind: "audio",
    url: `https://example.com/${id}.mp3`,
    sourceUrl: "https://www.inaturalist.org/observations/1",
    attribution: "Test recordist",
    licenseCode: "CC-BY",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    scope: "regional",
  };
}

describe("question media selection", () => {
  beforeEach(() => {
    getMediaMock.mockReset();
  });

  it("always uses the best-ranked audio even when it was recently used", async () => {
    const best = sound("best-audio");
    getMediaMock.mockResolvedValue([best, sound("lower-ranked-audio")]);

    const question = await createQuestion({
      mode: "audio-choice",
      answer: birds[0],
      catalog: birds,
      region: { id: "test", geographicUnits: [] },
      attempts: [],
      mediaHistory: [
        {
          mediaIds: [best.id],
          timestamp: "2026-08-01T00:00:00.000Z",
        },
      ],
      usedMediaIds: new Set([best.id]),
      random: () => 0.99,
    });

    expect(question.media?.id).toBe(best.id);
  });
});
