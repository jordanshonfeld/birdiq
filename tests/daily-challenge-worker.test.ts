import { describe, expect, it, vi } from "vitest";
import {
  challengeDatesToWarm,
  dateKeyForTimeZone,
  generateDailyChallenge,
  getOrCreateDailyChallenge,
  nextMidnightForTimeZone,
  validTimeZone,
  warmDailyChallenges,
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
              position: 0,
              photo: {
                id: taxonId * 10,
                url: `https://static.inaturalist.org/photos/${taxonId}/square.jpg`,
                attribution: "Test photographer",
                license_code: "cc-by",
              },
            },
            {
              position: 1,
              photo: {
                id: taxonId * 10 + 1,
                url: `https://static.inaturalist.org/photos/${taxonId + 1}/square.jpg`,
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
            {
              id: taxonId * 20 + 1,
              file_url: `https://static.inaturalist.org/sounds/${taxonId + 1}.mp3`,
              attribution: "Test recordist",
              license_code: "cc-by",
              subtype: "call",
            },
          ],
        },
      ],
    }),
  );
}

class FakeD1 {
  manifests = new Map<string, string>();

  get manifestJson() {
    return this.manifests.values().next().value as string | undefined;
  }

  prepare(sql: string) {
    return {
      bind: (...values: unknown[]) => ({
        first: async () => {
          const manifestJson = this.manifests.get(String(values[0]));
          return manifestJson ? { manifest_json: manifestJson } : null;
        },
        run: async () => {
          const challengeDate = String(values[0]);
          if (sql.startsWith("INSERT") && !this.manifests.has(challengeDate)) {
            this.manifests.set(challengeDate, String(values[5]));
          }
          return { success: true };
        },
        all: async () => {
          const beforeDate = String(values[0]);
          const limit = Number(values[1]);
          const results = [...this.manifests.entries()]
            .filter(([challengeDate]) => challengeDate < beforeDate)
            .sort(([left], [right]) => right.localeCompare(left))
            .slice(0, limit)
            .map(([, manifest_json]) => ({ manifest_json }));
          return { success: true, results };
        },
      }),
    };
  }
}

describe("daily challenge generation", () => {
  it("creates a stable 7/3 challenge with paired frozen media", async () => {
    const fetchMock = vi.fn(mediaResponse);
    const fetcher = fetchMock as unknown as typeof fetch;
    const first = await generateDailyChallenge("2026-07-28", fetcher);
    const second = await generateDailyChallenge("2026-07-28", fetcher);

    expect(second).toEqual(first);
    expect(first.questions).toHaveLength(10);
    expect(fetchMock).toHaveBeenCalledTimes(40);
    expect(
      fetchMock.mock.calls.every(([input]) => {
        const url = new URL(String(input));
        return (
          (url.searchParams.has("photos") && !url.searchParams.has("sounds")) ||
          (url.searchParams.has("sounds") && !url.searchParams.has("photos"))
        );
      }),
    ).toBe(true);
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
          question.clipStartSeconds === undefined &&
          question.clipDurationSeconds === undefined,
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
    expect(fetcher).toHaveBeenCalledTimes(20);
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

  it("pre-generates every date that can be active worldwide", async () => {
    const database = new FakeD1();
    const fetcher = vi.fn(mediaResponse) as unknown as typeof fetch;

    await warmDailyChallenges(
      database as unknown as D1Database,
      new Date("2026-08-07T19:00:00.000Z"),
      fetcher,
    );

    expect([...database.manifests.keys()]).toEqual([
      "2026-08-07",
      "2026-08-08",
      "2026-08-06",
    ]);
    expect(fetcher).toHaveBeenCalledTimes(60);
  });

  it("rotates recent photos while keeping the best-ranked audio", async () => {
    const fetcher = vi.fn(mediaResponse) as unknown as typeof fetch;
    const first = await generateDailyChallenge("2026-07-28", fetcher);
    const next = await generateDailyChallenge("2026-07-28", fetcher, [first]);
    const firstBySpecies = new Map(
      first.questions.map((question) => [question.speciesId, question]),
    );

    next.questions.forEach((question) => {
      const previous = firstBySpecies.get(question.speciesId);
      expect(question.image.primary.id).not.toBe(previous?.image.primary.id);
      expect(question.audio.primary.id).toBe(previous?.audio.primary.id);
    });
  });
});

describe("daily challenge timezone boundaries", () => {
  it("warms yesterday, today, and tomorrow in priority order", () => {
    expect(
      challengeDatesToWarm(new Date("2026-08-07T23:59:59.999Z")),
    ).toEqual(["2026-08-07", "2026-08-08", "2026-08-06"]);
  });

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
