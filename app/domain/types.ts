export type QuizMode =
  | "image-choice"
  | "image-text"
  | "audio-choice"
  | "audio-text"
  | "name-to-image"
  | "name-to-audio";

export type QuizModeSelection =
  | "mixed"
  | "image-choice"
  | "image-text"
  | "audio-choice"
  | "audio-text";

export type SessionKind = "daily" | "custom";
export type MediaKind = "image" | "audio";
export type StudyTier = "core" | "expanded";
export type RegionScheme = "birdiq-us-macro" | "birdiq-composite";

export interface GeographicUnit {
  code: string;
  name: string;
  providerPlaceId: number;
}

export interface RegionDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  parentId: string;
  scheme: RegionScheme;
  catalogRevision: string;
  catalogPath: string;
  geographicUnits: GeographicUnit[];
  coreSpeciesCount: number;
  expandedSpeciesCount: number;
}

export interface RegionManifest {
  version: 1;
  defaultRegionId: string;
  generatedAt: string;
  regions: RegionDefinition[];
}

export interface BirdSpecies {
  id: string;
  commonName: string;
  scientificName: string;
  familyId: string;
  orderId: string;
  sourceTaxonId: number;
  observations: number;
  maxUnitObservations: number;
  units: string[];
  tier: StudyTier;
}

export interface BirdCatalog {
  version: 2;
  id: string;
  name: string;
  description: string;
  revision: string;
  generatedAt: string;
  source: string;
  geographicUnits: GeographicUnit[];
  methodology: {
    minimumTotalObservations: number;
    minimumSingleUnitObservations: number;
    coreMinimumTotalObservations: number;
    coreMinimumUnitCoverage: number;
    notes: string;
  };
  species: BirdSpecies[];
}

export interface MediaAsset {
  id: string;
  speciesId: string;
  kind: MediaKind;
  url: string;
  sourceUrl: string;
  attribution: string;
  licenseCode: string;
  licenseUrl: string;
  vocalizationType?: string;
  scope: "regional" | "fallback" | "challenge";
}

export interface QuestionOption {
  id: string;
  label?: string;
  speciesId: string;
  media?: MediaAsset;
}

export interface QuizQuestion {
  id: string;
  mode: QuizMode;
  speciesId: string;
  prompt: string;
  media?: MediaAsset;
  options: QuestionOption[];
}

export interface Attempt {
  id: string;
  sessionId: string;
  regionId: string;
  catalogRevision: string;
  speciesId: string;
  mode: QuizMode;
  correct: boolean;
  response: string;
  mediaIds: string[];
  timestamp: string;
}

export interface SessionRecord {
  id: string;
  regionId: string;
  catalogRevision: string;
  studyTier: StudyTier;
  kind: SessionKind;
  selection: QuizModeSelection;
  requestedLength: number;
  startedAt: string;
  completedAt?: string;
}

export interface SpeciesStats {
  speciesId: string;
  reviews: number;
  correct: number;
  accuracy: number;
}

export interface SpeciesSnapshot {
  id: string;
  commonName: string;
  scientificName: string;
}

export interface ExportBundle {
  version: 3;
  exportedAt: string;
  attempts: Attempt[];
  sessions: SessionRecord[];
  speciesSnapshots: SpeciesSnapshot[];
  challengeRuns: import("./challenge-types").ChallengeRun[];
}
