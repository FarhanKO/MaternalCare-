-- She can say she is angry. The list of moods had no word for it.
ALTER TABLE daily_logs DROP CONSTRAINT IF EXISTS daily_logs_mood_check;
ALTER TABLE daily_logs ADD CONSTRAINT daily_logs_mood_check
  CHECK (mood IS NULL OR mood IN ('Happy', 'Calm', 'Loved', 'Neutral', 'Tired',
                                  'Anxiety', 'Sad', 'Stress', 'Angry'));
