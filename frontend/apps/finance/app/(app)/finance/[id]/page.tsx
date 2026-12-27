'use client';

/**
 * Portfolio detail: value and change first, then the course, positions and analyses.
 * Managing (import, sharing, deleting) sits in the side column, under the content on a phone.
 */

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getCurrentUser } from '@familyadmin/shared/auth';
import type { User } from '@familyadmin/shared/auth';
import { Change, Eur } from '@familyadmin/shared/design/format';
import {
  Banner, Button, Disclosure, DisclosureGroup, EmptyState, PageLayout, SectionHead, Skeleton, StatBand,
  confirmSheet, useBreakpoint,
} from '@familyadmin/shared/foundation/Design';
import { HeadButton, PageHead } from '@familyadmin/shared/foundation/DesignShell';
import { toast } from '@familyadmin/shared/foundation/toast';
import { Course } from '@/components/finance/Course';
import { ManagePortfolio } from '@/components/finance/ManagePortfolio';
import { PositionSheet } from '@/components/finance/PositionSheet';
import { Positions } from '@/components/finance/Positions';
import { deletePortfolio, getPortfolio, refreshPrices, runAnalysis } from '@/lib/portfolio';
import type { AnalysisType, Portfolio, PortfolioPosition } from '@/lib/portfolio';

const ANALYSIS: Record<AnalysisType, string> = {
  WEEKLY: 'Wochenanalyse', REBALANCING: 'Rebalancing', ON_DEMAND: 'Analyse',
};
const BACK = { label: 'Finanzen', href: '/finance' };

export default function PortfolioDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const desk = !['phone', 'tablet'].includes(useBreakpoint());
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<'prices' | 'analysis' | null>(null);
  /** The position in the sheet; 'new' adds one. */
  const [editing, setEditing] = useState<PortfolioPosition | 'new' | null>(null);

  useEffect(() => {
    Promise.all([getPortfolio(id), getCurrentUser()]).then(([loaded, user]) => {
      setPortfolio(loaded);
      setMe(user);
      // Fresh prices on every visit; only the owner or an admin may ask for them
      if (user?.role === 'ADMIN' || loaded.createdBy.id === user?.id) {
        refreshPrices(id).then(setPortfolio).catch((err) => console.error(err));
      }
    }).catch((err) => { console.error(err); setFailed(true); });
  }, [id]);

  if (failed) {
    return (
      <>
        <PageHead title="Depot" back={BACK} />
        <div className="ds-content"><Banner tone="negative">Depot nicht gefunden oder kein Zugriff.</Banner></div>
      </>
    );
  }
  if (!portfolio) {
    return (
      <>
        <PageHead title={<Skeleton variant="hero" width="12rem" />} barTitle="Depot" back={BACK} />
        <div className="ds-content">
          <StatBand loading items={['Wert', 'Seit gestern', 'Seit Kauf'].map((label) => ({ label, value: null }))} />
        </div>
      </>
    );
  }

  const canEdit = me?.role === 'ADMIN' || portfolio.createdBy.id === me?.id;
  const today = portfolio.positions.reduce((sum, p) => sum + (p.gainLossSinceYesterday ?? 0), 0);
  const yesterday = portfolio.totalCurrentValue - today;

  async function updatePrices() {
    setBusy('prices');
    try {
      setPortfolio(await refreshPrices(id));
      toast('Kurse aktualisiert');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Kurse konnten nicht aktualisiert werden.');
    } finally { setBusy(null); }
  }

  async function analyze() {
    setBusy('analysis');
    try {
      await runAnalysis(id, 'ON_DEMAND');
      setPortfolio(await getPortfolio(id));
      toast('Analyse fertig');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Analyse fehlgeschlagen.');
    } finally { setBusy(null); }
  }

  async function remove() {
    if (!portfolio || !(await confirmSheet({
      title: `„${portfolio.name}“ löschen?`, text: 'Alle Positionen und Analysen werden mit gelöscht.', confirm: 'Löschen', danger: true,
    }))) return;
    try {
      await deletePortfolio(id);
      router.push('/finance');
    } catch (err) {
      console.error(err);
      toast('Depot konnte nicht gelöscht werden.');
    }
  }

  const analyzeButton = canEdit && (
    <Button size={desk ? undefined : 'small'} variant={desk ? 'primary' : 'secondary'} icon="chart"
      busy={busy === 'analysis'} onClick={analyze}>Analysieren</Button>
  );

  return (
    <>
      <PageHead title={portfolio.name} back={BACK} subtitle={`Angelegt von ${portfolio.createdBy.name}`}
        actions={canEdit && (desk ? (
          <>
            <Button icon="refresh" busy={busy === 'prices'} onClick={updatePrices}>Kurse aktualisieren</Button>
            {analyzeButton}
          </>
        ) : <HeadButton label="Kurse aktualisieren" icon="refresh" onClick={updatePrices} />)} />
      <div className="ds-content">
        <StatBand items={[
          { label: 'Wert', value: <Eur value={portfolio.totalCurrentValue} decimals={0} />, context: <>Einstand <Eur value={portfolio.totalCostBasis} decimals={0} /></> },
          { label: 'Seit gestern', value: <Eur value={today} decimals={0} signed />, delta: <Change value={yesterday ? (today / yesterday) * 100 : 0} label="seit gestern" /> },
          { label: 'Seit Kauf', value: <Eur value={portfolio.totalGainLoss} decimals={0} signed />, delta: <Change value={portfolio.totalGainLossPercent} label="seit Kauf" /> },
        ]} />
        <PageLayout
          main={(
            <>
              <Course portfolioId={id} />
              <Positions positions={portfolio.positions} table={desk} onOpen={setEditing}
                onAdd={canEdit ? () => setEditing('new') : undefined} />
            </>
          )}
          aside={(
            <>
              <section>
                <SectionHead title="Analysen" action={!desk && analyzeButton} />
                {portfolio.analyses.length === 0 ? (
                  <EmptyState icon="chart" text="Die erste Analyse kommt am Freitag um 9 Uhr, oder du startest sie selbst." />
                ) : (
                  <DisclosureGroup label="Analysen">
                    {portfolio.analyses.map((a, i) => (
                      <Disclosure key={a.id} title={ANALYSIS[a.analysisType]} defaultOpen={i === 0}
                        summary={new Date(a.createdAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}>
                        <p className="fa-pre">{a.content}</p>
                      </Disclosure>
                    ))}
                  </DisclosureGroup>
                )}
              </section>
              {canEdit && <ManagePortfolio portfolio={portfolio} onChanged={setPortfolio} onDelete={remove} />}
            </>
          )}
        />
      </div>
      <PositionSheet portfolioId={id} target={editing} canEdit={canEdit} onClose={() => setEditing(null)} onChanged={setPortfolio} />
    </>
  );
}
