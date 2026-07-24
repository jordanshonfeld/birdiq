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

export interface BirdSpecies {
  id: string;
  commonName: string;
  scientificName: string;
  familyId: string;
  orderId: string;
  sourceTaxonId: number;
  observations: number;
  maxStateObservations: number;
  states: string[];
}

export interface BirdCatalog {
  version: number;
  id: string;
  name: string;
  generatedAt: string;
  source: string;
  methodology: {
    states: string[];
    minimumTotalObservations: number;
    minimumSingleStateObservations: number;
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
  speciesId: string;
  mode: QuizMode;
  correct: boolean;
  response: string;
  mediaIds: string[];
  timestamp: string;
}

export interface SessionRecord {
  id: string;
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

export interface ExportBundle {
  version: 1;
  exportedAt: string;
  attempts: Attempt[];
  sessions: SessionRecord[];
}
