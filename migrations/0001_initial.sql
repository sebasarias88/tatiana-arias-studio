-- Tatiana Arias Estudio: initial schema (Cloudflare D1 / SQLite).
-- Conventions:
--   * ids are TEXT (random UUIDs created by the Worker).
--   * money is INTEGER in Colombian pesos (no decimals).
--   * instants are TEXT ISO-8601 in UTC ("2026-12-19T20:00:00.000Z").
--   * working hours are minutes since local midnight (America/Bogota, UTC-5, no DST).
--   * NULL price means "Precio a consultar" (Tatiana fills it in later).

-- D1 enforces foreign keys by default (no PRAGMA needed).

-- ---------------------------------------------------------------- auth
CREATE TABLE owner (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  pin_hash TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES owner (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX sessions_expires ON sessions (expires_at);

-- Failed login attempts per IP (brute-force protection that survives Worker restarts).
CREATE TABLE login_attempts (
  ip TEXT PRIMARY KEY,
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);

-- ---------------------------------------------------------------- settings
-- One JSON value per key: business, booking, deposits, messages, loyalty, goals.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ---------------------------------------------------------------- schedule
CREATE TABLE working_hours (
  id TEXT PRIMARY KEY,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0 = Sunday
  start_min INTEGER NOT NULL CHECK (start_min BETWEEN 0 AND 1440),
  end_min INTEGER NOT NULL CHECK (end_min BETWEEN 0 AND 1440),
  CHECK (end_min > start_min)
);
CREATE INDEX working_hours_weekday ON working_hours (weekday);

CREATE TABLE time_off (
  id TEXT PRIMARY KEY,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'block' CHECK (kind IN ('block', 'lunch', 'day_off', 'vacation', 'personal')),
  note TEXT,
  created_at TEXT NOT NULL,
  CHECK (ends_at > starts_at)
);
CREATE INDEX time_off_range ON time_off (starts_at, ends_at);

-- Colombian public holidays she decided to work anyway ("YYYY-MM-DD").
CREATE TABLE holiday_overrides (
  day TEXT PRIMARY KEY,
  works INTEGER NOT NULL DEFAULT 1
);

-- ---------------------------------------------------------------- catalog
CREATE TABLE service_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE services (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES service_categories (id),
  kind TEXT NOT NULL DEFAULT 'service' CHECK (kind IN ('service', 'addon')),
  name TEXT NOT NULL,
  description TEXT,
  price INTEGER CHECK (price IS NULL OR price >= 0),
  duration_min INTEGER NOT NULL CHECK (duration_min > 0),
  duration_confirmed INTEGER NOT NULL DEFAULT 0, -- 0 = estimate, Tatiana must confirm
  retouch_days INTEGER,
  bookable_online INTEGER NOT NULL DEFAULT 1,
  deposit_rule TEXT NOT NULL DEFAULT 'inherit' CHECK (deposit_rule IN ('inherit', 'always', 'never')),
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX services_category ON services (category_id, sort);

CREATE TABLE service_photos (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX service_photos_service ON service_photos (service_id, sort);

-- Public gallery (homepage). service_id lets "Quiero este diseño" preselect a service.
CREATE TABLE gallery (
  id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL,
  caption TEXT,
  service_id TEXT REFERENCES services (id) ON DELETE SET NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- ---------------------------------------------------------------- clients
CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,          -- normalized, digits only with country code: 573001234567
  birthday TEXT,                       -- "MM-DD" (year optional and not stored)
  notes TEXT,
  tags TEXT NOT NULL DEFAULT '[]',     -- JSON array of strings
  deposit_rule TEXT NOT NULL DEFAULT 'inherit' CHECK (deposit_rule IN ('inherit', 'always', 'never')),
  source TEXT NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'online', 'import')),
  search TEXT NOT NULL DEFAULT '',     -- lowercase name without accents + phone, for search
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX clients_search ON clients (search);
CREATE INDEX clients_birthday ON clients (birthday);

-- ---------------------------------------------------------------- appointments
CREATE TABLE appointments (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients (id),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,               -- includes the cleanup buffer
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'arrived', 'completed', 'no_show', 'cancelled')),
  source TEXT NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'online')),
  expected_total INTEGER,              -- NULL when some service has no price yet
  client_note TEXT,                    -- written by the client when booking online
  internal_note TEXT,                  -- only Tatiana sees it
  deposit_required INTEGER NOT NULL DEFAULT 0,
  deposit_amount INTEGER,
  deposit_status TEXT NOT NULL DEFAULT 'none' CHECK (deposit_status IN ('none', 'pending', 'received', 'refunded', 'forfeited')),
  deposit_proof_key TEXT,              -- R2 key of the transfer screenshot
  public_token TEXT NOT NULL UNIQUE,   -- /cita/:token
  cancel_reason TEXT,
  cancelled_by TEXT CHECK (cancelled_by IS NULL OR cancelled_by IN ('owner', 'client')),
  confirmed_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (ends_at > starts_at)
);
CREATE INDEX appointments_range ON appointments (starts_at, ends_at);
CREATE INDEX appointments_client ON appointments (client_id, starts_at);
CREATE INDEX appointments_status ON appointments (status, starts_at);

