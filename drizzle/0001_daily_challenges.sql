CREATE TABLE daily_challenges (
  challenge_date TEXT PRIMARY KEY NOT NULL,
  challenge_number INTEGER NOT NULL UNIQUE,
  generator_version INTEGER NOT NULL CHECK (generator_version > 0),
  catalog_revision TEXT NOT NULL,
  grading_version INTEGER NOT NULL CHECK (grading_version > 0),
  manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
  manifest_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
