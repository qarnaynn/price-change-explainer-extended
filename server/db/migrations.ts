export type Migration = { id: string; sql: string };

export const migrations: Migration[] = [
  {
    id: "001_core",
    sql: `
CREATE TABLE suppliers (
  lifnr TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT,
  currency TEXT,
  in_sap INTEGER NOT NULL DEFAULT 1 CHECK (in_sap IN (0,1)),
  created_at TEXT NOT NULL
);

CREATE TABLE items (
  matnr TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  uom TEXT,
  in_sap INTEGER NOT NULL DEFAULT 1 CHECK (in_sap IN (0,1)),
  created_at TEXT NOT NULL
);

CREATE TABLE item_suppliers (
  matnr TEXT NOT NULL REFERENCES items(matnr),
  lifnr TEXT NOT NULL REFERENCES suppliers(lifnr),
  in_sap INTEGER NOT NULL DEFAULT 1 CHECK (in_sap IN (0,1)),
  PRIMARY KEY (matnr, lifnr)
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('supplier','item_manager','procurement','admin')),
  lifnr TEXT REFERENCES suppliers(lifnr),
  contact_email TEXT,
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  disabled_at TEXT,
  last_login_at TEXT,
  CHECK ((role = 'supplier') = (lifnr IS NOT NULL))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE products (
  matnr TEXT PRIMARY KEY,
  description TEXT NOT NULL
);

CREATE TABLE bom_lines (
  product TEXT NOT NULL REFERENCES products(matnr),
  item_no TEXT NOT NULL,
  matnr TEXT NOT NULL,
  description TEXT,
  qty TEXT NOT NULL,
  uom TEXT,
  PRIMARY KEY (product, item_no)
);

CREATE TABLE sap_costed (
  product TEXT NOT NULL,
  item_no TEXT NOT NULL,
  matnr TEXT NOT NULL,
  unit_cost TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (product, item_no)
);

CREATE TABLE sap_costed_totals (
  product TEXT PRIMARY KEY,
  total TEXT NOT NULL,
  costing_date TEXT NOT NULL
);

CREATE TABLE sap_conditions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lifnr TEXT NOT NULL,
  matnr TEXT NOT NULL,
  price TEXT NOT NULL,
  currency TEXT NOT NULL,
  per INTEGER NOT NULL,
  valid_from TEXT NOT NULL,
  valid_to TEXT NOT NULL,
  source_row INTEGER
);
CREATE INDEX sap_conditions_item ON sap_conditions(matnr, lifnr);

CREATE TABLE fx_rates (
  currency TEXT NOT NULL,
  valid_from TEXT NOT NULL,
  rate TEXT NOT NULL,
  PRIMARY KEY (currency, valid_from)
);

CREATE TABLE old_bom_lines (
  product TEXT NOT NULL,
  matnr TEXT NOT NULL,
  qty TEXT NOT NULL,
  unit_cost TEXT NOT NULL,
  value TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (product, matnr)
);

CREATE TABLE old_bom_totals (
  product TEXT PRIMARY KEY,
  material_total TEXT NOT NULL,
  costing_date TEXT,
  source TEXT NOT NULL
);

CREATE TABLE submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  matnr TEXT NOT NULL REFERENCES items(matnr),
  lifnr TEXT NOT NULL REFERENCES suppliers(lifnr),
  user_id INTEGER REFERENCES users(id),
  price TEXT NOT NULL CHECK (price GLOB '[0-9]*' AND price NOT GLOB '*[^0-9.]*'),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  per INTEGER NOT NULL CHECK (per IN (1,100,1000)),
  effective_date TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 10),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
  flags TEXT NOT NULL DEFAULT '[]',
  baseline_price TEXT,
  baseline_currency TEXT,
  baseline_per INTEGER,
  baseline_source TEXT,
  change_pct TEXT,
  created_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web','import')),
  idempotency_key TEXT UNIQUE,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decision_note TEXT,
  exported_at TEXT,
  export_id INTEGER,
  sap_confirmed_at TEXT
);
CREATE UNIQUE INDEX one_pending_per_item_supplier ON submissions(matnr, lifnr) WHERE status = 'pending';
CREATE INDEX submissions_status ON submissions(status, created_at);
CREATE INDEX submissions_supplier ON submissions(lifnr, created_at);
CREATE INDEX submissions_item ON submissions(matnr, lifnr, status, effective_date);

CREATE TABLE exports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  filename TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  content TEXT NOT NULL
);

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX notifications_user ON notifications(user_id, read_at);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  actor_id INTEGER,
  actor_name TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  request_id TEXT,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE INDEX audit_ts ON audit_log(ts);
CREATE INDEX audit_target ON audit_log(target_type, target_id);

CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TRIGGER submissions_no_delete BEFORE DELETE ON submissions
BEGIN SELECT RAISE(ABORT, 'submissions cannot be deleted'); END;

CREATE TRIGGER submissions_keep_facts BEFORE UPDATE OF matnr, lifnr, price, currency, per, effective_date, reason, created_at, user_id ON submissions
BEGIN SELECT RAISE(ABORT, 'a submission cannot be edited, only decided'); END;

CREATE TABLE import_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  actor TEXT,
  summary TEXT NOT NULL
);

CREATE TABLE import_issues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES import_runs(id),
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  ref TEXT
);

CREATE TABLE ai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  day TEXT NOT NULL,
  user_id INTEGER,
  product TEXT,
  model TEXT,
  prompt_version TEXT,
  status TEXT NOT NULL,
  tokens_in INTEGER,
  tokens_out INTEGER,
  cost_usd REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  request_id TEXT,
  note TEXT
);
CREATE INDEX ai_calls_day ON ai_calls(day);
CREATE INDEX ai_calls_user ON ai_calls(user_id, ts);
`,
  },
];
