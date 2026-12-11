/**
 * Number, money and date formatting. Written by hand instead of with Intl so amounts look the
 * same on every phone (the JavaScript engine in React Native does not support all of Intl).
 */

/** Workspace currency (ISO code) and financial-year start month, set from /api/settings after sign-in. */
let CURRENCY = 'INR';
let FY_START = 4;

export function applySettings(s: { currency?: string; fy_start_month?: string | number } | null) {
  CURRENCY = s?.currency || 'INR';
  const m = Number(s?.fy_start_month);
  FY_START = m >= 1 && m <= 12 ? m : 4; // April to March unless the accountant changed it
}
export const currencyCode = () => CURRENCY;

const SYMBOLS: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
const MINUS = '−';

/** 1234567 -> "12,34,567" for rupees (lakh/crore grouping), "1,234,567" otherwise. */
function group(digits: string): string {
  if (CURRENCY !== 'INR') return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (digits.length <= 3) return digits;
  return `${digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${digits.slice(-3)}`;
}

export function num(n: number | null | undefined, digits = 0): string {
  const v = Number(n) || 0;
  const [int, frac] = Math.abs(v).toFixed(digits).split('.');
  const body = group(int) + (frac && Number(frac) > 0 ? `.${frac.replace(/0+$/, '')}` : '');
  return (v < 0 && Number(Math.abs(v).toFixed(digits)) !== 0 ? MINUS : '') + body;
}

/** 1.5K, 2.35L, 1.2Cr for rupees; 1.5K, 2.35M, 1.2B otherwise. Thousands get one decimal, larger units two. */
export function compact(n: number): string {
  const a = Math.abs(n);
  const steps: [number, string][] = CURRENCY === 'INR'
    ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'K']]
    : [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [size, unit] of steps) {
    if (a >= size) return `${n < 0 ? MINUS : ''}${Number((a / size).toFixed(unit === 'K' ? 1 : 2))}${unit}`;
  }
  return num(n);
}

/** "₹1,91,800"; currencies without a well-known symbol show their code ("AED 1,200"). */
export function money(n: number | null | undefined, opts: { compact?: boolean } = {}): string {
  const v = Math.round(Number(n) || 0);
  const prefix = SYMBOLS[CURRENCY] ?? `${CURRENCY} `;
  const body = opts.compact ? compact(Math.abs(v)) : num(Math.abs(v));
  return `${v < 0 ? MINUS : ''}${prefix}${body}`;
}

export const pct = (n: number | null | undefined) => `${num(n, 2)}%`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2024-04-22" or a timestamp -> "22 Apr 2024" */
export function date(s: string | null | undefined): string {
  if (!s) return '–';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s;
  return `${m[3]} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** "2024-04" -> "Apr" (or "Apr 24" with the year) */
export function monthLabel(ym: string, withYear = false): string {
  const [y, m] = ym.split('-');
  const name = MONTHS[Number(m) - 1] ?? m;
  return withYear ? `${name} ${y.slice(2)}` : name;
}

export function fileSize(b?: number | null): string {
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** "2" -> "Floor 2", "Ground" -> "Ground floor" */
export const floorLabel = (floor: string | null | undefined) =>
  !floor ? null : /^\d+$/.test(floor.trim()) ? `Floor ${floor.trim()}` : /floor/i.test(floor) ? floor : `${floor} floor`;

/** "active" -> "Active" */
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map(s => s[0]).slice(0, 2).join('').toUpperCase();

// ----- Financial years -----

/** The year a financial year starts in, for a "YYYY-MM" month. */
export function fyOf(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return m >= FY_START ? y : y - 1;
}

/** The financial year we are in today. */
export function currentFy(): number {
  const now = new Date();
  return fyOf(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
}

/** "FY 2024-25", or just "2024" when the financial year is the calendar year. */
export function fyLabel(startYear: number, short = false): string {
  if (FY_START === 1) return String(startYear);
  const end = String((startYear + 1) % 100).padStart(2, '0');
  return short ? `${String(startYear % 100).padStart(2, '0')}-${end}` : `FY ${startYear}-${end}`;
}

/** First and last day of a financial year as YYYY-MM-DD. */
export function fyRange(startYear: number): { from: string; to: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  const end = new Date(Date.UTC(startYear + 1, FY_START - 1, 0)); // day 0 = last day of the month before
  return {
    from: `${startYear}-${pad(FY_START)}-01`,
    to: `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}`,
  };
}
