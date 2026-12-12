-- Other income: money Tatiana earns outside her appointments (a day's work somewhere else,
-- selling products, a class…). Counts in her overall income and profit in Dinero.
CREATE TABLE other_income (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('external_work', 'product_sale', 'class', 'other')),
  description TEXT,
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'nequi', 'daviplata', 'transfer', 'card', 'other')),
  received_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX other_income_received_at ON other_income (received_at);
