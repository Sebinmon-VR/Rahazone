import { Row, Status, type Tone } from '@/components/ui';
import { date, money, monthLabel } from '@/lib/format';
import type { Receipt, RentMonth } from '@/lib/types';

const STATE: Record<RentMonth['status'], { label: string; tone?: Tone }> = {
  paid: { label: 'Paid', tone: 'pos' },
  part: { label: 'Part paid', tone: 'warn' },
  due: { label: 'Due', tone: 'neg' },
  upcoming: { label: 'Upcoming' },
};

/** One month's rent and whether it has been paid. */
export function RentMonthRow({ month: m, last }: { month: RentMonth; last?: boolean }) {
  const left = m.amount - m.paid;
  return (
    <Row last={last} title={`${monthLabel(m.month)} ${m.month.slice(0, 4)}`}
      subtitle={m.status === 'part' ? `Due ${date(m.due_date)}  ·  ${money(left)} left` : `Due ${date(m.due_date)}`}
      value={money(m.amount)} accessory={<Status {...STATE[m.status]} />} />
  );
}

/** Money the office has recorded as received from the tenant. */
export function ReceiptRow({ receipt: r, last }: { receipt: Receipt; last?: boolean }) {
  return (
    <Row last={last} title={r.category} subtitle={[date(r.date), r.description].filter(Boolean).join('  ·  ')}
      value={money(r.amount)} />
  );
}
