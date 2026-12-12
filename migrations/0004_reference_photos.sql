-- Reference photos: designs a client sends (WhatsApp) so Tatiana has them with the appointment.
-- Only Tatiana sees them; they never go to the public gallery. Existing photos are results.
ALTER TABLE appointment_photos ADD COLUMN kind TEXT NOT NULL DEFAULT 'result' CHECK (kind IN ('result', 'reference'));
CREATE INDEX IF NOT EXISTS appointment_photos_kind ON appointment_photos (appointment_id, kind);
