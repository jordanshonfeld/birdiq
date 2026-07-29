import { describe, expect, it } from "vitest";
import { normalizeImportedStudyData } from "../app/domain/storage";

const exportedAt = "2026-07-24T00:00:00.000Z";

describe("study data import migration", () => {
  it("assigns version-one sessions and attempts to the Midwest", () => {
    const bundle = normalizeImportedStudyData({
      version: 1,
      exportedAt,
      sessions: [
        {
          id: "session-1",
          kind: "daily",
          selection: "mixed",
          requestedLength: 20,
          startedAt: exportedAt,
        },
      ],
      attempts: [
        {
          id: "attempt-1",
          sessionId: "session-1",
          speciesId: "inat-1",
          mode: "image-choice",
          correct: true,
          response: "inat-1",
          mediaIds: [],
          timestamp: exportedAt,
        },
      ],
    });

    expect(bundle.version).toBe(3);
    expect(bundle.sessions[0]).toMatchObject({
      regionId: "us-midwest",
      studyTier: "expanded",
    });
    expect(bundle.attempts[0].regionId).toBe("us-midwest");
    expect(bundle.challengeRuns).toEqual([]);
  });

  it("adds empty challenge history to version-two exports", () => {
    const bundle = normalizeImportedStudyData({
      version: 2,
      exportedAt,
      sessions: [],
      attempts: [],
      speciesSnapshots: [],
    });

    expect(bundle).toMatchObject({ version: 3, challengeRuns: [] });
  });

  it("rejects an attempt whose region conflicts with its session", () => {
    expect(() =>
      normalizeImportedStudyData({
        version: 2,
        exportedAt,
        sessions: [
          {
            id: "session-1",
            regionId: "us-midwest",
            catalogRevision: "test.1",
            studyTier: "core",
            kind: "daily",
            selection: "mixed",
            requestedLength: 20,
            startedAt: exportedAt,
          },
        ],
        attempts: [
          {
            id: "attempt-1",
            sessionId: "session-1",
            regionId: "us-south",
            catalogRevision: "test.1",
            speciesId: "inat-1",
            mode: "image-choice",
            correct: true,
            response: "inat-1",
            mediaIds: [],
            timestamp: exportedAt,
          },
        ],
        speciesSnapshots: [],
      }),
    ).toThrow(/regions do not match/i);
  });
});
