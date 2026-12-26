-- A consultation call is video or audio only.
--
-- The clinician chooses when they start it. The kind also decides what each
-- person's LiveKit token may publish: an audio call cannot carry a camera.

ALTER TABLE video_calls
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'video'
    CHECK (kind IN ('video', 'audio'));
