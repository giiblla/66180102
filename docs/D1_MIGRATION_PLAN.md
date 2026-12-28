# Cloudflare D1 migration plan

This document describes a staged migration for leaderboard and analytics. Telegram Stars, grants, pending indexes, and charge audit records remain in `PAYMENTS` KV. The first release is additive and keeps KV as the fallback source of truth.

## Proposed bindings

```toml
[[d1_databases]]
binding = "GAME_DB"
database_name = "paws-patches-game"
database_id = "<fill after creating the database>"
```

Do not add this binding until the database exists in Cloudflare.

## Schema

```sql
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
```

## Rollout

1. Create the database and apply the schema in the Cloudflare dashboard.
2. Add a `GAME_DB` binding in a non-production Worker environment.
3. Implement small adapters for leaderboard reads/writes and daily analytics aggregation.
4. Dual-write successful leaderboard and analytics updates to D1 while retaining KV writes.
5. Compare D1 and KV totals through the existing dashboard for at least 48 hours.
6. Switch reads to D1 behind an environment flag. Keep KV fallback for errors and rollback.
7. Remove high-volume leaderboard and analytics KV writes only after a stable period.

## Invariants

- `/claim`, `/claim-ack`, `/webhook`, `/create-invoice`, and refund handling stay KV-backed.
- User identity remains a one-way hash. Never store Telegram IDs in D1.
- Leaderboard scores are monotonic per hashed user.
- Analytics payload limits and origin checks remain unchanged.
- A D1 failure must not block payment grants or game saves.
