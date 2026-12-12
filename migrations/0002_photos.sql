-- Photos: the gallery becomes editable from the app, and appointments can keep photos of the result.
-- Media files live in Workers KV (or R2 later); `r2_key` holds the storage key ("u/<uuid>")
-- or "static/<name>" for the starter photos bundled in /public/images.

ALTER TABLE gallery ADD COLUMN width INTEGER;
ALTER TABLE gallery ADD COLUMN height INTEGER;
ALTER TABLE appointment_photos ADD COLUMN client_id TEXT REFERENCES clients (id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS gallery_sort ON gallery (sort);
CREATE INDEX IF NOT EXISTS appointment_photos_client ON appointment_photos (client_id);

-- Starter gallery: Tatiana's real work. She can hide, reorder, caption or link each one to a service.
INSERT INTO gallery (id, r2_key, caption, sort, visible, width, height, created_at) VALUES
  ('gal-01', 'static/work-burgundy', 'Uñas almendradas color vino, brillo espejo', 1, 1, 960, 1200, datetime('now')),
  ('gal-02', 'static/work-french-gold', 'Francés blanco con glitter dorado y hoja de oro', 2, 1, 960, 1200, datetime('now')),
  ('gal-03', 'static/work-pink-flower', 'Rosa con glitter, flor blanca y cristales', 3, 1, 960, 1200, datetime('now')),
  ('gal-04', 'static/work-dots-flowers', 'Diseño a mano: puntos y flores color vino', 4, 1, 960, 1200, datetime('now')),
  ('gal-05', 'static/work-nude-design', 'Tonos nude y chocolate con línea metálica', 5, 1, 960, 1200, datetime('now')),
  ('gal-06', 'static/work-french-hearts', 'Francés vino con corazones y puntos', 6, 1, 960, 1200, datetime('now')),
  ('gal-07', 'static/work-pink-pearl', 'Rosa perlado con flores en relieve', 7, 1, 960, 1200, datetime('now')),
  ('gal-08', 'static/work-pink-glitter', 'Rosa con brillo y francés suave', 8, 1, 960, 1200, datetime('now')),
  ('gal-09', 'static/work-french-gold-leaf', 'Francés con hoja de oro y blanco', 9, 1, 960, 1200, datetime('now'));
