import type { MediaAsset } from "./types";

export type ChallengeContinent =
  | "North America"
  | "South America"
  | "Europe"
  | "Africa"
  | "Asia"
  | "Oceania";

export interface ChallengeSpecies {
  id: string;
  sourceTaxonId: number;
  commonName: string;
  scientificName: string;
  familyId: string;
  orderId: string;
  continent: ChallengeContinent;
  scopePlaceId: number;
  observations: number;
  acceptedAnswers: string[];
}

export interface ChallengeCatalog {
  version: 1;
  revision: string;
  generatedAt: string;
  source: string;
  northAmericaDefinition: string;
  pools: {
    northAmerica: ChallengeSpecies[];
    outsideNorthAmerica: ChallengeSpecies[];
  };
}

export interface ChallengeMediaSet {
  primary: MediaAsset;
  backups: MediaAsset[];
}

export interface DailyChallengeQuestion {
  id: string;
  speciesId: string;
  commonName: string;
  scientificName: string;
  acceptedAnswers: string[];
  continent: ChallengeContinent;
  image: ChallengeMediaSet;
  audio: ChallengeMediaSet;
  clipStartSeconds?: number;
  clipDurationSeconds?: number;
}

export interface DailyChallengeManifest {
  version: 1;
  id: string;
  challengeDate: string;
  challengeNumber: number;
  generatorVersion: number;
  gradingVersion: number;
  catalogRevision: string;
  questions: DailyChallengeQuestion[];
}

export interface DailyChallengeEnvelope {
  manifest: DailyChallengeManifest;
  serverNow: string;
  timeZone: string;
  resetAt: string;
}

export interface ChallengeResponse {
  questionId: string;
  response: string;
  normalizedResponse: string;
  correct: boolean;
  answeredAt: string;
}

export type ChallengeRunStatus = "in-progress" | "completed" | "expired";

export interface ChallengeRun {
  challengeId: string;
  challengeDate: string;
  challengeNumber: number;
  timeZone: string;
  manifest: DailyChallengeManifest;
  responses: ChallengeResponse[];
  status: ChallengeRunStatus;
  startedAt: string;
  completedAt?: string;
}

export interface ChallengeStats {
  plays: number;
  correct: number;
  questions: number;
  accuracy: number;
  averageScore: number;
  currentStreak: number;
  bestStreak: number;
  perfectScores: number;
  scoreDistribution: number[];
}
