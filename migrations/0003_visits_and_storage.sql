-- Visits to the public page (private analytics, no cookies, no IPs stored).
-- `visitor` is a hash of (daily random salt + IP + browser) that changes every day:
-- it counts unique visitors per day but can never identify a person.
CREATE TABLE visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  day TEXT NOT NULL,              -- local date YYYY-MM-DD (Colombia)
  visitor TEXT NOT NULL,
  event TEXT NOT NULL,            -- page_view, section, booking_open, booking_services, booking_day, booking_time, booking_done, whatsapp, gallery_open
  path TEXT,
  detail TEXT,                    -- section name, service ids…
  source TEXT,                    -- instagram, whatsapp, google, facebook, tiktok, direct, other
  city TEXT,
  region TEXT,
  country TEXT,
  device TEXT                     -- mobile, tablet, desktop
);
CREATE INDEX visits_day_event ON visits (day, event);

-- Size of each stored photo (full + thumb), for the storage screen.
ALTER TABLE gallery ADD COLUMN bytes INTEGER;
ALTER TABLE appointment_photos ADD COLUMN bytes INTEGER;
