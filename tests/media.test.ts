import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMediaCache, getMedia } from "../app/domain/media";
import type { BirdCatalog, BirdSpecies } from "../app/domain/types";

const bird: BirdSpecies = {
  id: "inat-1",
  commonName: "Test Bird",
  scientificName: "Avis testus",
  familyId: "family",
  orderId: "order",
  sourceTaxonId: 1,
  observations: 100,
  maxUnitObservations: 100,
  units: ["IL"],
  tier: "core",
};

const region: Pick<BirdCatalog, "id" | "geographicUnits"> = {
  id: "us-midwest",
  geographicUnits: [
    { code: "IL", name: "Illinois", providerPlaceId: 35 },
    { code: "IN", name: "Indiana", providerPlaceId: 20 },
  ],
};

function photoPayload(withPhoto: boolean) {
  return {
    results: withPhoto
      ? [
          {
            id: 10,
            uri: "https://www.inaturalist.org/observations/10",
            observation_photos: [
              {
                photo: {
                  id: 20,
                  url: "https://static.inaturalist.org/photos/20/square.jpg",
                  attribution: "Test observer",
                  license_code: "cc-by",
                },
              },
            ],
          },
        ]
      : [],
  };
}

afterEach(() => {
  clearMediaCache();
  vi.unstubAllGlobals();
});

describe("regional media lookup", () => {
  it("requests regional places and labels regional results", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(photoPayload(true)),
    });
    vi.stubGlobal("fetch", fetchMock);

    const assets = await getMedia(bird, "image", region);

    expect(String(fetchMock.mock.calls[0][0])).toContain("place_id=35%2C20");
    expect(String(fetchMock.mock.calls[0][0])).toContain("per_page=60");
    expect(assets[0]).toMatchObject({ scope: "regional", speciesId: "inat-1" });
  });

  it("falls back to global media when the regional search is empty", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue(photoPayload(false)),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue(photoPayload(true)),
      });
    vi.stubGlobal("fetch", fetchMock);

    const assets = await getMedia(bird, "image", region);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).not.toContain("place_id");
    expect(assets[0].scope).toBe("fallback");
  });

  it("uses the next licensed photo when an observation lead is ineligible", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        results: [
          {
            id: 10,
            observation_photos: [
              {
                position: 0,
                photo: {
                  id: 20,
                  url: "https://static.inaturalist.org/photos/20/square.jpg",
                  license_code: null,
                },
              },
              {
                position: 1,
                photo: {
                  id: 21,
                  url: "https://static.inaturalist.org/photos/21/square.jpg",
                  license_code: "cc-by",
                },
              },
            ],
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const assets = await getMedia(bird, "image", region);
    expect(assets.map((asset) => asset.id)).toEqual(["inat-photo-21"]);
  });
});
