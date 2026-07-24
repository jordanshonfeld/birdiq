import Dexie, { type EntityTable } from "dexie";
import { z } from "zod";
import type { Attempt, ExportBundle, SessionRecord } from "./types";

const database = new Dexie("birdiq-bird-study") as Dexie & {
  attempts: EntityTable<Attempt, "id">;
  sessions: EntityTable<SessionRecord, "id">;
};

database.version(1).stores({
  attempts: "id, sessionId, speciesId, mode, correct, timestamp",
  sessions: "id, kind, selection, startedAt, completedAt",
});

const attemptSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  speciesId: z.string(),
  mode: z.enum([
    "image-choice",
    "image-text",
    "audio-choice",
    "audio-text",
    "name-to-image",
    "name-to-audio",
  ]),
  correct: z.boolean(),
  response: z.string(),
  mediaIds: z.array(z.string()),
  timestamp: z.string(),
});

const sessionSchema = z.object({
  id: z.string(),
  kind: z.enum(["daily", "custom"]),
  selection: z.enum([
    "mixed",
    "image-choice",
    "image-text",
    "audio-choice",
    "audio-text",
  ]),
  requestedLength: z.number().int().positive().max(500),
  startedAt: z.string(),
  completedAt: z.string().optional(),
});

const exportSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  attempts: z.array(attemptSchema),
  sessions: z.array(sessionSchema),
});

export async function loadStudyData() {
  const [attempts, sessions] = await Promise.all([
    database.attempts.orderBy("timestamp").toArray(),
    database.sessions.orderBy("startedAt").toArray(),
  ]);
  return { attempts, sessions };
}

export function saveAttempt(attempt: Attempt) {
  return database.attempts.put(attempt);
}

export function saveSession(session: SessionRecord) {
  return database.sessions.put(session);
}

export async function completeSession(sessionId: string, completedAt: string) {
  await database.sessions.update(sessionId, { completedAt });
}

export async function exportStudyData(): Promise<ExportBundle> {
  const { attempts, sessions } = await loadStudyData();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    attempts,
    sessions,
  };
}

export async function importStudyData(value: unknown) {
  const bundle = exportSchema.parse(value) as ExportBundle;
  await database.transaction("rw", database.attempts, database.sessions, async () => {
    await database.attempts.clear();
    await database.sessions.clear();
    await database.attempts.bulkPut(bundle.attempts);
    await database.sessions.bulkPut(bundle.sessions);
  });
  return bundle;
}

export async function resetStudyData() {
  await database.transaction("rw", database.attempts, database.sessions, async () => {
    await database.attempts.clear();
    await database.sessions.clear();
  });
}
