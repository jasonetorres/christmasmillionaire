-- What the audience page is playing along with, plus one entry per phone.
-- Separate from Millionaire votes, which stay in audience_votes.

CREATE TABLE IF NOT EXISTS show_playalong (
  id integer PRIMARY KEY DEFAULT 1,
  game_id text NOT NULL DEFAULT 'idle',
  round integer NOT NULL DEFAULT 0,
  epoch bigint NOT NULL DEFAULT 0,
  board jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret text,
  sent_at bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT show_playalong_singleton CHECK (id = 1),
  CONSTRAINT show_playalong_game_id_check CHECK (
    game_id IN ('idle', 'price', 'feud', 'wheel', 'deal', 'password', 'millionaire')
  )
);

INSERT INTO show_playalong (id, game_id)
VALUES (1, 'idle')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS playalong_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id text NOT NULL,
  round integer NOT NULL,
  bucket text NOT NULL DEFAULT '',
  actor_key varchar(80) NOT NULL,
  action text NOT NULL,
  value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, round, bucket, actor_key, action)
);

CREATE INDEX IF NOT EXISTS idx_playalong_entries_lookup
  ON playalong_entries (game_id, round, bucket, action);
