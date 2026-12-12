-- Complimentary appointments (gifts: family, a favour, a courtesy). Nothing is charged and
-- their value doesn't count in income or expected totals; Dinero shows them apart.
ALTER TABLE appointments ADD COLUMN complimentary INTEGER NOT NULL DEFAULT 0;
