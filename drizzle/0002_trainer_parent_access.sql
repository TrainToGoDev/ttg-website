ALTER TABLE trainer_players ADD COLUMN parent_email TEXT;
--> statement-breakpoint
CREATE INDEX trainer_players_parent ON trainer_players (parent_email) WHERE parent_email IS NOT NULL;