-- Snapshot of each service at booking time (later price changes do not touch old appointments).
CREATE TABLE appointment_services (
  appointment_id TEXT NOT NULL REFERENCES appointments (id) ON DELETE CASCADE,
  service_id TEXT REFERENCES services (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'service',
  price INTEGER,
  duration_min INTEGER NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (appointment_id, sort)
);
CREATE INDEX appointment_services_service ON appointment_services (service_id);

CREATE TABLE appointment_photos (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments (id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX appointment_photos_appointment ON appointment_photos (appointment_id);

-- Which WhatsApp button was tapped and when (marks "reminder sent", etc.).
CREATE TABLE message_log (
  id TEXT PRIMARY KEY,
  template TEXT NOT NULL,
  client_id TEXT REFERENCES clients (id) ON DELETE CASCADE,
  appointment_id TEXT REFERENCES appointments (id) ON DELETE CASCADE,
  sent_at TEXT NOT NULL
);
CREATE INDEX message_log_appointment ON message_log (appointment_id, template);
CREATE INDEX message_log_client ON message_log (client_id, template, sent_at);

-- ---------------------------------------------------------------- money
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  appointment_id TEXT REFERENCES appointments (id) ON DELETE SET NULL,
  client_id TEXT REFERENCES clients (id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'service' CHECK (kind IN ('service', 'deposit', 'refund')),
  amount INTEGER NOT NULL,             -- negative for refunds
  tip INTEGER NOT NULL DEFAULT 0,
  method TEXT NOT NULL CHECK (method IN ('cash', 'nequi', 'daviplata', 'transfer', 'card', 'other')),
  note TEXT,
  paid_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX payments_paid_at ON payments (paid_at);
CREATE INDEX payments_appointment ON payments (appointment_id);

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('supplies', 'rent', 'utilities', 'transport', 'training', 'equipment', 'other')),
  description TEXT,
  amount INTEGER NOT NULL CHECK (amount > 0),
  spent_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX expenses_spent_at ON expenses (spent_at);

-- ---------------------------------------------------------------- supplies
CREATE TABLE supplies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'unidad',
  stock REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  unit_cost INTEGER,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE supply_movements (
  id TEXT PRIMARY KEY,
  supply_id TEXT NOT NULL REFERENCES supplies (id) ON DELETE CASCADE,
  qty REAL NOT NULL,                   -- + purchase, - use
  reason TEXT NOT NULL CHECK (reason IN ('purchase', 'use', 'adjust')),
  expense_id TEXT REFERENCES expenses (id) ON DELETE SET NULL,
  note TEXT,
  at TEXT NOT NULL
);
CREATE INDEX supply_movements_supply ON supply_movements (supply_id, at);

-- ---------------------------------------------------------------- waitlist & push
CREATE TABLE waitlist (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  day TEXT NOT NULL,                   -- "YYYY-MM-DD" local date wanted
  service_ids TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'notified', 'booked', 'closed')),
  created_at TEXT NOT NULL
);
CREATE INDEX waitlist_day ON waitlist (day, status);

CREATE TABLE push_subscriptions (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device TEXT,
  created_at TEXT NOT NULL
);

-- =============================================================== seed data
-- Timestamps for the seed rows.
-- (D1 runs migrations once; the Worker never re-inserts these.)

INSERT INTO service_categories (id, name, sort) VALUES
  ('cat-hands', 'Manos', 1),
  ('cat-feet', 'Pies', 2),
  ('cat-waxing', 'Depilación', 3),
  ('cat-addons', 'Adicionales', 4);

-- Prices with a value come from her WhatsApp catalog (Dec 2026). Durations are estimates (duration_confirmed = 0).
INSERT INTO services (id, category_id, kind, name, description, price, duration_min, retouch_days, deposit_rule, sort, created_at, updated_at) VALUES
  ('svc-semi',        'cat-hands',  'service', 'Semipermanente', 'Tus uñas naturales pero en su mejor versión.', 40000, 60, 21, 'inherit', 1, datetime('now'), datetime('now')),
  ('svc-rubber',      'cat-hands',  'service', 'Semipermanente con base rubber', 'Ideal para uñas naturales frágiles o quebradizas que necesitan un poquito más de resistencia; aporta más durabilidad.', 50000, 75, 21, 'inherit', 2, datetime('now'), datetime('now')),
  ('svc-dipping',     'cat-hands',  'service', 'Dipping + semipermanente', 'Esmaltado de larga duración.', 50000, 90, 30, 'inherit', 3, datetime('now'), datetime('now')),
  ('svc-softgel',     'cat-hands',  'service', 'Soft gel', 'Para las que les gusta la comodidad y naturalidad. ¿Quién dijo que las uñas cortas no lucen?', 70000, 120, 21, 'inherit', 4, datetime('now'), datetime('now')),
  ('svc-pressongel',  'cat-hands',  'service', 'Soft gel (press on)', NULL, 70000, 90, 21, 'inherit', 5, datetime('now'), datetime('now')),
  ('svc-polygel',     'cat-hands',  'service', 'Poligel', 'Ideal para alargar o reforzar tus uñas naturales.', 80000, 150, 21, 'inherit', 6, datetime('now'), datetime('now')),
  ('svc-classic',     'cat-hands',  'service', 'Manicure tradicional', NULL, NULL, 45, 15, 'inherit', 7, datetime('now'), datetime('now')),
  ('svc-men',         'cat-hands',  'service', 'Manicure para hombres', 'Los hombres también merecen un buen cuidado de sus uñas.', NULL, 45, 30, 'inherit', 8, datetime('now'), datetime('now')),
  ('svc-pedi',        'cat-feet',   'service', 'Pedicure tradicional', 'Pedicure en camilla, comodidad total.', NULL, 60, 21, 'inherit', 1, datetime('now'), datetime('now')),
  ('svc-pedi-semi',   'cat-feet',   'service', 'Pedicure semipermanente', 'Pedicure en camilla, comodidad total.', NULL, 75, 30, 'inherit', 2, datetime('now'), datetime('now')),
  ('svc-waxing',      'cat-waxing', 'service', 'Depilación', 'Zonas por definir.', NULL, 30, NULL, 'inherit', 1, datetime('now'), datetime('now')),
  ('add-removal',     'cat-addons', 'addon',   'Retiro de semipermanente o gel', NULL, NULL, 15, NULL, 'inherit', 1, datetime('now'), datetime('now')),
  ('add-french',      'cat-addons', 'addon',   'Francés', NULL, NULL, 15, NULL, 'inherit', 2, datetime('now'), datetime('now')),
  ('add-design',      'cat-addons', 'addon',   'Decoración o diseño a mano', NULL, NULL, 15, NULL, 'inherit', 3, datetime('now'), datetime('now')),
  ('add-crystals',    'cat-addons', 'addon',   'Cristales o aplicaciones', NULL, NULL, 10, NULL, 'inherit', 4, datetime('now'), datetime('now')),
  ('add-cateye',      'cat-addons', 'addon',   'Efecto ojo de gato', NULL, NULL, 10, NULL, 'inherit', 5, datetime('now'), datetime('now')),
  ('add-chrome',      'cat-addons', 'addon',   'Cromado o reflectivo', NULL, NULL, 10, NULL, 'inherit', 6, datetime('now'), datetime('now')),
  ('add-relief',      'cat-addons', 'addon',   'Alto relieve o 3D', NULL, NULL, 20, NULL, 'inherit', 7, datetime('now'), datetime('now'));

-- Default schedule until Tatiana confirms hers: Mon–Sat 8:00–12:00 and 13:00–18:00.
INSERT INTO working_hours (id, weekday, start_min, end_min) VALUES
  ('wh-1a', 1, 480, 720), ('wh-1b', 1, 780, 1080),
  ('wh-2a', 2, 480, 720), ('wh-2b', 2, 780, 1080),
  ('wh-3a', 3, 480, 720), ('wh-3b', 3, 780, 1080),
  ('wh-4a', 4, 480, 720), ('wh-4b', 4, 780, 1080),
  ('wh-5a', 5, 480, 720), ('wh-5b', 5, 780, 1080),
  ('wh-6a', 6, 480, 720), ('wh-6b', 6, 780, 1080);

INSERT INTO settings (key, value, updated_at) VALUES
  ('business', '{"name":"Tatiana Arias Estudio","tagline":"Manos y pies con amor y detalle","whatsapp":"573212101352","instagram":"nails_tatiana.arias","city":"Armenia, Quindío","address":null,"googleReviewUrl":null}', datetime('now')),
  ('booking', '{"slotStepMin":30,"bufferMin":15,"minNoticeHours":3,"maxDaysAhead":45,"clientCancelHours":24,"maxPendingPerPhone":2,"remindUnconfirmedHours":2,"workOnHolidays":false}', datetime('now')),
  ('deposits', '{"enabled":false,"mode":"fixed","value":20000,"roundTo":1000,"seasons":[],"autoAlwaysAfterNoShows":null,"paymentInstructions":null}', datetime('now')),
  ('loyalty', '{"enabled":false,"everyN":10,"rewardType":"percent","rewardValue":20}', datetime('now')),
  ('goals', '{"monthlyIncome":null}', datetime('now')),
  ('policies', '{"text":"Llega puntual: después de 15 minutos de retraso la cita puede reprogramarse.\nSi no puedes asistir, avísame con 24 horas de anticipación."}', datetime('now'));
