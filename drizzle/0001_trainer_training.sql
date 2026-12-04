CREATE TABLE trainer_training (
  player_id TEXT NOT NULL REFERENCES trainer_players(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  state_json TEXT NOT NULL,
  session_date TEXT,
  session_note TEXT NOT NULL,
  session_steps_json TEXT NOT NULL,
  PRIMARY KEY (player_id, revision),
  UNIQUE (player_id, request_key)
);
--> statement-breakpoint
CREATE INDEX trainer_training_sessions ON trainer_training (player_id, revision DESC) WHERE session_date IS NOT NULL;
