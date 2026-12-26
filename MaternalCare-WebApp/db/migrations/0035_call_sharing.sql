-- What two people write and say on a consultation call, kept for both.
--
-- Notes used to be private to the writer. From here on each side reads the
-- other's, live, during the call and after it. A call made before this was
-- written under the old promise ("only you can see these"), so those stay
-- private: notes_shared is false for every call that already exists and true
-- for every new one. Summaries stay private to the person whose they are.
ALTER TABLE video_calls ADD COLUMN IF NOT EXISTS notes_shared BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE video_calls ALTER COLUMN notes_shared SET DEFAULT true;

COMMENT ON TABLE video_call_notes IS
  'One row per person per call. Notes are read by both sides when video_calls.notes_shared; the summary is the writer''s own.';

-- The conversation tab: short messages typed to each other during the call.
CREATE TABLE IF NOT EXISTS video_call_messages (
  id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  call_id   INTEGER     NOT NULL REFERENCES video_calls(id) ON DELETE CASCADE,
  sender    TEXT        NOT NULL CHECK (sender IN ('doctor', 'mother')),
  body      TEXT        NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  sent_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_call_messages_call ON video_call_messages (call_id, id);

-- What was said, as text. Each browser turns only its own microphone into
-- text, so the speaker is known and not guessed. The sound is never stored.
CREATE TABLE IF NOT EXISTS video_call_transcript (
  id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  call_id   INTEGER     NOT NULL REFERENCES video_calls(id) ON DELETE CASCADE,
  speaker   TEXT        NOT NULL CHECK (speaker IN ('doctor', 'mother')),
  body      TEXT        NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  said_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_call_transcript_call ON video_call_transcript (call_id, said_at);

ALTER TABLE video_call_messages   ENABLE ROW LEVEL SECURITY;
ALTER TABLE video_call_transcript ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON video_call_messages, video_call_transcript FROM anon, authenticated;
