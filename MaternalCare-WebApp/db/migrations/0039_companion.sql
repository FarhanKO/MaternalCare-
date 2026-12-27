-- The AI companion's chat (Care Plus). Only she can read it.

CREATE TABLE IF NOT EXISTS companion_messages (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- 'her' and 'ai' are the chat. 'help' marks that the app stopped the chat
  -- and showed real help: what she wrote then is NOT kept, only the kind.
  who        TEXT        NOT NULL CHECK (who IN ('her', 'ai', 'help')),
  kind       TEXT        CHECK (kind IN ('crisis', 'safety', 'medical')),
  body       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((who = 'help') = (kind IS NOT NULL)),
  CHECK ((who = 'help') = (body IS NULL))
);
CREATE INDEX IF NOT EXISTS companion_messages_user_idx ON companion_messages (user_id, id DESC);

-- Her yes to the companion is separate: her chat and her days go to OpenAI,
-- while suggestions and reviews go to Anthropic.
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS companion_consent_at      TIMESTAMPTZ;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS companion_consent_version TEXT;

ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_kind_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_kind_check
  CHECK (kind IN ('everyday', 'review', 'vaccine', 'exercise', 'call', 'check', 'companion'));

-- same lock-down as every other table (see 0002)
ALTER TABLE companion_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON companion_messages FROM anon, authenticated;
