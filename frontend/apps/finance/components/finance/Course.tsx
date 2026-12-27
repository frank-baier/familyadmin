'use client';

/** The portfolio's course: the change over a period and the daily values as a line. */

import { useEffect, useState } from 'react';
import { Change, Eur, formatDay } from '@familyadmin/shared/design/format';
import { Banner, Figure, InfoTip, Segment, Skeleton } from '@familyadmin/shared/foundation/Design';
import { LineChart } from '@familyadmin/shared/foundation/DesignChart';
import { getPortfolioPerformance, getPortfolioSnapshots } from '@/lib/portfolio';
import type { PortfolioPerformance, PortfolioSnapshot } from '@/lib/portfolio';

const PERIODS = [
  { value: '1W', label: '1 W' }, { value: '1M', label: '1 M' }, { value: '3M', label: '3 M' },
  { value: '1Y', label: '1 J' }, { value: 'YTD', label: 'YTD' }, { value: 'ALL', label: 'Alles' },
] as const;
type Period = (typeof PERIODS)[number]['value'];

const euros = (value: number) => value.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

function startOf(period: Period): string {
  const d = new Date();
  if (period === 'ALL') return '2000-01-01';
  if (period === 'YTD') return `${d.getFullYear()}-01-01`;
  if (period === '1W') d.setDate(d.getDate() - 7);
  if (period === '1M') d.setMonth(d.getMonth() - 1);
  if (period === '3M') d.setMonth(d.getMonth() - 3);
  if (period === '1Y') d.setFullYear(d.getFullYear() - 1);
  return d.toLocaleDateString('sv-SE'); // YYYY-MM-DD in local time
}

export function Course({ portfolioId }: { portfolioId: string }) {
  const [period, setPeriod] = useState<Period>('3M');
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>([]);
  const [performance, setPerformance] = useState<PortfolioPerformance | null>(null);
  const [error, setError] = useState(false);
  const since = startOf(period);

  useEffect(() => {
    getPortfolioSnapshots(portfolioId).then(setSnapshots).catch((err) => console.error(err));
  }, [portfolioId]);

  useEffect(() => {
    let stale = false;
    getPortfolioPerformance(portfolioId, since)
      .then((p) => { if (!stale) { setPerformance(p); setError(false); } })
      .catch((err) => { console.error(err); if (!stale) setError(true); });
    return () => { stale = true; };
  }, [portfolioId, since]);

  if (error) return <Banner tone="negative">Wertentwicklung konnte nicht geladen werden.</Banner>;

  const points = snapshots.filter((s) => s.date >= since)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => ({ date: s.date, value: s.totalValue }));

  return (
    <section>
      <Figure
        label="Wertentwicklung"
        tools={<Segment<Period> label="Zeitraum" inline wide options={[...PERIODS]} value={period} onChange={setPeriod} />}
        value={!performance ? <Skeleton variant="hero" />
          : performance.includedPositionCount === 0 ? 'Noch keine Kurshistorie'
            : <Eur value={performance.delta} hero signed decimals={0} />}
        delta={performance && performance.includedPositionCount > 0 && (
          <>
            <Change value={performance.deltaPercent} />
            {performance.excludedPositionCount > 0 && (
              <InfoTip label="Was ist nicht enthalten?" title="Nicht enthalten">
                {performance.excludedTickers.join(', ')}: Kurse reichen nicht bis {formatDay(performance.since, true)} zurück.
              </InfoTip>
            )}
          </>
        )}
      >
        {points.length > 1 && <LineChart label="Depotwert" points={points} locale="de-DE" format={euros} formatScale={euros} />}
      </Figure>
    </section>
  );
}
