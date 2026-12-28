-- Health news, fetched once a day for everybody and shared out by group.
--
-- One row for each group of mothers and language (models/newsModel GROUPS), so
-- a new day's stories take the place of the old ones and nothing piles up.
-- Nothing about any person is in here.
CREATE TABLE IF NOT EXISTS news_stories (
  group_key  TEXT  NOT NULL,
  language   TEXT  NOT NULL CHECK (language IN ('en', 'bn')),
  stories    JSONB NOT NULL DEFAULT '[]',
  -- the news day these stories came on
  fetched_on DATE,
  -- the last news day a service answered, with stories or without
  checked_on DATE,
  -- taken before asking, so that two servers do not both ask
  tried_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_key, language)
);

ALTER TABLE news_stories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON news_stories FROM anon, authenticated;

-- The stories' pictures, made small (config/outsidePicture), so that her phone
-- asks us and not the publisher. They go with their stories.
CREATE TABLE IF NOT EXISTS news_pictures (
  story_id TEXT  PRIMARY KEY,
  bytes    BYTEA NOT NULL
);

ALTER TABLE news_pictures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON news_pictures FROM anon, authenticated;
