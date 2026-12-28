-- A clinician sets their own charges: a video visit of so many minutes, and
-- messaging for so many days on top of one. Asked at registration, changed from
-- the profile. NULL means they have not said, and the price is worked out from
-- their degrees and years as before (doctorModel.consultationFee).

ALTER TABLE doctors
  ADD COLUMN IF NOT EXISTS visit_fee_bdt INTEGER CHECK (visit_fee_bdt BETWEEN 50 AND 20000),
  ADD COLUMN IF NOT EXISTS visit_minutes INTEGER CHECK (visit_minutes IN (10, 15, 20, 30, 40)),
  ADD COLUMN IF NOT EXISTS chat_fee_bdt  INTEGER CHECK (chat_fee_bdt BETWEEN 50 AND 20000),
  ADD COLUMN IF NOT EXISTS chat_days     INTEGER CHECK (chat_days IN (7, 15, 30));

-- what she paid for stays what it was when the clinician changes it later
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_minutes INTEGER;
