'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Change, Eur } from '@familyadmin/shared/design/format';
import { appLink } from '@familyadmin/shared/design/links';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { Button, EmptyState, Group, IconChip, Row, SectionHead, StatBand } from '@familyadmin/shared/foundation/Design';
import { getPortfolios } from '@/lib/portfolio';
import type { Portfolio } from '@/lib/portfolio';

export default function FinancePage() {
  const router = useRouter();
  const [portfolios, setPortfolios] = useState<Portfolio[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    getPortfolios().then(setPortfolios).catch((err) => { console.error(err); setFailed(true); });
  }, []);
  useEffect(load, [load]);

  const create = () => router.push('/finance/new');
  const value = (portfolios ?? []).reduce((sum, p) => sum + p.totalCurrentValue, 0);
  const cost = (portfolios ?? []).reduce((sum, p) => sum + p.totalCostBasis, 0);

  return (
    <Page title="Finanzen" actions={<HeadAction primary label="Depot anlegen" icon="plus" onClick={create} />}>
      {failed && <ErrorNote onRetry={load}>Depots konnten nicht geladen werden.</ErrorNote>}
      {!portfolios && !failed && <LoadingRows label="Depots werden geladen" />}
      {portfolios?.length === 0 && (
        <EmptyState icon="trending" title="Noch kein Depot" text="Lege ein Depot an und trage die Positionen ein."
          action={<Button icon="plus" onClick={create}>Depot anlegen</Button>} />
      )}
      {portfolios && portfolios.length > 0 && (
        <>
          {portfolios.length > 1 && (
            <StatBand items={[
              { label: 'Alle Depots', value: <Eur value={value} decimals={0} /> },
              { label: 'Seit Kauf', value: <Eur value={value - cost} decimals={0} signed />,
                delta: <Change value={cost ? ((value - cost) / cost) * 100 : 0} label="seit Kauf" /> },
            ]} />
          )}
          <section>
            <SectionHead title="Depots" count={portfolios.length} />
            <Group label="Depots">
              {portfolios.map((p) => (
                <Row key={p.id} lead={<IconChip icon="trending" color="accent" size="md" />} title={p.name}
                  subtitle={p.positions.length === 1 ? '1 Position' : `${p.positions.length} Positionen`}
                  value={<Eur value={p.totalCurrentValue} />} meta={<Change value={p.totalGainLossPercent} label="seit Kauf" />}
                  href={`/finance/${p.id}`} link={appLink} />
              ))}
            </Group>
          </section>
        </>
      )}
    </Page>
  );
}
