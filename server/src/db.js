import './env.js';
import sql from 'mssql';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/**
 * Connection settings. Either:
 *   DATABASE_URL  = ADO-style ("Server=tcp:host,1433;Initial Catalog=db;User ID=u;Password=p;Encrypt=true")
 *                   or URL-style ("mssql://user:pass@host:1433/db?encrypt=true")
 * or discrete:
 *   DB_SERVER, DB_NAME, DB_USER, DB_PASSWORD            (SQL authentication)
 *   DB_SERVER, DB_NAME, DB_AUTH=aad                     (Azure AD: az login locally, Managed Identity in Azure)
 */
function buildConfig() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const { DB_SERVER, DB_NAME, DB_USER, DB_PASSWORD, DB_AUTH, DB_PORT } = process.env;
  if (!DB_SERVER || !DB_NAME) throw new Error('Database not configured: set DATABASE_URL, or DB_SERVER and DB_NAME (see .env.example)');
  const cfg = {
    server: DB_SERVER,
    port: Number(DB_PORT) || 1433,
    database: DB_NAME,
    options: { encrypt: true, trustServerCertificate: process.env.DB_TRUST_CERT === '1' },
    // Opening a connection takes several slow round trips, so idle ones are kept for 10 minutes
    // rather than 30 seconds. They are still released in time for a serverless database to pause.
    pool: { max: 10, min: 0, idleTimeoutMillis: 10 * 60_000 },
    connectionTimeout: 60000,
    requestTimeout: 60000,
  };
  if (DB_AUTH === 'aad') cfg.authentication = { type: 'azure-active-directory-default', options: {} };
  else { cfg.user = DB_USER; cfg.password = DB_PASSWORD; }
  return cfg;
}

let pool = null;

/**
 * Connects (retrying while a serverless Azure SQL database resumes) and ensures the schema exists.
 * One-off data scripts pass `{ schema: false }` to connect without touching the table definitions.
 */
export async function initDb({ schema = true } = {}) {
  if (pool) return pool;
  const cfg = buildConfig();
  const attempts = 6;
  for (let i = 1; i <= attempts; i++) {
    try {
      pool = await new sql.ConnectionPool(cfg).connect();
      break;
    } catch (err) {
      const resuming = /40613|not currently available|ETIMEOUT|ESOCKET/i.test(String(err.message) + String(err.code));
      if (!resuming || i === attempts) throw err;
      console.log(`Database not ready (${err.code || err.message.slice(0, 60)}); retrying in 10s (${i}/${attempts})…`);
      await new Promise(r => setTimeout(r, 10000));
    }
  }
  if (schema) await pool.request().batch(SCHEMA);
  return pool;
}

export async function closeDb() { if (pool) { await pool.close(); pool = null; } }

function paramType(v) {
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) < 2147483647 ? sql.Int : sql.Float;
  if (typeof v === 'boolean') return sql.Bit;
  if (v instanceof Date) return sql.DateTime2;
  return sql.NVarChar;
}

/** Replace positional `?` placeholders with @p0, @p1… and bind values. */
function bind(request, text, params) {
  let i = 0;
  const converted = text.replace(/\?/g, () => `@p${i++}`);
  if (i !== params.length) throw new Error(`SQL expects ${i} params but got ${params.length}: ${text.slice(0, 80)}`);
  params.forEach((v, idx) => request.input(`p${idx}`, paramType(v), v === undefined ? null : v));
  return converted;
}

function makeQ(getRunner) {
  const exec = async (text, params) => {
    const request = getRunner().request();
    return request.query(bind(request, text, params));
  };
  return {
    all: async (text, ...params) => (await exec(text, params)).recordset ?? [],
    get: async (text, ...params) => (await exec(text, params)).recordset?.[0],
    run: async (text, ...params) => {
      const isInsert = /^\s*INSERT/i.test(text);
      const r = await exec(isInsert ? `${text}; SELECT CAST(SCOPE_IDENTITY() AS INT) AS id` : text, params);
      const sets = r.recordsets || [];
      return { lastInsertRowid: isInsert ? sets[sets.length - 1]?.[0]?.id : undefined, changes: r.rowsAffected?.[0] ?? 0 };
    },
  };
}

