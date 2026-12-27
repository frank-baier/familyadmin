'use client';

/**
 * Strecken — /sport/routes
 * Routes the user has ridden/run several times, recognised from GPS tracks of the Strava export.
 */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { appLink } from '@familyadmin/shared/design/links';
import { ErrorNote, HeadAction, LoadingRows, Page } from '@familyadmin/shared/design/Page';
import { Chip, ChipRow, EmptyState, Group, Row } from '@familyadmin/shared/foundation/Design';
import { CATEGORY_META, CATEGORY_ORDER, errorMessage, fmt0, fmt1, type SportCategory } from '@/lib/sport';
import { clock, getRoutes, getTrackStatus, type RouteSummary, type TrackStatus } from '@/lib/routes';
import { TrackImport } from '@/components/routes/TrackImport';
import { RouteThumb } from '@/components/routes/RouteVisuals';

export default function RoutesPage() {
  const [routes, setRoutes] = useState<RouteSummary[] | null>(null);
  const [status, setStatus] = useState<TrackStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState<SportCategory | 'ALL'>('ALL');
  const [showImport, setShowImport] = useState(false);

  const load = useCallback(() => Promise.all([getRoutes(), getTrackStatus()])
    .then(([r, s]) => { setRoutes(r); setStatus(s); setError(null); })
    .catch((err) => setError(errorMessage(err, 'Strecken konnten nicht geladen werden.'))), []);
  useEffect(() => { load(); }, [load]);

  const cats = useMemo(() => CATEGORY_ORDER.filter((c) => routes?.some((r) => r.category === c)), [routes]);
  const shown = (routes ?? []).filter((r) => cat === 'ALL' || r.category === cat);
  const noTracks = status != null && status.withTrack === 0;

  return (
    <Page title="Strecken" count={routes?.length || undefined} subtitle="Was du mehrfach gefahren oder gelaufen bist"
      actions={!noTracks && routes && <HeadAction label="Neuen Export einlesen" icon="upload" onClick={() => setShowImport(!showImport)} />}>
      {error && <ErrorNote onRetry={load}>{error}</ErrorNote>}
      {routes == null && !error && <LoadingRows />}
      {(noTracks || showImport) && <TrackImport status={status} onDone={load} />}
      {status?.activities === 0 && (
        <p>Importiere zuerst deine Aktivitäten auf der <Link className="fa-link" href="/sport">Übersicht</Link>.</p>
      )}
      {!noTracks && routes?.length === 0 && (
        <EmptyState icon="mapPin" text={`${status?.withTrack} Tracks vorhanden, aber noch keine Strecke mindestens zweimal gefahren.`} />
      )}
      {routes && routes.length > 0 && (
        <>
          {cats.length > 1 && (
            <ChipRow label="Sportart" single>
              {(['ALL', ...cats] as const).map((c) => (
                <Chip key={c} selected={cat === c} onClick={() => setCat(c)}>{c === 'ALL' ? 'Alle' : CATEGORY_META[c].label}</Chip>
              ))}
            </ChipRow>
          )}
          <Group label="Strecken" long
            foot={`${routes.reduce((sum, r) => sum + r.count, 0)} Fahrten. ${status?.withTrack} von ${status?.activities} Aktivitäten haben GPS-Daten.`}>
            {shown.map((r) => <RouteRow key={r.id} route={r} />)}
          </Group>
        </>
      )}
    </Page>
  );
}

function RouteRow({ route: r }: { route: RouteSummary }) {
  const gap = r.latestSeconds != null && r.bestSeconds != null ? r.latestSeconds - r.bestSeconds : null;
  return (
    <Row title={r.name} href={`/sport/routes/${r.id}`} link={appLink} size="media"
      lead={<span className="fa-thumb"><RouteThumb polyline={r.thumbnail} category={r.category} /></span>}
      subtitle={[`${r.count}×`, `${fmt1(r.distanceKm)} km`, r.elevationM >= 50 && `${fmt0(r.elevationM)} hm`].filter(Boolean)}
      value={r.bestSeconds != null ? clock(r.bestSeconds) : '–'}
      meta={gap === 0 ? 'zuletzt Bestzeit' : gap != null && gap > 0 ? `zuletzt +${clock(gap)}` : undefined}
      metaTone={gap === 0 ? 'positive' : undefined} />
  );
}
