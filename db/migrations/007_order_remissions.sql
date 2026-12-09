-- Additive only. No historical orders, payments or notifications are modified.
CREATE TABLE IF NOT EXISTS order_remissions (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
