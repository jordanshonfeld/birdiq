const REJECTED_EVIDENCE_OF_PRESENCE = new Set([23, 25, 26, 27, 30, 35]);
const EVIDENCE_OF_PRESENCE_TERM = 22;
const ALIVE_OR_DEAD_TERM = 17;
const DEAD_VALUE = 19;
const MIN_LONG_EDGE = 640;
const MIN_SHORT_EDGE = 360;
const MAX_ASPECT_RATIO = 2.4;
const MIN_LEAD_PHOTO_POOL = 8;
const MAX_PHOTO_POOL = 20;

export interface INatAnnotation {
  controlled_attribute_id: number;
  controlled_value_id: number;
}

export interface INatPhoto {
  id: number;
  url: string;
  attribution?: string;
  license_code?: string | null;
  hidden?: boolean;
  original_dimensions?: {
    width?: number;
    height?: number;
  } | null;
}

export interface INatSound {
  id: number;
  file_url: string;
  attribution?: string;
  license_code?: string | null;
  subtype?: string | null;
  hidden?: boolean;
}

export interface INatObservationPhoto {
  position?: number | null;
  photo: INatPhoto;
}

export interface INatObservation {
  id: number;
  uri?: string;
  annotations?: INatAnnotation[];
  cached_votes_total?: number;
  faves_count?: number;
  num_identification_agreements?: number;
  identification_disagreements_count?: number;
  out_of_range?: boolean | null;
  verifiable?: boolean;
  observation_photos?: INatObservationPhoto[];
  sounds?: INatSound[];
}

export interface INatResponse {
  results: INatObservation[];
}

export interface RankedINatPhoto {
  observation: INatObservation;
  photo: INatPhoto;
  position: number;
  score: number;
}

export interface RankedINatSound {
  observation: INatObservation;
  sound: INatSound;
  score: number;
  providerRank: number;
}

export function observationHasRejectedEvidence(
  observation: INatObservation,
) {
  return (observation.annotations ?? []).some(
    (annotation) =>
      (annotation.controlled_attribute_id === EVIDENCE_OF_PRESENCE_TERM &&
        REJECTED_EVIDENCE_OF_PRESENCE.has(
          annotation.controlled_value_id,
        )) ||
      (annotation.controlled_attribute_id === ALIVE_OR_DEAD_TERM &&
        annotation.controlled_value_id === DEAD_VALUE),
  );
}

function usableDimensions(photo: INatPhoto) {
  const width = photo.original_dimensions?.width;
  const height = photo.original_dimensions?.height;
  if (!width || !height) return true;
  const longEdge = Math.max(width, height);
  const shortEdge = Math.min(width, height);
  return (
    longEdge >= MIN_LONG_EDGE &&
    shortEdge >= MIN_SHORT_EDGE &&
    longEdge / shortEdge <= MAX_ASPECT_RATIO
  );
}

function usablePhoto(photo: INatPhoto) {
  return Boolean(photo.url && !photo.hidden && usableDimensions(photo));
}

function observationQuality(observation: INatObservation) {
  const votes = Math.max(
    observation.cached_votes_total ?? 0,
    observation.faves_count ?? 0,
  );
  const agreements = observation.num_identification_agreements ?? 0;
  const disagreements = observation.identification_disagreements_count ?? 0;
  return (
    Math.log2(votes + 1) * 4 +
    Math.min(agreements, 6) * 2 -
    Math.min(disagreements, 4) * 5 -
    (observation.out_of_range ? 8 : 0) +
    (observation.verifiable ? 2 : 0)
  );
}

function dimensionQuality(photo: INatPhoto) {
  const width = photo.original_dimensions?.width;
  const height = photo.original_dimensions?.height;
  if (!width || !height) return 0;
  const megapixels = (width * height) / 1_000_000;
  return Math.min(12, Math.log2(megapixels + 1) * 6);
}

function rankedPhoto(
  observation: INatObservation,
  entry: INatObservationPhoto,
  fallbackPosition: number,
): RankedINatPhoto {
  const position = entry.position ?? fallbackPosition;
  const positionScore = position === 0 ? 50 : Math.max(0, 24 - position * 8);
  return {
    observation,
    photo: entry.photo,
    position,
    score:
      positionScore +
      observationQuality(observation) +
      dimensionQuality(entry.photo),
  };
}

export function rankObservationPhotos(
  payload: INatResponse,
  photoIsEligible: (photo: INatPhoto) => boolean = () => true,
) {
  const leadPhotos: RankedINatPhoto[] = [];
  const secondaryPhotos: RankedINatPhoto[] = [];

  for (const observation of payload.results) {
    if (observationHasRejectedEvidence(observation)) continue;
    const candidates = (observation.observation_photos ?? [])
      .map((entry, index) => rankedPhoto(observation, entry, index))
      .filter(
        (candidate) =>
          usablePhoto(candidate.photo) && photoIsEligible(candidate.photo),
      )
      .sort((left, right) => left.position - right.position);
    const [lead, ...secondary] = candidates;
    if (lead) leadPhotos.push(lead);
    secondaryPhotos.push(...secondary);
  }

  const candidates =
    leadPhotos.length >= MIN_LEAD_PHOTO_POOL
      ? leadPhotos
      : [...leadPhotos, ...secondaryPhotos];
  return candidates
    .sort(
      (left, right) =>
        right.score - left.score || left.photo.id - right.photo.id,
    )
    .slice(0, MAX_PHOTO_POOL);
}

export function rankObservationSounds(
  payload: INatResponse,
  soundIsEligible: (sound: INatSound) => boolean = () => true,
) {
  const sounds: RankedINatSound[] = [];
  payload.results.forEach((observation, observationIndex) => {
    const candidates = (observation.sounds ?? []).flatMap(
      (sound, soundIndex) =>
        sound.file_url && !sound.hidden && soundIsEligible(sound)
          ? [
              {
                observation,
                sound,
                score:
                  observationQuality(observation) + (sound.subtype ? 2 : 0),
                providerRank: observationIndex * 1000 + soundIndex,
              },
            ]
          : [],
    );
    const best = candidates.sort(
      (left, right) =>
        right.score - left.score || left.providerRank - right.providerRank,
    )[0];
    if (best) {
      sounds.push({
        observation,
        sound: best.sound,
        score: best.score,
        providerRank: best.providerRank,
      });
    }
  });
  return sounds.sort(
    (left, right) =>
      right.score - left.score || left.providerRank - right.providerRank,
  );
}
