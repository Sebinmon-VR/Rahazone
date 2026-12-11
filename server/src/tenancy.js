import { q } from './db.js';
import { rentStatement } from './rent.js';

/** A tenancy with its unit and building: the select every view of a tenancy starts from. */
export const TENANCY_SQL = `
  SELECT c.id, c.item_id, c.tenant_name, c.tenant_phone, c.tenant_email, c.business_name, c.start_date, c.end_date,
         c.monthly_rent, c.deposit, c.payment_day, c.status, c.dues_from, c.opening_due,
         i.name AS item_name, i.type AS item_type, i.floor, i.area_sqft, i.project_id, i.image_file AS item_image,
         p.name AS project_name, p.location, p.image_file
  FROM rz_contracts c JOIN rz_items i ON i.id = c.item_id JOIN rz_projects p ON p.id = i.project_id`;

/**
 * One tenancy as the app shows it: the lease, the unit and building, the rent account month by
 * month, the payments received and the lease papers. `c` is a row of TENANCY_SQL.
 */
export async function tenancyView(c) {
  const [statement, documents] = await Promise.all([
    rentStatement(c),
    q.all('SELECT id, project_id, title, category, original_name, mime_type, size, created_at FROM rz_documents WHERE contract_id = ? ORDER BY created_at DESC', c.id),
  ]);
  const { history, ...due } = statement;
  return {
    id: c.id, status: c.status, tenant_name: c.tenant_name, business_name: c.business_name,
    start_date: c.start_date, end_date: c.end_date, monthly_rent: c.monthly_rent, deposit: c.deposit, payment_day: c.payment_day,
    unit: {
      id: c.item_id, name: c.item_name, type: c.item_type, floor: c.floor, area_sqft: c.area_sqft,
      image_url: c.item_image ? `/api/items/${c.item_id}/image?v=${encodeURIComponent(c.item_image)}` : null,
    },
    project: {
      id: c.project_id, name: c.project_name, location: c.location,
      image_url: c.image_file ? `/api/projects/${c.project_id}/image?v=${encodeURIComponent(c.image_file)}` : null,
    },
    due, payments: history, documents,
  };
}
