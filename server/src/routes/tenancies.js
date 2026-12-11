import { Router } from 'express';
import { q } from '../db.js';
import { requireAuth, canAccessProject } from '../auth.js';
import { TENANCY_SQL, tenancyView } from '../tenancy.js';

/**
 * A tenant's profile as the owners of the building see it: who rents the unit, their rent account,
 * lease and papers. For staff and for shareholders of that project only. A tenant reads their own
 * tenancy at /tenant/home and never comes here.
 */
const r = Router();
r.use(requireAuth);

r.get('/:id', async (req, res) => {
  const c = await q.get(`${TENANCY_SQL} WHERE c.id = ?`, Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Tenancy not found' });
  if (req.user.role === 'tenant' || !await canAccessProject(req.user, c.project_id)) {
    return res.status(403).json({ error: 'No access to this tenancy' });
  }
  // Rent is counted month by month only from the day the tenant is given a login (see rent.js).
  // Before that the months cannot be matched to receipts, so the app must not show them as owed.
  res.json({ ...(await tenancyView(c)), tenant_phone: c.tenant_phone, tenant_email: c.tenant_email, rent_tracked: !!c.dues_from });
});

export default r;
