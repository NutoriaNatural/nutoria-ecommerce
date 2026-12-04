-- Additive only. Historical orders remain valid without shipment data.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS shipment_carrier TEXT,
  ADD COLUMN IF NOT EXISTS shipment_carrier_name TEXT,
  ADD COLUMN IF NOT EXISTS shipment_tracking_number TEXT;

ALTER TABLE order_status_history
  ADD COLUMN IF NOT EXISTS shipment_change JSONB;
