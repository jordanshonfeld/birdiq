import { describe, expect, it } from "vitest";
import {
  observationHasRejectedEvidence,
  rankObservationPhotos,
  rankObservationSounds,
  type INatObservation,
  type INatResponse,
} from "../app/domain/inaturalist-media";

function observation(
  id: number,
  overrides: Partial<INatObservation> = {},
): INatObservation {
  return {
    id,
    cached_votes_total: id,
    observation_photos: [
      {
        position: 0,
        photo: {
          id: id * 10,
          url: `https://static.inaturalist.org/photos/${id}/square.jpg`,
          license_code: "cc-by",
          original_dimensions: { width: 1200, height: 800 },
        },
      },
    ],
    ...overrides,
  };
}

describe("iNaturalist photo quality", () => {
  it.each([23, 25, 26, 27, 30, 35])(
    "rejects evidence-of-presence value %i",
    (controlledValueId) => {
      expect(
        observationHasRejectedEvidence(
          observation(1, {
            annotations: [
              {
                controlled_attribute_id: 22,
                controlled_value_id: controlledValueId,
              },
            ],
          }),
        ),
      ).toBe(true);
    },
  );

  it("rejects dead observations but keeps unannotated observations", () => {
    expect(
      observationHasRejectedEvidence(
        observation(1, {
          annotations: [
            { controlled_attribute_id: 17, controlled_value_id: 19 },
          ],
        }),
      ),
    ).toBe(true);
    expect(observationHasRejectedEvidence(observation(2))).toBe(false);
  });

  it("removes rejected and unusably small photos while ranking lead photos", () => {
    const payload: INatResponse = {
      results: [
        observation(1, {
          annotations: [
            { controlled_attribute_id: 22, controlled_value_id: 23 },
          ],
        }),
        observation(2, {
          observation_photos: [
            {
              position: 0,
              photo: {
                id: 20,
                url: "https://static.inaturalist.org/photos/20/square.jpg",
                original_dimensions: { width: 320, height: 200 },
              },
            },
          ],
        }),
        observation(3, {
          observation_photos: [
            {
              position: 1,
              photo: {
                id: 31,
                url: "https://static.inaturalist.org/photos/31/square.jpg",
                original_dimensions: { width: 1200, height: 800 },
              },
            },
            {
              position: 0,
              photo: {
                id: 30,
                url: "https://static.inaturalist.org/photos/30/square.jpg",
                original_dimensions: { width: 1200, height: 800 },
              },
            },
          ],
        }),
      ],
    };

    expect(rankObservationPhotos(payload).map(({ photo }) => photo.id)).toEqual([
      30,
      31,
    ]);
  });

  it("uses only one lead photo per observation when the lead pool is broad", () => {
    const payload: INatResponse = {
      results: Array.from({ length: 8 }, (_, index) =>
        observation(index + 1, {
          observation_photos: [
            {
              position: 0,
              photo: {
                id: (index + 1) * 10,
                url: `https://static.inaturalist.org/photos/${index + 1}/square.jpg`,
              },
            },
            {
              position: 1,
              photo: {
                id: (index + 1) * 10 + 1,
                url: `https://static.inaturalist.org/photos/${index + 1}-2/square.jpg`,
              },
            },
          ],
        }),
      ),
    };

    const ranked = rankObservationPhotos(payload);
    expect(ranked).toHaveLength(8);
    expect(ranked.every(({ position }) => position === 0)).toBe(true);
  });

  it("keeps one best-labeled sound per observation and preserves provider rank", () => {
    const payload: INatResponse = {
      results: [
        observation(1, {
          sounds: [
            { id: 10, file_url: "https://example.com/10.mp3" },
            {
              id: 11,
              file_url: "https://example.com/11.mp3",
              subtype: "song",
            },
          ],
        }),
        observation(2, {
          sounds: [
            {
              id: 20,
              file_url: "https://example.com/20.mp3",
              subtype: "call",
            },
          ],
        }),
      ],
    };

    expect(rankObservationSounds(payload).map(({ sound }) => sound.id)).toEqual([
      20,
      11,
    ]);
  });
});