/** Query helpers on the shared pool: q.all(sql, ...params), q.get(...), q.run(...) */
export const q = makeQ(() => {
  if (!pool) throw new Error('Database not initialised: call initDb() first');
  return pool;
});

/** Run several statements atomically: await tx(async t => { await t.run(...); }) */
export async function tx(fn) {
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const result = await fn(makeQ(() => transaction));
    await transaction.commit();
    return result;
  } catch (err) {
    await transaction.rollback().catch(() => {});
    throw err;
  }
}

/**
 * Schema. SQL Server forbids multiple cascade paths to one table, so only the
 * single-path relations cascade (project→shares/items→contracts, user→shares/feedback).
 * transactions, documents and feedback are cleaned up explicitly in cascade.js.
 * Statements here must not reference a column added earlier in the same batch.
 */
const SCHEMA = `
IF OBJECT_ID('rz_users','U') IS NULL
CREATE TABLE rz_users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(200) NOT NULL,
  email NVARCHAR(320) NOT NULL UNIQUE,
  password_hash NVARCHAR(200) NOT NULL,
  role NVARCHAR(10) NOT NULL CONSTRAINT ck_rz_users_role CHECK (role IN ('admin','user','accountant','tenant')),
  phone NVARCHAR(50) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

-- Databases created before the accountant role existed still carry the old two-role check.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('rz_users') AND definition LIKE '%role%' AND definition NOT LIKE '%accountant%')
BEGIN
  DECLARE @ck SYSNAME = (SELECT TOP 1 name FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('rz_users') AND definition LIKE '%role%' AND definition NOT LIKE '%accountant%');
  EXEC('ALTER TABLE rz_users DROP CONSTRAINT [' + @ck + ']');
  EXEC('ALTER TABLE rz_users ADD CONSTRAINT ck_rz_users_role CHECK (role IN (''admin'',''user'',''accountant''))');
END

-- Tenants sign in to see their rent and pay it: a fourth role.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('rz_users') AND definition LIKE '%role%' AND definition NOT LIKE '%tenant%')
BEGIN
  DECLARE @ck2 SYSNAME = (SELECT TOP 1 name FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('rz_users') AND definition LIKE '%role%' AND definition NOT LIKE '%tenant%');
  EXEC('ALTER TABLE rz_users DROP CONSTRAINT [' + @ck2 + ']');
  EXEC('ALTER TABLE rz_users ADD CONSTRAINT ck_rz_users_role CHECK (role IN (''admin'',''user'',''accountant'',''tenant''))');
END

IF OBJECT_ID('rz_projects','U') IS NULL
CREATE TABLE rz_projects (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(200) NOT NULL,
  location NVARCHAR(300) NULL,
  description NVARCHAR(MAX) NULL,
  type NVARCHAR(50) NOT NULL DEFAULT 'building',
  total_investment DECIMAL(18,2) NOT NULL DEFAULT 0,
  status NVARCHAR(30) NOT NULL DEFAULT 'active',
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('rz_project_shares','U') IS NULL
CREATE TABLE rz_project_shares (
  id INT IDENTITY(1,1) PRIMARY KEY,
  project_id INT NOT NULL REFERENCES rz_projects(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES rz_users(id) ON DELETE CASCADE,
  share_percent DECIMAL(7,4) NOT NULL CHECK (share_percent > 0 AND share_percent <= 100),
  invested_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
  CONSTRAINT uq_rz_project_shares UNIQUE (project_id, user_id)
);

-- Shares change over time; profit is attributed month by month using the share in force then.
-- rz_project_shares holds the current share (used for access); this table holds every change.
IF OBJECT_ID('rz_share_history','U') IS NULL
CREATE TABLE rz_share_history (
  id INT IDENTITY(1,1) PRIMARY KEY,
  project_id INT NOT NULL REFERENCES rz_projects(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES rz_users(id) ON DELETE CASCADE,
  share_percent DECIMAL(7,4) NOT NULL CHECK (share_percent >= 0 AND share_percent <= 100),
  effective_from NVARCHAR(10) NOT NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('rz_items','U') IS NULL
CREATE TABLE rz_items (
  id INT IDENTITY(1,1) PRIMARY KEY,
  project_id INT NOT NULL REFERENCES rz_projects(id) ON DELETE CASCADE,
  name NVARCHAR(200) NOT NULL,
  type NVARCHAR(50) NOT NULL DEFAULT 'shop',
  floor NVARCHAR(50) NULL,
  area_sqft DECIMAL(12,2) NULL,
  expected_rent DECIMAL(18,2) NOT NULL DEFAULT 0,
  status NVARCHAR(20) NOT NULL DEFAULT 'vacant' CHECK (status IN ('vacant','rented','maintenance')),
  notes NVARCHAR(MAX) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('rz_contracts','U') IS NULL
CREATE TABLE rz_contracts (
  id INT IDENTITY(1,1) PRIMARY KEY,
  item_id INT NOT NULL REFERENCES rz_items(id) ON DELETE CASCADE,
  tenant_name NVARCHAR(200) NOT NULL,
  tenant_phone NVARCHAR(50) NULL,
  tenant_email NVARCHAR(320) NULL,
  tenant_id_number NVARCHAR(100) NULL,
  tenant_address NVARCHAR(500) NULL,
  business_name NVARCHAR(200) NULL,
  start_date NVARCHAR(10) NOT NULL,
  end_date NVARCHAR(10) NOT NULL,
  monthly_rent DECIMAL(18,2) NOT NULL DEFAULT 0,
  deposit DECIMAL(18,2) NOT NULL DEFAULT 0,
  payment_day INT NOT NULL DEFAULT 1,
  status NVARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','terminated')),
  notes NVARCHAR(MAX) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('rz_transactions','U') IS NULL
CREATE TABLE rz_transactions (
  id INT IDENTITY(1,1) PRIMARY KEY,
  project_id INT NOT NULL REFERENCES rz_projects(id),
  item_id INT NULL REFERENCES rz_items(id),
  contract_id INT NULL REFERENCES rz_contracts(id),
  type NVARCHAR(10) NOT NULL CHECK (type IN ('income','expense')),
  category NVARCHAR(50) NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  [date] NVARCHAR(10) NOT NULL,
  description NVARCHAR(1000) NULL,
  affects_pnl BIT NOT NULL DEFAULT 1,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
-- Security deposits, refunds and transfers are recorded but kept out of profit (affects_pnl = 0).
IF COL_LENGTH('rz_transactions', 'affects_pnl') IS NULL
  ALTER TABLE rz_transactions ADD affects_pnl BIT NOT NULL DEFAULT 1;

IF OBJECT_ID('rz_distributions','U') IS NULL
CREATE TABLE rz_distributions (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES rz_users(id) ON DELETE CASCADE,
  project_id INT NULL REFERENCES rz_projects(id),
  amount DECIMAL(18,2) NOT NULL,
  [date] NVARCHAR(10) NOT NULL,
  mode NVARCHAR(50) NULL,
  notes NVARCHAR(1000) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

-- ----- Accounts module (double entry) -----
-- The general ledger is not stored as a copy: it is derived on the fly from rz_transactions,
-- rz_distributions and the manual vouchers below (see ledger.js), so the books can never drift
-- from the project figures.
IF OBJECT_ID('rz_accounts','U') IS NULL
CREATE TABLE rz_accounts (
  id INT IDENTITY(1,1) PRIMARY KEY,
  code NVARCHAR(20) NULL,
  name NVARCHAR(200) NOT NULL,
  type NVARCHAR(10) NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  subtype NVARCHAR(30) NOT NULL,
  system_key NVARCHAR(30) NULL,
  description NVARCHAR(500) NULL,
  is_active BIT NOT NULL DEFAULT 1,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT uq_rz_accounts_type_name UNIQUE (type, name)
);

IF OBJECT_ID('rz_journal_entries','U') IS NULL
CREATE TABLE rz_journal_entries (
  id INT IDENTITY(1,1) PRIMARY KEY,
  voucher_type NVARCHAR(10) NOT NULL CHECK (voucher_type IN ('journal','receipt','payment','contra','opening')),
  seq INT NOT NULL,
  entry_no NVARCHAR(20) NOT NULL,
  [date] NVARCHAR(10) NOT NULL,
  reference NVARCHAR(100) NULL,
  narration NVARCHAR(1000) NULL,
  created_by INT NULL REFERENCES rz_users(id) ON DELETE SET NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NULL
);

IF OBJECT_ID('rz_journal_lines','U') IS NULL
CREATE TABLE rz_journal_lines (
  id INT IDENTITY(1,1) PRIMARY KEY,
  entry_id INT NOT NULL REFERENCES rz_journal_entries(id) ON DELETE CASCADE,
  line_no INT NOT NULL,
  account_id INT NOT NULL REFERENCES rz_accounts(id),
  project_id INT NULL CONSTRAINT fk_rz_journal_lines_project REFERENCES rz_projects(id),
  debit DECIMAL(18,2) NOT NULL DEFAULT 0,
  credit DECIMAL(18,2) NOT NULL DEFAULT 0,
  description NVARCHAR(500) NULL
);

-- Cash or bank account a receipt went into / a payment came out of. NULL = not recorded
-- (posted to the "Cash & Bank - Unallocated" account).
IF COL_LENGTH('rz_transactions', 'account_id') IS NULL
  ALTER TABLE rz_transactions ADD account_id INT NULL REFERENCES rz_accounts(id);
IF COL_LENGTH('rz_distributions', 'account_id') IS NULL
  ALTER TABLE rz_distributions ADD account_id INT NULL REFERENCES rz_accounts(id);

-- A tenant's login is attached to their tenancy. Rent dues are counted from dues_from, with
-- anything owed before that date carried as opening_due (see rent.js).
IF COL_LENGTH('rz_contracts', 'tenant_user_id') IS NULL
  ALTER TABLE rz_contracts ADD tenant_user_id INT NULL CONSTRAINT fk_rz_contracts_tenant REFERENCES rz_users(id) ON DELETE SET NULL;
IF COL_LENGTH('rz_contracts', 'dues_from') IS NULL
  ALTER TABLE rz_contracts ADD dues_from NVARCHAR(10) NULL;
IF COL_LENGTH('rz_contracts', 'opening_due') IS NULL
  ALTER TABLE rz_contracts ADD opening_due DECIMAL(18,2) NOT NULL CONSTRAINT df_rz_contracts_opening_due DEFAULT 0;

-- One row per attempt to pay rent online. A paid row points at the receipt it produced.
IF OBJECT_ID('rz_rent_payments','U') IS NULL
CREATE TABLE rz_rent_payments (
  id INT IDENTITY(1,1) PRIMARY KEY,
  contract_id INT NOT NULL REFERENCES rz_contracts(id) ON DELETE CASCADE,
  user_id INT NULL,
  amount DECIMAL(18,2) NOT NULL,
  status NVARCHAR(20) NOT NULL DEFAULT 'created',
  link_id NVARCHAR(60) NULL,
  link_url NVARCHAR(300) NULL,
  gateway_payment_id NVARCHAR(60) NULL,
  transaction_id INT NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  paid_at DATETIME2 NULL
);

-- Photograph of the property, shown on the project on the website and in the app.
IF COL_LENGTH('rz_projects', 'image_file') IS NULL
  ALTER TABLE rz_projects ADD image_file NVARCHAR(255) NULL;
-- Photograph of a single unit: the tenant sees it at the top of their home screen.
IF COL_LENGTH('rz_items', 'image_file') IS NULL
  ALTER TABLE rz_items ADD image_file NVARCHAR(255) NULL;

IF OBJECT_ID('rz_documents','U') IS NULL
CREATE TABLE rz_documents (
  id INT IDENTITY(1,1) PRIMARY KEY,
  project_id INT NOT NULL REFERENCES rz_projects(id),
  item_id INT NULL REFERENCES rz_items(id),
  contract_id INT NULL REFERENCES rz_contracts(id),
  title NVARCHAR(300) NOT NULL,
  category NVARCHAR(50) NOT NULL DEFAULT 'other',
  file_name NVARCHAR(200) NOT NULL,
  original_name NVARCHAR(300) NOT NULL,
  mime_type NVARCHAR(100) NULL,
  size INT NULL,
  uploaded_by INT NULL REFERENCES rz_users(id) ON DELETE SET NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('rz_feedback','U') IS NULL
CREATE TABLE rz_feedback (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES rz_users(id) ON DELETE CASCADE,
  project_id INT NOT NULL REFERENCES rz_projects(id),
  item_id INT NULL REFERENCES rz_items(id),
  message NVARCHAR(MAX) NOT NULL,
  admin_reply NVARCHAR(MAX) NULL,
  replied_at DATETIME2 NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF OBJECT_ID('rz_settings','U') IS NULL
CREATE TABLE rz_settings (
  [key] NVARCHAR(50) PRIMARY KEY,
  value NVARCHAR(MAX) NOT NULL,
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_items_items_project' AND object_id = OBJECT_ID('rz_items')) CREATE INDEX ix_rz_items_items_project ON rz_items(project_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_contracts_contracts_item' AND object_id = OBJECT_ID('rz_contracts')) CREATE INDEX ix_rz_contracts_contracts_item ON rz_contracts(item_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_transactions_tx_project' AND object_id = OBJECT_ID('rz_transactions')) CREATE INDEX ix_rz_transactions_tx_project ON rz_transactions(project_id, [date]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_transactions_tx_item' AND object_id = OBJECT_ID('rz_transactions')) CREATE INDEX ix_rz_transactions_tx_item ON rz_transactions(item_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_project_shares_shares_user' AND object_id = OBJECT_ID('rz_project_shares')) CREATE INDEX ix_rz_project_shares_shares_user ON rz_project_shares(user_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_documents_docs_project' AND object_id = OBJECT_ID('rz_documents')) CREATE INDEX ix_rz_documents_docs_project ON rz_documents(project_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_feedback_feedback_project' AND object_id = OBJECT_ID('rz_feedback')) CREATE INDEX ix_rz_feedback_feedback_project ON rz_feedback(project_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_distributions_user' AND object_id = OBJECT_ID('rz_distributions')) CREATE INDEX ix_rz_distributions_user ON rz_distributions(user_id, [date]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_journal_entries_date' AND object_id = OBJECT_ID('rz_journal_entries')) CREATE INDEX ix_rz_journal_entries_date ON rz_journal_entries([date]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_journal_lines_entry' AND object_id = OBJECT_ID('rz_journal_lines')) CREATE INDEX ix_rz_journal_lines_entry ON rz_journal_lines(entry_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_journal_lines_account' AND object_id = OBJECT_ID('rz_journal_lines')) CREATE INDEX ix_rz_journal_lines_account ON rz_journal_lines(account_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'ix_rz_share_history_pu' AND object_id = OBJECT_ID('rz_share_history')) CREATE INDEX ix_rz_share_history_pu ON rz_share_history(project_id, user_id, effective_from);
`;
