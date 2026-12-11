/**
 * Brings the office's tenant list into the app: one tenancy contract per rented room, and each
 * unit named by its room number and marked rented or vacant.
 *
 *   node src/import-tenants.js <tenants.json>            shows what would change, changes nothing
 *   node src/import-tenants.js <tenants.json> --apply    makes the changes, all or none
 *
 * <tenants.json> comes from data/read_tenant_list.py. Rooms are matched to the units already in
 * the app by room number; nothing is created or deleted, and no transaction is touched. A unit
 * that already has an active contract is left alone, so running this twice is harmless.
 */
import fs from 'node:fs';
import { initDb, closeDb, q, tx } from './db.js';

const [file, flag] = process.argv.slice(2);
if (!file) { console.error('Usage: node src/import-tenants.js <tenants.json> [--apply]'); process.exit(1); }
const apply = flag === '--apply';
const buildings = JSON.parse(fs.readFileSync(file, 'utf8'));

/** The tenant list gives no end date. Leases are taken to renew yearly: the day before the next anniversary. */
function nextAnniversaryEnd(start, today) {
  const [, m, d] = start.split('-').map(Number);
  let y = Number(today.slice(0, 4));
  const on = (year) => new Date(Date.UTC(year, m - 1, d)).toISOString().slice(0, 10);
  while (on(y) <= today) y++;
  return new Date(Date.parse(on(y)) - 86_400_000).toISOString().slice(0, 10);
}

/** "52/526" stays as is; "70/2169 A,B,C,D" is matched on "70/2169 A". */
const roomHead = (room) => (room.match(/^\S+\s+[A-Za-z]/) || [room])[0];
/** The part of an existing unit name after the room number, e.g. the tenant the earlier import put there. */
const nameTail = (name) => (name.includes(' - ') ? name.slice(name.indexOf(' - ') + 3).trim() : '');

await initDb({ schema: false }); // data only: table definitions are not touched
const today = new Date().toISOString().slice(0, 10);
const projects = await q.all('SELECT id, name, location FROM rz_projects');
const items = await q.all('SELECT * FROM rz_items');
const active = await q.all("SELECT item_id FROM rz_contracts WHERE status = 'active'");

const plan = [];
for (const b of buildings) {
  // "RAHA TOWER - MODERN , CALICUT": the area after the dash is what the project's location starts with.
  const area = (b.title.split(' - ')[1] || '').split(',')[0].trim().toLowerCase();
  const project = projects.filter(p => area && (p.location || '').toLowerCase().includes(area));
  if (project.length !== 1) throw new Error(`Cannot tell which project "${b.title}" is (${project.length} match)`);
  for (const r of b.rooms) {
    const head = roomHead(r.room).toLowerCase();
    const unit = items.filter(i => i.project_id === project[0].id && i.name.toLowerCase().startsWith(head));
    if (unit.length !== 1) throw new Error(`Room "${r.room}" matches ${unit.length} units in ${project[0].name}`);
    const u = unit[0];
    const before = nameTail(u.name);
    const sameTenant = !r.vacant && before.toLowerCase().startsWith(r.tenant_name.toLowerCase());
    // The earlier import kept the tenant in the unit's name. Keep that on record when it has changed.
    const note = before && !/^vacant$/i.test(before) && !sameTenant ? `Earlier tenant in the 2024-25 records: ${before}.` : null;
    plan.push({
      project: project[0].name, unit: u, room: r,
      item: {
        name: r.room,
        status: r.vacant ? (u.status === 'maintenance' ? 'maintenance' : 'vacant') : 'rented',
        expected_rent: r.vacant ? u.expected_rent : r.monthly_rent,
        notes: note && !(u.notes || '').includes(note) ? [u.notes, note].filter(Boolean).join('\n') : u.notes,
      },
      contract: r.vacant || active.some(a => a.item_id === u.id) ? null : {
        tenant_name: r.tenant_name, tenant_phone: r.tenant_phone, business_name: r.business_name,
        start_date: r.start_date, end_date: nextAnniversaryEnd(r.start_date, today),
        monthly_rent: r.monthly_rent, deposit: r.deposit, payment_day: 1,
        notes: ['From the office tenant list. The list gives no end date or rent day: the end is set to the next anniversary of the start and rent is taken as due on the 1st.', r.remarks].filter(Boolean).join(' '),
      },
    });
  }
}

for (const p of plan) {
  const c = p.contract;
  console.log(`${p.project} | unit ${p.unit.id} "${p.unit.name}" -> "${p.item.name}" [${p.unit.status} -> ${p.item.status}] rent ${p.unit.expected_rent} -> ${p.item.expected_rent}`);
  if (p.item.notes !== p.unit.notes) console.log(`    note: ${p.item.notes}`);
  console.log(c ? `    + contract: ${c.tenant_name}${c.business_name ? ` (${c.business_name})` : ''}, ${c.tenant_phone || 'no phone'}, ${c.start_date}..${c.end_date}, rent ${c.monthly_rent}, deposit ${c.deposit}`
    : p.room.vacant ? '    vacant: no contract' : '    already has an active contract: left alone');
}
console.log(`\n${plan.length} units, ${plan.filter(p => p.contract).length} contracts to add.`);

if (!apply) {
  console.log('Nothing was changed. Run again with --apply to make these changes.');
} else {
  await tx(async (t) => {
    for (const p of plan) {
      await t.run('UPDATE rz_items SET name = ?, status = ?, expected_rent = ?, notes = ? WHERE id = ?',
        p.item.name, p.item.status, p.item.expected_rent, p.item.notes ?? null, p.unit.id);
      const c = p.contract;
      if (c) {
        await t.run(
          `INSERT INTO rz_contracts (item_id, tenant_name, tenant_phone, business_name, start_date, end_date, monthly_rent, deposit, payment_day, status, notes)
           VALUES (?,?,?,?,?,?,?,?,?,'active',?)`,
          p.unit.id, c.tenant_name, c.tenant_phone ?? null, c.business_name ?? null, c.start_date, c.end_date, c.monthly_rent, c.deposit, c.payment_day, c.notes);
      }
    }
  });
  console.log('Done: all changes saved.');
}
await closeDb();
