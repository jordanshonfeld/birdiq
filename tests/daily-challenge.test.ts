import { describe, expect, it } from "vitest";
import type {
  ChallengeRun,
  DailyChallengeManifest,
} from "../app/domain/challenge-types";
import {
  buildChallengeStats,
  challengeAnswerIsCorrect,
  createChallengeShareText,
  normalizeChallengeAnswer,
} from "../app/domain/daily-challenge";

function manifest(date: string, number: number): DailyChallengeManifest {
  return {
    version: 1,
    id: `daily-${date}`,
    challengeDate: date,
    challengeNumber: number,
    generatorVersion: 1,
    gradingVersion: 1,
    catalogRevision: "test.1",
    questions: Array.from({ length: 10 }, (_, index) => {
      const asset = (kind: "image" | "audio") => ({
        id: `${kind}-${index}`,
        speciesId: `bird-${index}`,
        kind,
        url: `https://example.com/${kind}-${index}`,
        sourceUrl: "https://example.com/source",
        attribution: "Test contributor",
        licenseCode: "CC-BY",
        licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
        scope: "challenge" as const,
      });
      return {
        id: `question-${index}`,
        speciesId: `bird-${index}`,
        commonName: index === 0 ? "Cassin’s Finch" : `Test Bird ${index}`,
        scientificName: `Avis testus ${index}`,
        acceptedAnswers: index === 0 ? ["Cassins Finch"] : [],
        continent: index < 7 ? "North America" : "Africa",
        image: { primary: asset("image"), backups: [] },
        audio: { primary: asset("audio"), backups: [] },
        clipStartSeconds: 0,
        clipDurationSeconds: 10,
      };
    }),
  };
}

function completedRun(
  date: string,
  number: number,
  score: number,
): ChallengeRun {
  const dailyManifest = manifest(date, number);
  return {
    challengeId: dailyManifest.id,
    challengeDate: date,
    challengeNumber: number,
    timeZone: "America/Chicago",
    manifest: dailyManifest,
    responses: dailyManifest.questions.map((question, index) => ({
      questionId: question.id,
      response: index < score ? question.commonName : "Wrong bird",
      normalizedResponse: index < score ? "correct" : "wrong bird",
      correct: index < score,
      answeredAt: `${date}T12:00:00.000Z`,
    })),
    status: "completed",
    startedAt: `${date}T12:00:00.000Z`,
    completedAt: `${date}T12:05:00.000Z`,
  };
}

describe("daily challenge grading", () => {
  it("normalizes punctuation, hyphens, accents, and repeated whitespace", () => {
    expect(normalizeChallengeAnswer("  Hawai‘i  ‘Amakihi  ")).toBe(
      "hawaii amakihi",
    );
    expect(normalizeChallengeAnswer("Black-capped   Chickadee")).toBe(
      "black capped chickadee",
    );
  });

  it("accepts canonical names and approved aliases without broad fuzzy matching", () => {
    expect(
      challengeAnswerIsCorrect("Cassin's Finch", "Cassin’s Finch", [
        "Cassins Finch",
      ]),
    ).toBe(true);
    expect(
      challengeAnswerIsCorrect("Cassin Finch", "Cassin’s Finch", [
        "Cassins Finch",
      ]),
    ).toBe(false);
  });
});

describe("daily challenge statistics", () => {
  it("keeps challenge totals and consecutive-date streaks separate", () => {
    const stats = buildChallengeStats(
      [
        completedRun("2026-07-26", 1, 6),
        completedRun("2026-07-27", 2, 8),
        completedRun("2026-07-28", 3, 10),
      ],
      "2026-07-28",
    );

    expect(stats).toMatchObject({
      plays: 3,
      correct: 24,
      questions: 30,
      accuracy: 0.8,
      averageScore: 8,
      currentStreak: 3,
      bestStreak: 3,
      perfectScores: 1,
    });
    expect(stats.scoreDistribution[6]).toBe(1);
    expect(stats.scoreDistribution[8]).toBe(1);
    expect(stats.scoreDistribution[10]).toBe(1);
  });

  it("does not count incomplete runs as plays", () => {
    const incomplete = completedRun("2026-07-28", 1, 4);
    incomplete.status = "in-progress";
    incomplete.responses = incomplete.responses.slice(0, 4);
    delete incomplete.completedAt;

    expect(buildChallengeStats([incomplete], "2026-07-28").plays).toBe(0);
  });
});

describe("daily challenge sharing", () => {
  it("creates a two-row spoiler-free result", () => {
    const run = completedRun("2026-07-28", 42, 8);
    const text = createChallengeShareText(run.manifest, run);

    expect(text).toContain("Daily BirdIQ Challenge #42 — 8/10");
    expect(text).toContain("🟩🟩🟩🟩🟩\n🟩🟩🟩🟥🟥");
    expect(text).toContain("https://bird-iq.com");
    expect(text).not.toContain("Cassin");
    expect(text).not.toContain("Test Bird");
  });
});
