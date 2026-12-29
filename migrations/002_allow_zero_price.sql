-- Match the reference simulator: unit price and line totals may be zero.
-- Rebuild only the child table, preserving every existing item and identifier.
CREATE TABLE request_items_new (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES purchase_requests(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  unit_price_rupiah INTEGER NOT NULL CHECK (unit_price_rupiah BETWEEN 0 AND 1000000000000),
  line_total_rupiah INTEGER GENERATED ALWAYS AS (quantity * unit_price_rupiah) STORED,
  CHECK (line_total_rupiah BETWEEN 0 AND 1000000000000)
) STRICT;

INSERT INTO request_items_new (id, request_id, name, quantity, unit_price_rupiah)
SELECT id, request_id, name, quantity, unit_price_rupiah FROM request_items;
DROP TABLE request_items;
ALTER TABLE request_items_new RENAME TO request_items;
CREATE INDEX idx_items_request ON request_items(request_id);
