-- Row level security on every table, and an index behind every foreign key.
--
-- 0002 turned RLS on for the tables that existed that day; several made later
-- were missed, `sessions` among them. There are no policies on purpose: with
-- RLS on and no policy, the public API keys can read nothing. This app
-- connects as the tables' owner, which RLS does not apply to.

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t.tablename);
  END LOOP;
END $$;

-- 0002 did this for future tables and sequences; functions were left out.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- Without these, deleting an account or a doctor scans each table in full.
CREATE INDEX IF NOT EXISTS account_deletions_user_fk     ON account_deletions (user_id);
CREATE INDEX IF NOT EXISTS children_user_fk              ON children (user_id);
CREATE INDEX IF NOT EXISTS conduct_ratings_reviewer_fk   ON conduct_ratings (reviewed_by);
CREATE INDEX IF NOT EXISTS content_reports_reporter_fk   ON content_reports (reporter_id);
CREATE INDEX IF NOT EXISTS content_reports_reviewer_fk   ON content_reports (reviewed_by);
CREATE INDEX IF NOT EXISTS content_reports_admin_fk      ON content_reports (reviewed_by_admin);
CREATE INDEX IF NOT EXISTS doctors_verified_by_fk        ON doctors (verified_by);
CREATE INDEX IF NOT EXISTS emergency_contacts_user_fk    ON emergency_contacts (user_id);
CREATE INDEX IF NOT EXISTS feedback_read_by_fk           ON feedback (read_by);
CREATE INDEX IF NOT EXISTS growth_records_child_fk       ON growth_records (child_id);
CREATE INDEX IF NOT EXISTS messages_doctor_fk            ON messages (doctor_id);
CREATE INDEX IF NOT EXISTS milestones_child_fk           ON milestones (child_id);
CREATE INDEX IF NOT EXISTS post_comments_user_fk         ON post_comments (user_id);
CREATE INDEX IF NOT EXISTS posts_user_fk                 ON posts (user_id);
CREATE INDEX IF NOT EXISTS sos_notifications_alert_fk    ON sos_notifications (alert_id);
CREATE INDEX IF NOT EXISTS symptoms_user_fk              ON symptoms (user_id);
CREATE INDEX IF NOT EXISTS vaccinations_child_fk         ON vaccinations (child_id);
CREATE INDEX IF NOT EXISTS vaccine_decisions_child_fk    ON vaccine_decisions (child_id);
CREATE INDEX IF NOT EXISTS vaccine_decisions_decider_fk  ON vaccine_decisions (decided_by);
CREATE INDEX IF NOT EXISTS video_call_notes_user_fk      ON video_call_notes (user_id);
CREATE INDEX IF NOT EXISTS video_calls_appointment_fk    ON video_calls (appointment_id);
