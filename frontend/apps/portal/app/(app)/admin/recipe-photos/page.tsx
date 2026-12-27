'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@familyadmin/shared/api';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { Banner, EmptyState, Group, Progress, Row, SectionHead, StatBand } from '@familyadmin/shared/foundation/Design';
import { useUser } from '@familyadmin/shared/user-context';
import { useRouter } from 'next/navigation';

interface PhotoStats {
  total: number;
  withPhoto: number;
  withoutPhoto: number;
  missingRecipes: { id: string; title: string }[];
}

interface FetchResult {
  updated: number;
  failed: number;
}

export default function RecipePhotosPage() {
  const { user } = useUser();
  const router = useRouter();
  const [stats, setStats] = useState<PhotoStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<FetchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && user.role !== 'ADMIN') router.replace('/dashboard');
  }, [user, router]);

  async function loadStats() {
    try {
      const data = await apiFetch<PhotoStats>('/api/admin/recipes/photo-stats');
      setStats(data);
    } catch {
      setError('Statistiken konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadStats(); }, []);

  async function handleFetch() {
    setRunning(true);
    setResult(null);
    setError(null);
    try {
      const data = await apiFetch<FetchResult>('/api/admin/recipes/fetch-photos', { method: 'POST' });
      setResult(data);
      await loadStats();
    } catch {
      setError('Download fehlgeschlagen. Bitte prüfe die Logs.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <Page title="Rezept-Fotos" back={{ label: 'Start', href: '/dashboard' }}
      subtitle="Holt über Unsplash Fotos für Rezepte ohne Bild"
      actions={<HeadAction primary label="Fotos holen" icon="arrowDownLeft" busy={running}
        onClick={() => { if (stats?.withoutPhoto) handleFetch(); }} />}>
      {running && <Banner>Fotos werden geholt, bis zu 2 Sekunden pro Rezept.</Banner>}
      {result && (
        <Banner tone={result.failed > 0 ? 'warning' : 'positive'}>
          {result.updated} {result.updated === 1 ? 'Foto' : 'Fotos'} geholt{result.failed > 0 && `, ${result.failed} fehlgeschlagen`}
        </Banner>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && <LoadingRows />}
      {stats && (
        <>
          <StatBand items={[
            { label: 'Rezepte', value: stats.total },
            { label: 'Mit Foto', value: stats.withPhoto },
            { label: 'Ohne Foto', value: stats.withoutPhoto },
          ]} />
          <Progress label="Abdeckung" value={stats.withPhoto} max={stats.total || 1} />
          {stats.missingRecipes.length > 0 ? (
            <section>
              <SectionHead title="Ohne Foto" count={stats.missingRecipes.length} />
              <Group label="Rezepte ohne Foto" long>{stats.missingRecipes.map((r) => <Row key={r.id} title={r.title} />)}</Group>
            </section>
          ) : <EmptyState icon="checkCircle" text="Alle Rezepte haben ein Foto." />}
        </>
      )}
    </Page>
  );
}
