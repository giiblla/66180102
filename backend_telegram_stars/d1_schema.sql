-- Apply this schema only after creating the paws-patches-game D1 database.
-- Payments and Telegram grants remain in PAYMENTS KV.

CREATE TABLE IF NOT EXISTS leaderboard (
  user_hash TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS leaderboard_score_idx
  ON leaderboard(score DESC, updated_at ASC);

CREATE TABLE IF NOT EXISTS analytics_daily (
  day TEXT NOT NULL,
  event_name TEXT NOT NULL,
  event_count INTEGER NOT NULL DEFAULT 0,
  unique_players INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(day, event_name)
);

CREATE TABLE IF NOT EXISTS analytics_players_daily (
  day TEXT NOT NULL,
  client_hash TEXT NOT NULL,
  PRIMARY KEY(day, client_hash)
);
