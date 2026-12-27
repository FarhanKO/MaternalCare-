-- AI plans: who has which plan, what they agreed to, what each AI call cost,
-- and the reviews that wait for a doctor.

-- 1. Her yes to sending her logs to the AI service. No row, no AI.
CREATE TABLE IF NOT EXISTS ai_settings (
  user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  consent_at      TIMESTAMPTZ,
  -- the version of the notice she said yes to; a newer notice asks again
  consent_version TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Plans. She asks, an admin turns it on once the payment has arrived.
-- With no active row she is on the free plan.
CREATE TABLE IF NOT EXISTS subscriptions (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan         TEXT        NOT NULL CHECK (plan IN ('care', 'care-plus')),
  status       TEXT        NOT NULL CHECK (status IN ('requested', 'active', 'ended', 'declined')),
  starts_at    TIMESTAMPTZ,
  ends_at      TIMESTAMPTZ,
  -- how it was paid, as the admin noted it
  note         TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_one_request ON subscriptions (user_id) WHERE status = 'requested';
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_one_active  ON subscriptions (user_id) WHERE status = 'active';

-- 3. One row per AI call: for her limits, and for what it costs. It holds no
-- health data, and stays without her name when the account goes.
CREATE TABLE IF NOT EXISTS ai_usage (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind          TEXT        NOT NULL CHECK (kind IN ('everyday', 'review', 'vaccine', 'exercise', 'call', 'check')),
  -- 'started' until the answer is in; 'failed' does not count against her
  outcome       TEXT        NOT NULL DEFAULT 'started' CHECK (outcome IN ('started', 'ok', 'failed')),
  error         TEXT,
  model         TEXT,
  input_tokens  INTEGER     NOT NULL DEFAULT 0,
  output_tokens INTEGER     NOT NULL DEFAULT 0,
  cost_usd      NUMERIC(12,6) NOT NULL DEFAULT 0,
  ms            INTEGER,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_usage_user_idx ON ai_usage (user_id, kind, created_at);
CREATE INDEX IF NOT EXISTS ai_usage_time_idx ON ai_usage (created_at);

-- 4. Her last everyday suggestions, so a restart does not spend another call.
CREATE TABLE IF NOT EXISTS ai_suggestions (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  record_hash TEXT        NOT NULL,
  items       JSONB       NOT NULL,
  model       TEXT        NOT NULL,
  made_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Detailed reviews. The AI's draft is for her doctor; what she reads is
-- `message`, which exists only once a doctor has sent it.
CREATE TABLE IF NOT EXISTS ai_reviews (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    INTEGER     NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  child_id   INTEGER     REFERENCES children(id) ON DELETE CASCADE,
  status     TEXT        NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'shared', 'closed', 'replaced')),
  -- why the rules could not settle it alone
  reasons    JSONB       NOT NULL,
  signature  TEXT        NOT NULL,
  urgency    TEXT        NOT NULL,
  -- null when the AI could not be reached: the doctor still gets the case
  draft      JSONB,
  model      TEXT,
  message    TEXT,
  decided_by INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'shared' OR message IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ai_reviews_user_idx ON ai_reviews (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS ai_reviews_one_waiting
  ON ai_reviews (user_id, COALESCE(child_id, 0)) WHERE status = 'waiting';

-- same lock-down as every other table (see 0002)
ALTER TABLE ai_settings    ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage       ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_reviews     ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ai_settings, subscriptions, ai_usage, ai_suggestions, ai_reviews FROM anon, authenticated;
