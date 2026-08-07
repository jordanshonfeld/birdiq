import type { DailyChallengeManifest } from "../app/domain/challenge-types";

interface DailyChallengeRow {
  manifest_json: string;
}

export interface DailyChallengeInsert {
  challengeDate: string;
  challengeNumber: number;
  generatorVersion: number;
  catalogRevision: string;
  gradingVersion: number;
  manifestJson: string;
  manifestHash: string;
  createdAt: string;
}

export async function readDailyChallenge(
  database: D1Database,
  challengeDate: string,
) {
  const row = await database
    .prepare(
      "SELECT manifest_json FROM daily_challenges WHERE challenge_date = ?1",
    )
    .bind(challengeDate)
    .first<DailyChallengeRow>();
  return row
    ? (JSON.parse(row.manifest_json) as DailyChallengeManifest)
    : undefined;
}

export async function readRecentDailyChallenges(
  database: D1Database,
  beforeDate: string,
  limit: number,
) {
  const rows = await database
    .prepare(
      `SELECT manifest_json
       FROM daily_challenges
       WHERE challenge_date < ?1
       ORDER BY challenge_date DESC
       LIMIT ?2`,
    )
    .bind(beforeDate, limit)
    .all<DailyChallengeRow>();
  return rows.results.map(
    (row) => JSON.parse(row.manifest_json) as DailyChallengeManifest,
  );
}

export async function insertDailyChallenge(
  database: D1Database,
  challenge: DailyChallengeInsert,
) {
  await database
    .prepare(
      `INSERT OR IGNORE INTO daily_challenges (
        challenge_date,
        challenge_number,
        generator_version,
        catalog_revision,
        grading_version,
        manifest_json,
        manifest_hash,
        created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    )
    .bind(
      challenge.challengeDate,
      challenge.challengeNumber,
      challenge.generatorVersion,
      challenge.catalogRevision,
      challenge.gradingVersion,
      challenge.manifestJson,
      challenge.manifestHash,
      challenge.createdAt,
    )
    .run();
}
