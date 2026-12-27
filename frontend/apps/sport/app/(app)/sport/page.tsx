'use client';

/**
 * Sport — /sport
 * Personal training statistics from the Strava bulk export: volume, fitness/form, VO2max, habits, records.
 * Data is per user; nobody else sees it.
 */

import { useCallback, useEffect, useState } from 'react';
import { formatDay } from '@familyadmin/shared/design/format';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import type { SportStats } from '@/lib/sport';
import { errorMessage, getSportStats } from '@/lib/sport';
import { FitnessChart } from '@/components/sport/FitnessChart';
import { EfficiencyCard, IntensityCard, Vo2maxCard } from '@/components/sport/FitnessLevel';
import { CumulativeChart, MonthsChart, YearsChart, type Metric } from '@/components/sport/VolumeCharts';
import { HabitsCard, Heatmap, Insights, KpiTiles, LifetimeCard, RecentCard, RecordsCard } from '@/components/sport/Overview';
import { SportSettings, StravaImport } from '@/components/sport/ImportAndSettings';
import { HealthSection } from '@/components/sport/HealthSection';

export default function SportPage() {
  const [stats, setStats] = useState<SportStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>('distance');
  const [showSettings, setShowSettings] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStats(await getSportStats());
    } catch (err) {
      setError(errorMessage(err, 'Statistiken konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const hasData = (stats?.summary.activities ?? 0) > 0;

  return (
    <Page title="Sport" subtitle={hasData && stats?.summary.lastDate ? `Letzte Aktivität ${formatDay(stats.summary.lastDate, true)}` : undefined}
      actions={hasData && <HeadAction label="Einstellungen" icon="settings" onClick={() => setShowSettings(true)} />}>
      {error && <ErrorNote onRetry={load}>{error}</ErrorNote>}
      <HealthSection />
      {loading ? <LoadingRows /> : !hasData ? (
        !error && <StravaImport onImported={load} />
      ) : stats && (
        <>
          <KpiTiles stats={stats} />
          <Insights insights={stats.insights} />
          <FitnessChart fitness={stats.fitness} />
          <div className="fa-two">
            <Vo2maxCard fitness={stats.fitness} />
            <EfficiencyCard fitness={stats.fitness} />
            <IntensityCard fitness={stats.fitness} />
            <LifetimeCard stats={stats} />
          </div>
          <CumulativeChart days={stats.days} metric={metric} />
          <div className="fa-two">
            <YearsChart years={stats.years} metric={metric} onMetric={setMetric} />
            <MonthsChart months={stats.months} years={stats.years.map((y) => y.year)} metric={metric} onMetric={setMetric} />
          </div>
          <Heatmap days={stats.days} />
          <div className="fa-two">
            <HabitsCard stats={stats} />
            <RecordsCard records={stats.records} />
          </div>
          <RecentCard recent={stats.recent} />
          <p className="fa-quiet">
            Fitness, Form und VO₂max sind Schätzungen aus Durchschnittswerten je Aktivität (Banister-TRIMP, ACSM-Laufformel).
            Sie zeigen Trends zuverlässig, ersetzen aber keinen Leistungstest.
          </p>
          <SportSettings open={showSettings} onSaved={load} onClose={() => setShowSettings(false)} estimatedMaxHr={stats.fitness.maxHr}
            importer={<StravaImport onImported={load} compact />} />
        </>
      )}
    </Page>
  );
}
