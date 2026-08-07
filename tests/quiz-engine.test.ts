import { describe, expect, it } from "vitest";
import {
  buildStats,
  chooseDistractors,
  pickRotatingAsset,
  planModes,
  typedAnswerIsCorrect,
} from "../app/domain/quiz-engine";
import type { Attempt, BirdSpecies } from "../app/domain/types";

const birds: BirdSpecies[] = [
  { id: "inat-1", commonName: "American Robin", scientificName: "Turdus migratorius", familyId: "thrush", orderId: "passerine", sourceTaxonId: 1, observations: 100, maxUnitObservations: 50, units: ["IL"], tier: "core" },
  { id: "inat-2", commonName: "Wood Thrush", scientificName: "Hylocichla mustelina", familyId: "thrush", orderId: "passerine", sourceTaxonId: 2, observations: 100, maxUnitObservations: 50, units: ["IL"], tier: "core" },
  { id: "inat-3", commonName: "Blue Jay", scientificName: "Cyanocitta cristata", familyId: "crow", orderId: "passerine", sourceTaxonId: 3, observations: 100, maxUnitObservations: 50, units: ["IL"], tier: "core" },
  { id: "inat-4", commonName: "Mallard", scientificName: "Anas platyrhynchos", familyId: "duck", orderId: "waterfowl", sourceTaxonId: 4, observations: 100, maxUnitObservations: 50, units: ["IL"], tier: "core" },
];

function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: crypto.randomUUID(),
    sessionId: "session",
    regionId: "us-midwest",
    catalogRevision: "test.1",
    speciesId: "inat-1",
    mode: "image-choice",
    correct: true,
    response: "inat-1",
    mediaIds: [],
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

describe("typed grading", () => {
  it("ignores capitalization and surrounding spaces", () => {
    expect(typedAnswerIsCorrect("  american robin ", "American Robin")).toBe(true);
  });

  it("requires the complete common-name spelling", () => {
    expect(typedAnswerIsCorrect("Robin", "American Robin")).toBe(false);
    expect(typedAnswerIsCorrect("American  Robin", "American Robin")).toBe(false);
  });
});

describe("mixed session planning", () => {
  it("balances twenty questions across five mode groups", () => {
    const modes = planModes("mixed", 20, () => 0.42);
    expect(modes).toHaveLength(20);
    expect(modes.filter((mode) => mode === "image-choice")).toHaveLength(4);
    expect(modes.filter((mode) => mode === "image-text")).toHaveLength(4);
    expect(modes.filter((mode) => mode === "audio-choice")).toHaveLength(4);
    expect(modes.filter((mode) => mode === "audio-text")).toHaveLength(4);
    expect(modes.filter((mode) => mode.startsWith("name-to-"))).toHaveLength(4);
  });
});

describe("statistics and distractors", () => {
  it("derives review count and accuracy from attempts", () => {
    const stats = buildStats([attempt(), attempt({ correct: false, response: "inat-2" })]);
    expect(stats.get("inat-1")).toMatchObject({ reviews: 2, correct: 1, accuracy: 0.5 });
  });

  it("prioritizes a previously confused species", () => {
    const result = chooseDistractors(
      birds[0],
      birds,
      [attempt({ correct: false, response: "inat-2" })],
      3,
      () => 0.5,
    );
    expect(result[0].id).toBe("inat-2");
    expect(new Set(result.map((bird) => bird.id)).size).toBe(3);
  });
});

describe("media rotation", () => {
  const assets = [{ id: "photo-a" }, { id: "photo-b" }, { id: "photo-c" }];

  it("shows every approved photo before repeating a more exposed photo", () => {
    const result = pickRotatingAsset(
      assets,
      new Set(),
      [
        {
          mediaIds: ["photo-a"],
          timestamp: "2026-08-01T00:00:00.000Z",
        },
      ],
      () => 0,
    );

    expect(result?.id).toBe("photo-b");
  });

  it("never repeats a photo within a session while fresh media remains", () => {
    const result = pickRotatingAsset(
      assets,
      new Set(["photo-a", "photo-b"]),
      [],
      () => 0,
    );

    expect(result?.id).toBe("photo-c");
  });

  it("uses quality order to weight equally novel photos", () => {
    const result = pickRotatingAsset(assets, new Set(), [], () => 0);
    expect(result?.id).toBe("photo-a");
  });
});
