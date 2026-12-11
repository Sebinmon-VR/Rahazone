import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Empty, ErrorNote, Row } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { openDocument } from '@/lib/documents';
import { capitalize, date, fileSize, money } from '@/lib/format';
import { useColors } from '@/lib/theme';
import type { Doc, Transaction } from '@/lib/types';

/** Documents that open in the phone's viewer when tapped. */
export function DocumentList({ docs, empty = 'No documents yet' }: { docs: Doc[]; empty?: string }) {
  const c = useColors();
  const [opening, setOpening] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (doc: Doc) => {
    if (opening !== null) return;
    setOpening(doc.id);
    setError(null);
    try {
      await openDocument(doc);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setOpening(null);
    }
  };

  if (docs.length === 0) return <Empty title={empty} />;
  return (
    <View>
      {docs.map((d, i) => (
        <Row key={d.id} last={i === docs.length - 1} title={d.title}
          subtitle={[capitalize(d.category), fileSize(d.size), date(d.created_at)].filter(Boolean).join('  ·  ')}
          accessory={opening === d.id ? <ActivityIndicator size="small" color={c.ink3} /> : undefined}
          onPress={() => open(d)} />
      ))}
      <ErrorNote message={error} />
    </View>
  );
}

/** One ledger entry. Money in is green with a plus; money out is plain with a minus. */
export function TransactionRow({ tx, last, showUnit = true }: { tx: Transaction; last?: boolean; showUnit?: boolean }) {
  const income = tx.type === 'income';
  return (
    <Row last={last} title={tx.category}
      subtitle={[date(tx.date), showUnit ? tx.item_name : null, tx.description].filter(Boolean).join('  ·  ')}
      value={`${income ? '+' : '−'}${money(tx.amount)}`}
      valueTone={income && tx.affects_pnl ? 'pos' : undefined}
      // Deposits, refunds and transfers move money without being profit or loss.
      valueNote={tx.affects_pnl ? undefined : 'Not in profit'} />
  );
}
