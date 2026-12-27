'use client';

/** The positions: a table on a desktop, rows on a phone; sorted by value, today or gain. */

import { useState } from 'react';
import { Change, Eur } from '@familyadmin/shared/design/format';
import {
  Button, EmptyState, Group, IconChip, Row, SectionHead, Segment, Table,
} from '@familyadmin/shared/foundation/Design';
import type { PortfolioPosition } from '@/lib/portfolio';

type Sort = 'currentValue' | 'gainLossSinceYesterday' | 'gainLoss';

const money = (value: number | null, change = false) => (
  value === null ? '–' : <Eur value={value} signed={change} tone={change ? (value < 0 ? 'negative' : 'positive') : undefined} />
);

const amountOf = (p: PortfolioPosition) => `${p.shares.toLocaleString('de-DE')} × ${p.ticker}`;

export function Positions({ positions, table, onOpen, onAdd }: {
  positions: PortfolioPosition[]; table: boolean; onOpen: (p: PortfolioPosition) => void; onAdd?: () => void;
}) {
  const [sort, setSort] = useState<Sort>('currentValue');
  // Positions without a price stay at the end
  const sorted = [...positions].sort((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity));
  const addButton = onAdd && <Button size="small" icon="plus" onClick={onAdd}>Position</Button>;

  if (positions.length === 0) {
    return (
      <section>
        <SectionHead title="Positionen" />
        <EmptyState icon="trending" title="Noch keine Positionen" text="Importiere eine CSV- oder Excel-Datei oder lege die erste von Hand an." action={addButton} />
      </section>
    );
  }

  return (
    <section>
      <SectionHead title="Positionen" count={positions.length} action={addButton} />
      <Segment<Sort> label="Sortieren nach" small value={sort} onChange={setSort} options={[
        { value: 'currentValue', label: 'Wert' },
        { value: 'gainLossSinceYesterday', label: 'Heute' },
        { value: 'gainLoss', label: 'Gewinn' },
      ]} />
      {table ? (
        <Table<PortfolioPosition> label="Positionen" rows={sorted} rowKey={(p) => p.id} onRow={onOpen} columns={[
          { id: 'name', head: 'Position', wrap: true, cell: (p) => <>{p.name ?? p.ticker}<br /><span className="ds-muted">{amountOf(p)}</span></> },
          { id: 'price', head: 'Kurs', num: true, width: 'amount', drop: 2, cell: (p) => money(p.currentPrice) },
          { id: 'value', head: 'Wert', num: true, width: 'amount', cell: (p) => money(p.currentValue) },
          { id: 'today', head: 'Heute', num: true, width: 'amount', drop: 1, cell: (p) => money(p.gainLossSinceYesterday, true) },
          { id: 'gain', head: 'Gewinn', num: true, width: 'amount', cell: (p) => money(p.gainLoss, true) },
        ]} />
      ) : (
        <Group label="Positionen">
          {sorted.map((p) => {
            const percent = sort === 'gainLossSinceYesterday' ? p.gainLossSinceYesterdayPercent : p.gainLossPercent;
            return (
              <Row key={p.id} title={p.name ?? p.ticker} subtitle={amountOf(p)}
                lead={<IconChip text={p.ticker.slice(0, 2)} color="neutral" />}
                value={money(p.currentValue)} meta={percent !== null && <Change value={percent} />}
                onClick={() => onOpen(p)} />
            );
          })}
        </Group>
      )}
    </section>
  );
}
