import type { ChartPoint } from '@/components/NetChart';

import { fyLabel, fyOf, monthLabel } from './format';
import type { CategoryRow, Monthly, Pnl } from './types';

/** `mine`: the shareholder's portion. `whole`: the full project figures. */
export type Scope = 'mine' | 'whole';

const amounts = (m: Monthly, scope: Scope) => scope === 'mine'
  ? { income: m.my_income ?? m.income, expense: m.my_expense ?? m.expense }
  : { income: m.income, expense: m.expense };

/** Financial years that have entries, newest first. */
export function financialYears(monthly: Monthly[]): number[] {
  return [...new Set(monthly.map(m => fyOf(m.month)))].sort((a, b) => b - a);
}

/** One chart point per financial year, oldest first. */
export function byFinancialYear(monthly: Monthly[], scope: Scope): ChartPoint[] {
  const years = new Map<number, ChartPoint>();
  for (const m of monthly) {
    const fy = fyOf(m.month);
    const p = years.get(fy) ?? { key: String(fy), label: fyLabel(fy, true), title: fyLabel(fy), income: 0, expense: 0 };
    const a = amounts(m, scope);
    p.income += a.income;
    p.expense += a.expense;
    years.set(fy, p);
  }
  return [...years.values()].sort((a, b) => Number(a.key) - Number(b.key));
}

/** One chart point per month, oldest first. */
export function byMonth(monthly: Monthly[], scope: Scope): ChartPoint[] {
  return [...monthly].sort((a, b) => a.month.localeCompare(b.month)).map(m => ({
    key: m.month, label: monthLabel(m.month), title: `${monthLabel(m.month)} ${m.month.slice(0, 4)}`, ...amounts(m, scope),
  }));
}

/** Adds up the P&L of several projects into one statement. */
export function mergePnl(list: Pnl[]): Pnl {
  const months = new Map<string, Monthly>();
  const cats = new Map<string, CategoryRow>();
  const out: Pnl = { income: 0, expense: 0, net: 0, deposits_held: 0, monthly: [], byCategory: [] };
  const mine = list.length > 0 && list.every(p => p.my_net !== undefined);
  if (mine) Object.assign(out, { my_income: 0, my_expense: 0, my_net: 0 });

  for (const p of list) {
    out.income += p.income;
    out.expense += p.expense;
    out.net += p.net;
    out.deposits_held += p.deposits_held;
    if (mine) {
      out.my_income! += p.my_income ?? 0;
      out.my_expense! += p.my_expense ?? 0;
      out.my_net! += p.my_net ?? 0;
    }
    for (const m of p.monthly) {
      const cur = months.get(m.month) ?? { month: m.month, income: 0, expense: 0, net: 0, ...(mine ? { my_income: 0, my_expense: 0, my_net: 0 } : {}) };
      cur.income += m.income;
      cur.expense += m.expense;
      cur.net += m.net;
      if (mine) {
        cur.my_income! += m.my_income ?? 0;
        cur.my_expense! += m.my_expense ?? 0;
        cur.my_net! += m.my_net ?? 0;
      }
      months.set(m.month, cur);
    }
    for (const row of p.byCategory) {
      const key = `${row.type}\0${row.category}`;
      const cur = cats.get(key) ?? { type: row.type, category: row.category, amount: 0, ...(mine ? { my_amount: 0 } : {}) };
      cur.amount += row.amount;
      if (mine) cur.my_amount! += row.my_amount ?? 0;
      cats.set(key, cur);
    }
  }
  out.monthly = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  out.byCategory = [...cats.values()];
  return out;
}
