import Dexie, { type EntityTable } from "dexie";
import { z } from "zod";
import type {
  Attempt,
  ExportBundle,
  SessionRecord,
  SpeciesSnapshot,
} from "./types";

const LEGACY_REGION_ID = "us-midwest";
const LEGACY_CATALOG_REVISION = "legacy-midwest-v1";

const database = new Dexie("birdiq-bird-study") as Dexie & {
  attempts: EntityTable<Attempt, "id">;
  sessions: EntityTable<SessionRecord, "id">;
  speciesSnapshots: EntityTable<SpeciesSnapshot, "id">;
};

database.version(1).stores({
  attempts: "id, sessionId, speciesId, mode, correct, timestamp",
  sessions: "id, kind, selection, startedAt, completedAt",
});

database
  .version(2)
  .stores({
    attempts:
      "id, sessionId, regionId, speciesId, [regionId+speciesId], mode, correct, timestamp",
    sessions: "id, regionId, kind, selection, startedAt, completedAt",
    speciesSnapshots: "id",
  })
  .upgrade(async (transaction) => {
    await transaction
      .table("sessions")
      .toCollection()
      .modify((session: Partial<SessionRecord>) => {
        session.regionId = LEGACY_REGION_ID;
        session.catalogRevision = LEGACY_CATALOG_REVISION;
        session.studyTier = "expanded";
      });
    await transaction
      .table("attempts")
      .toCollection()
      .modify((attempt: Partial<Attempt>) => {
        attempt.regionId = LEGACY_REGION_ID;
        attempt.catalogRevision = LEGACY_CATALOG_REVISION;
      });
  });

const modeSchema = z.enum([
  "image-choice",
  "image-text",
  "audio-choice",
  "audio-text",
  "name-to-image",
  "name-to-audio",
]);

const selectionSchema = z.enum([
  "mixed",
  "image-choice",
  "image-text",
  "audio-choice",
  "audio-text",
]);

const baseAttemptSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  speciesId: z.string(),
  mode: modeSchema,
  correct: z.boolean(),
  response: z.string(),
  mediaIds: z.array(z.string()),
  timestamp: z.string(),
});

const attemptSchema = baseAttemptSchema.extend({
  regionId: z.string(),
  catalogRevision: z.string(),
});

const baseSessionSchema = z.object({
  id: z.string(),
  kind: z.enum(["daily", "custom"]),
  selection: selectionSchema,
  requestedLength: z.number().int().positive().max(500),
  startedAt: z.string(),
  completedAt: z.string().optional(),
});

const sessionSchema = baseSessionSchema.extend({
  regionId: z.string(),
  catalogRevision: z.string(),
  studyTier: z.enum(["core", "expanded"]),
});

const speciesSnapshotSchema = z.object({
  id: z.string(),
  commonName: z.string(),
  scientificName: z.string(),
});

const exportSchemaV1 = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  attempts: z.array(baseAttemptSchema),
  sessions: z.array(baseSessionSchema),
});

const exportSchemaV2 = z.object({
  version: z.literal(2),
  exportedAt: z.string(),
  attempts: z.array(attemptSchema),
  sessions: z.array(sessionSchema),
  speciesSnapshots: z.array(speciesSnapshotSchema),
});

export async function loadStudyData() {
  const [attempts, sessions, speciesSnapshots] = await Promise.all([
    database.attempts.orderBy("timestamp").toArray(),
    database.sessions.orderBy("startedAt").toArray(),
    database.speciesSnapshots.toArray(),
  ]);
  return { attempts, sessions, speciesSnapshots };
}

export async function saveAttempt(attempt: Attempt, speciesSnapshot: SpeciesSnapshot) {
  await database.transaction(
    "rw",
    database.attempts,
    database.speciesSnapshots,
    async () => {
      await database.attempts.put(attempt);
      await database.speciesSnapshots.put(speciesSnapshot);
    },
  );
}

export function saveSpeciesSnapshots(snapshots: SpeciesSnapshot[]) {
  return database.speciesSnapshots.bulkPut(snapshots);
}

export function saveSession(session: SessionRecord) {
  return database.sessions.put(session);
}

export async function completeSession(sessionId: string, completedAt: string) {
  await database.sessions.update(sessionId, { completedAt });
}

export async function exportStudyData(): Promise<ExportBundle> {
  const { attempts, sessions, speciesSnapshots } = await loadStudyData();
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    attempts,
    sessions,
    speciesSnapshots,
  };
}

function migrateV1(bundle: z.infer<typeof exportSchemaV1>): ExportBundle {
  return {
    version: 2,
    exportedAt: bundle.exportedAt,
    attempts: bundle.attempts.map((attempt) => ({
      ...attempt,
      regionId: LEGACY_REGION_ID,
      catalogRevision: LEGACY_CATALOG_REVISION,
    })),
    sessions: bundle.sessions.map((session) => ({
      ...session,
      regionId: LEGACY_REGION_ID,
      catalogRevision: LEGACY_CATALOG_REVISION,
      studyTier: "expanded",
    })),
    speciesSnapshots: [],
  };
}

export function normalizeImportedStudyData(value: unknown): ExportBundle {
  const parsed = z.union([exportSchemaV2, exportSchemaV1]).parse(value);
  const bundle = parsed.version === 1 ? migrateV1(parsed) : (parsed as ExportBundle);
  const sessionsById = new Map(bundle.sessions.map((session) => [session.id, session]));
  for (const attempt of bundle.attempts) {
    const session = sessionsById.get(attempt.sessionId);
    if (!session || session.regionId !== attempt.regionId) {
      throw new Error("Attempt and session regions do not match");
    }
  }
  return bundle;
}

export async function importStudyData(value: unknown) {
  const bundle = normalizeImportedStudyData(value);
  await database.transaction(
    "rw",
    database.attempts,
    database.sessions,
    database.speciesSnapshots,
    async () => {
      await database.attempts.clear();
      await database.sessions.clear();
      await database.speciesSnapshots.clear();
      await database.attempts.bulkPut(bundle.attempts);
      await database.sessions.bulkPut(bundle.sessions);
      await database.speciesSnapshots.bulkPut(bundle.speciesSnapshots);
    },
  );
  return bundle;
}

async function pruneSpeciesSnapshots() {
  const retainedSpecies = new Set(
    (await database.attempts.toArray()).map((attempt) => attempt.speciesId),
  );
  const unusedIds = (await database.speciesSnapshots.toArray())
    .filter((snapshot) => !retainedSpecies.has(snapshot.id))
    .map((snapshot) => snapshot.id);
  await database.speciesSnapshots.bulkDelete(unusedIds);
}

export async function clearRegionStudyData(regionId: string) {
  await database.transaction(
    "rw",
    database.attempts,
    database.sessions,
    database.speciesSnapshots,
    async () => {
      await database.attempts.where("regionId").equals(regionId).delete();
      await database.sessions.where("regionId").equals(regionId).delete();
      await pruneSpeciesSnapshots();
    },
  );
}

export async function resetStudyData() {
  await database.transaction(
    "rw",
    database.attempts,
    database.sessions,
    database.speciesSnapshots,
    async () => {
      await database.attempts.clear();
      await database.sessions.clear();
      await database.speciesSnapshots.clear();
    },
  );
}
