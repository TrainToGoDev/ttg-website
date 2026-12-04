CREATE TABLE trainer_players (
  id TEXT PRIMARY KEY NOT NULL,
  trainer_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  age INTEGER CHECK (age IS NULL OR age BETWEEN 1 AND 120),
  age_band TEXT NOT NULL CHECK (age_band IN ('8-10', '11-13', '14+')),
  media_consent INTEGER NOT NULL DEFAULT 0 CHECK (media_consent IN (0, 1)),
  consent_revision INTEGER NOT NULL DEFAULT 0,
  photo_key TEXT CHECK (media_consent = 1 OR photo_key IS NULL),
  UNIQUE (trainer_id, request_key)
);
