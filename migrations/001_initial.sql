CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('EMPLOYEE', 'MANAGER'))
) STRICT;

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  csrf_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE purchase_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL UNIQUE,
  requester_id INTEGER NOT NULL REFERENCES users(id),
  request_date TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (length(purpose) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED')),
  total_rupiah INTEGER NOT NULL CHECK (total_rupiah BETWEEN 0 AND 1000000000000),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE request_items (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES purchase_requests(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  unit_price_rupiah INTEGER NOT NULL CHECK (unit_price_rupiah BETWEEN 1 AND 1000000000000),
  line_total_rupiah INTEGER GENERATED ALWAYS AS (quantity * unit_price_rupiah) STORED,
  CHECK (line_total_rupiah BETWEEN 1 AND 1000000000000)
) STRICT;

CREATE TABLE approval_history (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES purchase_requests(id),
  actor_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('CREATED', 'UPDATED', 'SUBMITTED', 'APPROVED', 'REJECTED')),
  comment TEXT NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
  occurred_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_requests_requester ON purchase_requests(requester_id, id DESC);
CREATE INDEX idx_requests_status ON purchase_requests(status, id DESC);
CREATE INDEX idx_items_request ON request_items(request_id);
CREATE INDEX idx_history_request ON approval_history(request_id, id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

-- Audit records cannot be rewritten or deleted by the application.
CREATE TRIGGER history_no_update BEFORE UPDATE ON approval_history
BEGIN SELECT RAISE(ABORT, 'Audit history is immutable'); END;
CREATE TRIGGER history_no_delete BEFORE DELETE ON approval_history
BEGIN SELECT RAISE(ABORT, 'Audit history is immutable'); END;
