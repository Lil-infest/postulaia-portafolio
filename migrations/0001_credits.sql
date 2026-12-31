CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL
) STRICT;

CREATE TABLE institutions (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL
) STRICT;

CREATE TABLE institution_memberships (
  user_id TEXT NOT NULL REFERENCES users(id),
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  is_default INTEGER NOT NULL CHECK (is_default IN (0, 1)),
  PRIMARY KEY (user_id, institution_id)
) STRICT;
CREATE UNIQUE INDEX one_default_institution ON institution_memberships (user_id)
  WHERE active = 1 AND is_default = 1;

CREATE TABLE credit_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT UNIQUE REFERENCES users(id),
  institution_id TEXT UNIQUE REFERENCES institutions(id),
  available INTEGER NOT NULL DEFAULT 0 CHECK (available >= 0),
  CHECK ((user_id IS NULL) <> (institution_id IS NULL))
) STRICT;

CREATE TABLE analysis_requests (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  account_id TEXT NOT NULL REFERENCES credit_accounts(id),
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'consumed', 'refunded')),
  score_json TEXT CHECK (score_json IS NULL OR json_valid(score_json)),
  error_category TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  settled_at TEXT,
  UNIQUE (user_id, idempotency_key),
  UNIQUE (id, account_id),
  CHECK (
    (status = 'reserved' AND settled_at IS NULL AND score_json IS NULL AND error_category IS NULL) OR
    (status = 'consumed' AND settled_at IS NOT NULL AND score_json IS NOT NULL AND error_category IS NULL) OR
    (status = 'refunded' AND settled_at IS NOT NULL AND score_json IS NULL AND error_category IS NOT NULL)
  )
) STRICT;

CREATE TABLE credit_transactions (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES credit_accounts(id),
  request_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('grant', 'reserve', 'consume', 'refund')),
  delta INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (request_id, account_id) REFERENCES analysis_requests(id, account_id),
  CHECK (
    (kind = 'grant' AND request_id IS NULL AND delta > 0) OR
    (request_id IS NOT NULL AND (
      (kind = 'reserve' AND delta = -1) OR (kind = 'consume' AND delta = 0) OR
      (kind = 'refund' AND delta = 1)
    ))
  ),
  UNIQUE (request_id, kind)
) STRICT;
CREATE UNIQUE INDEX one_settlement ON credit_transactions (request_id) WHERE kind IN ('consume', 'refund');
CREATE UNIQUE INDEX one_opening_grant ON credit_transactions (account_id) WHERE kind = 'grant';

CREATE TABLE analysis_metrics (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES analysis_requests(id),
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source = 'simulada'),
  latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
  input_tokens INTEGER CHECK (input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens >= 0),
  total_tokens INTEGER CHECK (total_tokens >= 0),
  reasoning_tokens INTEGER CHECK (reasoning_tokens >= 0),
  neurons REAL CHECK (neurons >= 0),
  theoretical_usd REAL CHECK (theoretical_usd >= 0)
) STRICT;

CREATE TRIGGER apply_credit_transaction AFTER INSERT ON credit_transactions
BEGIN
  UPDATE credit_accounts SET available = available + NEW.delta WHERE id = NEW.account_id;
END;

CREATE TRIGGER reserve_analysis AFTER INSERT ON analysis_requests
BEGIN
  INSERT INTO credit_transactions (account_id, request_id, kind, delta)
  VALUES (NEW.account_id, NEW.id, 'reserve', -1);
END;

CREATE TRIGGER guard_analysis_state BEFORE UPDATE OF status ON analysis_requests
WHEN OLD.status <> 'reserved' OR NEW.status NOT IN ('consumed', 'refunded')
BEGIN
  SELECT RAISE(ABORT, 'invalid_state_transition');
END;

CREATE TRIGGER settle_analysis AFTER UPDATE OF status ON analysis_requests
BEGIN
  INSERT INTO credit_transactions (account_id, request_id, kind, delta)
  VALUES (NEW.account_id, NEW.id,
    CASE NEW.status WHEN 'consumed' THEN 'consume' ELSE 'refund' END,
    CASE NEW.status WHEN 'refunded' THEN 1 ELSE 0 END);
END;
