-- The consultation discount of Care Plus.
--
-- fee_bdt stays what she pays. The clinician's own fee is fee_bdt + discount_bdt,
-- so whoever carries the discount, both numbers are on the booking.
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS discount_bdt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_discount_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_discount_check CHECK (discount_bdt >= 0);
