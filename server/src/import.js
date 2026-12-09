// Replaces ALL app data (rz_* tables) with the contents of a JSON export.
//   npm run import                       -> uses data/rahazone_db_import.json
//   npm run import -- path/to/file.json
// Placeholder password hashes ("REPLACE_WITH_APP_PASSWORD_HASH") are replaced with a bcrypt hash of
// the IMPORT_PASSWORD environment variable, which must then be set (nothing is imported without it);
// every such user should change it after first login.
// Only database rows are touched: uploaded document files in storage are left in place.
// The accountant's own work survives an import: the chart of accounts, journal vouchers and the accounts
// settings (financial year, lock date) are kept. Cash/bank accounts picked on transactions are reset.
import './env.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { initDb, closeDb, q, tx } from './db.js';
import { ensureAccounts } from './ledger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(__dirname, '..', 'data', 'rahazone_db_import.json');
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const tables = data.tables || data;

const PLACEHOLDER = 'REPLACE_WITH_APP_PASSWORD_HASH';
const needsPassword = (tables.rz_users || []).some(u => !u.password_hash || u.password_hash === PLACEHOLDER);
const defaultPassword = process.env.IMPORT_PASSWORD || '';
if (needsPassword && !defaultPassword) {
  console.error('Some users in the import have no password. Set IMPORT_PASSWORD to the password they should start with, then run again. Nothing was changed.');
  process.exit(1);
}
const defaultHash = needsPassword ? bcrypt.hashSync(defaultPassword, 10) : null;

// Insert order respects foreign keys; deletion happens in reverse.
const ORDER = [
  ['rz_users', ['id', 'name', 'email', 'password_hash', 'role', 'phone']],
  ['rz_projects', ['id', 'name', 'location', 'description', 'type', 'total_investment', 'status']],
  ['rz_project_shares', ['id', 'project_id', 'user_id', 'share_percent', 'invested_amount']],
  ['rz_share_history', ['id', 'project_id', 'user_id', 'share_percent', 'effective_from']],
  ['rz_items', ['id', 'project_id', 'name', 'type', 'floor', 'area_sqft', 'expected_rent', 'status', 'notes']],
  ['rz_contracts', ['id', 'item_id', 'tenant_name', 'tenant_phone', 'tenant_email', 'tenant_id_number', 'tenant_address', 'business_name', 'start_date', 'end_date', 'monthly_rent', 'deposit', 'payment_day', 'status', 'notes']],
  ['rz_transactions', ['id', 'project_id', 'item_id', 'contract_id', 'type', 'category', 'amount', 'date', 'description', 'affects_pnl']],
  ['rz_distributions', ['id', 'user_id', 'project_id', 'amount', 'date', 'mode', 'notes']],
  ['rz_documents', ['id', 'project_id', 'item_id', 'contract_id', 'title', 'category', 'file_name', 'original_name', 'mime_type', 'size', 'uploaded_by']],
  ['rz_feedback', ['id', 'user_id', 'project_id', 'item_id', 'message', 'admin_reply', 'replied_at']],
  ['rz_settings', ['key', 'value']],
];
const DEFAULTS = {
  rz_projects: { type: 'building', total_investment: 0, status: 'active' },
  rz_project_shares: { invested_amount: 0 },
  rz_items: { type: 'shop', expected_rent: 0, status: 'vacant' },
  rz_contracts: { monthly_rent: 0, deposit: 0, payment_day: 1, status: 'active' },
  rz_transactions: { affects_pnl: true },
  rz_documents: { category: 'other' },
};

await initDb();

const before = {};
for (const [t] of ORDER) before[t] = (await q.get(`SELECT COUNT(*) AS n FROM ${t}`)).n;

// Settings owned by the accounts module: carried over unless the import file sets them itself.
const KEEP_SETTINGS = ['accounts_seeded', 'fy_start_month', 'books_locked_until'];
const keptSettings = (await q.all('SELECT [key], value FROM rz_settings'))
  .filter(s => KEEP_SETTINGS.includes(s.key) && !(tables.rz_settings || []).some(r => r.key === s.key));

let placeholders = 0, untagged = 0;
await tx(async t => {
  // Journal lines point at projects, which are about to be deleted and re-created with the same ids.
  await t.run('ALTER TABLE rz_journal_lines NOCHECK CONSTRAINT fk_rz_journal_lines_project');
  for (const [table] of [...ORDER].reverse()) await t.run(`DELETE FROM ${table}`);

  for (const [table, cols] of ORDER) {
    const rows = tables[table] || [];
    const hasId = cols[0] === 'id';
    if (hasId) {
      let next = Math.max(0, ...rows.map(r => r.id ?? 0));
      for (const r of rows) if (r.id == null) r.id = ++next;
      await t.run(`DBCC CHECKIDENT ('${table}', RESEED, 0)`);
    }
    // IDENTITY_INSERT does not carry over to parameterised statements (sp_executesql), so it is set per statement.
    const pre = hasId ? `SET IDENTITY_INSERT ${table} ON; ` : '';
    const post = hasId ? `; SET IDENTITY_INSERT ${table} OFF` : '';
    for (const r of rows) {
      if (table === 'rz_users' && (!r.password_hash || r.password_hash === PLACEHOLDER)) { r.password_hash = defaultHash; placeholders++; }
      const values = cols.map(c => {
        let v = r[c];
        if (v === undefined || v === null) v = DEFAULTS[table]?.[c] ?? null;
        if (c === 'replied_at' && v) v = new Date(v);
        return v;
      });
      await t.run(`${pre}INSERT INTO ${table} (${cols.map(c => `[${c}]`).join(',')}) VALUES (${cols.map(() => '?').join(',')})${post}`, ...values);
    }
  }
  for (const s of keptSettings) await t.run('INSERT INTO rz_settings ([key], value) VALUES (?, ?)', s.key, s.value);
  untagged = (await t.run('UPDATE rz_journal_lines SET project_id = NULL WHERE project_id IS NOT NULL AND project_id NOT IN (SELECT id FROM rz_projects)')).changes;
  await t.run('ALTER TABLE rz_journal_lines WITH CHECK CHECK CONSTRAINT fk_rz_journal_lines_project');
});
await ensureAccounts(); // accounts for any new income/expense categories

console.log(`Imported ${path.basename(file)}`);
console.log('Table                 before -> after');
for (const [t] of ORDER) {
  const after = (await q.get(`SELECT COUNT(*) AS n FROM ${t}`)).n;
  console.log(`  ${t.padEnd(20)} ${String(before[t]).padStart(5)} -> ${after}`);
}
if (untagged) console.log(`${untagged} journal line(s) pointed at a project that no longer exists; their project tag was cleared.`);
if (placeholders) console.log(`${placeholders} user(s) had placeholder hashes; their password is the IMPORT_PASSWORD value.`);
await closeDb();
