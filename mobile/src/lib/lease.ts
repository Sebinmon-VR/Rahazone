const DAY_MS = 86_400_000;

/** How far through a lease today is, and how long is left of it. Dates are "YYYY-MM-DD". */
export function leaseSpan(lease: { start_date: string; end_date: string }) {
  const start = Date.parse(lease.start_date);
  const end = Date.parse(lease.end_date) + DAY_MS; // the last day counts
  const now = Date.now();
  const days = Math.ceil((end - now) / DAY_MS);
  const left = days <= 0 ? 'Lease has ended' : days === 1 ? 'Last day of the lease' : days < 60 ? `${days} days left` : `${Math.round(days / 30.4)} months left`;
  return { part: (now - start) / Math.max(DAY_MS, end - start), days, left };
}
