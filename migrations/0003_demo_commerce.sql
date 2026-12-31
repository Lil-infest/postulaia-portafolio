CREATE TABLE demo_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  scope TEXT NOT NULL CHECK (scope IN ('personal', 'institutional')),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE demo_credit_awards (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  account_id TEXT NOT NULL REFERENCES credit_accounts(id),
  idempotency_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'reward')),
  period_utc TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, idempotency_key),
  UNIQUE (user_id, kind, period_utc),
  UNIQUE (id, account_id)
) STRICT;

ALTER TABLE analysis_requests ADD COLUMN demo_details_json TEXT
  CHECK (demo_details_json IS NULL OR json_valid(demo_details_json));

DROP TRIGGER apply_credit_transaction;
DROP TRIGGER reserve_analysis;
DROP TRIGGER settle_analysis;
DROP INDEX one_settlement;
DROP INDEX one_opening_grant;
ALTER TABLE credit_transactions RENAME TO credit_transactions_cr04;

CREATE TABLE credit_transactions (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES credit_accounts(id),
  request_id TEXT,
  award_id TEXT UNIQUE,
  kind TEXT NOT NULL,
  delta INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (request_id, account_id) REFERENCES analysis_requests(id, account_id),
  FOREIGN KEY (award_id, account_id) REFERENCES demo_credit_awards(id, account_id),
  CHECK (
    (kind = 'grant' AND request_id IS NULL AND award_id IS NULL AND delta > 0) OR
    (request_id IS NOT NULL AND award_id IS NULL AND (
      (kind = 'reserve' AND delta = -1) OR (kind = 'consume' AND delta = 0) OR (kind = 'refund' AND delta = 1)
    )) OR
    (request_id IS NULL AND award_id IS NOT NULL AND (
      (kind = 'purchase' AND delta = 5) OR (kind = 'reward' AND delta = 1)
    ))
  ),
  UNIQUE (request_id, kind)
) STRICT;

INSERT INTO credit_transactions (id, account_id, request_id, kind, delta, created_at)
SELECT id, account_id, request_id, kind, delta, created_at FROM credit_transactions_cr04;
DROP TABLE credit_transactions_cr04;
CREATE UNIQUE INDEX one_settlement ON credit_transactions (request_id) WHERE kind IN ('consume', 'refund');
CREATE UNIQUE INDEX one_opening_grant ON credit_transactions (account_id) WHERE kind = 'grant';

CREATE TRIGGER apply_credit_transaction AFTER INSERT ON credit_transactions
BEGIN
  UPDATE credit_accounts SET available = available + NEW.delta WHERE id = NEW.account_id;
END;
CREATE TRIGGER reserve_analysis AFTER INSERT ON analysis_requests
BEGIN
  INSERT INTO credit_transactions (account_id, request_id, kind, delta)
  VALUES (NEW.account_id, NEW.id, 'reserve', -1);
END;
CREATE TRIGGER settle_analysis AFTER UPDATE OF status ON analysis_requests
BEGIN
  INSERT INTO credit_transactions (account_id, request_id, kind, delta)
  VALUES (NEW.account_id, NEW.id,
    CASE NEW.status WHEN 'consumed' THEN 'consume' ELSE 'refund' END,
    CASE NEW.status WHEN 'refunded' THEN 1 ELSE 0 END);
END;
CREATE TRIGGER apply_demo_award AFTER INSERT ON demo_credit_awards
BEGIN
  INSERT INTO credit_transactions (account_id, award_id, kind, delta)
  VALUES (NEW.account_id, NEW.id, NEW.kind, CASE NEW.kind WHEN 'purchase' THEN 5 ELSE 1 END);
END;
