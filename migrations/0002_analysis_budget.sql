CREATE TABLE analysis_budget (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES analysis_requests(id),
  period_utc TEXT NOT NULL,
  reserved_neurons INTEGER NOT NULL CHECK (reserved_neurons > 0),
  actual_neurons REAL CHECK (actual_neurons >= 0 AND actual_neurons <= 1000000000),
  accounted_neurons INTEGER GENERATED ALWAYS AS (
    CASE WHEN actual_neurons IS NULL THEN reserved_neurons
    ELSE CAST(actual_neurons AS INTEGER) + (actual_neurons > CAST(actual_neurons AS INTEGER)) END
  ) STORED
) STRICT;
CREATE INDEX analysis_budget_day ON analysis_budget (period_utc);
CREATE INDEX analysis_requests_user_status ON analysis_requests (user_id, status);

CREATE TABLE analysis_audit (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES analysis_requests(id),
  event TEXT NOT NULL CHECK (event IN ('accepted', 'failed', 'reconciled')),
  category TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (request_id, event)
) STRICT;

CREATE TRIGGER audit_budget_reservation AFTER INSERT ON analysis_budget
BEGIN
  INSERT INTO analysis_audit (request_id, event) VALUES (NEW.request_id, 'accepted');
END;

CREATE TRIGGER audit_analysis_failure AFTER UPDATE OF status ON analysis_requests
WHEN NEW.status = 'refunded'
BEGIN
  INSERT INTO analysis_audit (request_id, event, category)
  VALUES (NEW.id, 'failed', NEW.error_category);
END;

CREATE TRIGGER guard_budget_reconciliation BEFORE UPDATE OF actual_neurons ON analysis_budget
WHEN OLD.actual_neurons IS NOT NULL OR NEW.actual_neurons IS NULL
  OR (SELECT status FROM analysis_requests WHERE id = NEW.request_id) = 'reserved'
BEGIN
  SELECT RAISE(ABORT, 'invalid_budget_reconciliation');
END;

CREATE TRIGGER audit_budget_reconciliation AFTER UPDATE OF actual_neurons ON analysis_budget
BEGIN
  UPDATE analysis_metrics SET neurons = NEW.actual_neurons WHERE request_id = NEW.request_id;
  INSERT INTO analysis_audit (request_id, event, category)
  VALUES (NEW.request_id, 'reconciled',
    CASE WHEN NEW.accounted_neurons > NEW.reserved_neurons THEN 'above_reservation' ELSE 'measured' END);
END;
