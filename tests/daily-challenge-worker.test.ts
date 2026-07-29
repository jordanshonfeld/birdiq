import { describe, expect, it, vi } from "vitest";
import {
  dateKeyForTimeZone,
  generateDailyChallenge,
  getOrCreateDailyChallenge,
  nextMidnightForTimeZone,
  validTimeZone,
} from "../worker/daily-challenge";

function mediaResponse(input: string | URL | Request) {
  const url = new URL(String(input));
  const taxonId = Number(url.searchParams.get("taxon_id"));
  return Promise.resolve(
    Response.json({
      results: [
        {
          id: taxonId,
          uri: `https://www.inaturalist.org/observations/${taxonId}`,
          observation_photos: [
            {
              photo: {
                id: taxonId * 10,
                url: `https://static.inaturalist.org/photos/${taxonId}/square.jpg`,
                attribution: "Test photographer",
                license_code: "cc-by",
              },
            },
          ],
          sounds: [
            {
              id: taxonId * 20,
              file_url: `https://static.inaturalist.org/sounds/${taxonId}.mp3`,
              attribution: "Test recordist",
              license_code: "cc-by",
              subtype: "song",
            },
          ],
        },
      ],
    }),
  );
}

class FakeD1 {
  manifestJson?: string;

  prepare(sql: string) {
    return {
      bind: (...values: unknown[]) => ({
        first: async () =>
          this.manifestJson ? { manifest_json: this.manifestJson } : null,
        run: async () => {
          if (sql.startsWith("INSERT") && !this.manifestJson) {
            this.manifestJson = String(values[5]);
          }
          return { success: true };
        },
      }),
    };
  }
}

describe("daily challenge generation", () => {
  it("creates a stable 7/3 challenge with paired frozen media", async () => {
    const fetcher = vi.fn(mediaResponse) as unknown as typeof fetch;
    const first = await generateDailyChallenge("2026-07-28", fetcher);
    const second = await generateDailyChallenge("2026-07-28", fetcher);

    expect(second).toEqual(first);
    expect(first.questions).toHaveLength(10);
    expect(first.challengeNumber).toBe(2);
    expect(
      first.questions.filter(
        (question) => question.continent === "North America",
      ),
    ).toHaveLength(7);
    expect(
      new Set(
        first.questions
          .filter((question) => question.continent !== "North America")
          .map((question) => question.continent),
      ).size,
    ).toBeGreaterThanOrEqual(2);
    expect(new Set(first.questions.map((question) => question.speciesId)).size).toBe(10);
    expect(
      first.questions.every(
        (question) =>
          question.image.primary.kind === "image" &&
          question.audio.primary.kind === "audio" &&
          question.clipDurationSeconds === 10,
      ),
    ).toBe(true);
  });

  it("converges on one authoritative D1 manifest", async () => {
    const database = new FakeD1();
    const fetcher = vi.fn(mediaResponse) as unknown as typeof fetch;
    const [first, second] = await Promise.all([
      getOrCreateDailyChallenge(
        database as unknown as D1Database,
        "2026-07-28",
        fetcher,
      ),
      getOrCreateDailyChallenge(
        database as unknown as D1Database,
        "2026-07-28",
        fetcher,
      ),
    ]);

    expect(second).toEqual(first);
    expect(database.manifestJson).toBe(JSON.stringify(first));
  });

  it("does not persist a partially generated challenge", async () => {
    const database = new FakeD1();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetcher = vi.fn().mockResolvedValue(
      new Response(null, { status: 503 }),
    ) as unknown as typeof fetch;

    await expect(
      getOrCreateDailyChallenge(
        database as unknown as D1Database,
        "2026-07-28",
        fetcher,
      ),
    ).rejects.toThrow("Could not generate seven North American questions");
    expect(database.manifestJson).toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});

describe("daily challenge timezone boundaries", () => {
  it("uses the browser timezone calendar date and next local midnight", () => {
    const now = new Date("2026-07-28T04:30:00.000Z");
    expect(dateKeyForTimeZone(now, "America/Chicago")).toBe("2026-07-27");
    expect(nextMidnightForTimeZone(now, "America/Chicago").toISOString()).toBe(
      "2026-07-28T05:00:00.000Z",
    );
  });

  it("handles daylight-saving offsets and invalid timezone fallback", () => {
    const beforeSpringMidnight = new Date("2026-03-08T05:30:00.000Z");
    expect(
      nextMidnightForTimeZone(
        beforeSpringMidnight,
        "America/Chicago",
      ).toISOString(),
    ).toBe("2026-03-08T06:00:00.000Z");
    expect(validTimeZone("not/a-zone")).toBe("UTC");
    expect(validTimeZone(null)).toBe("UTC");
  });
});
